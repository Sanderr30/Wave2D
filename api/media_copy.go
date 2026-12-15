package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"
)

// Verify every retained revision, including hidden questions, and active room
// snapshots. A successful copy of an empty or wrong prefix is not a migration
// if even one referenced image is missing.
func requiredMedia(dir, rooms string) (map[string]bool, error) {
	ids := map[string]bool{}
	dirs, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	for _, e := range dirs {
		if !e.IsDir() || !slideID.MatchString(e.Name()) {
			continue
		}
		path := filepath.Join(dir, e.Name())
		revs, err := revisions(path)
		if err != nil {
			return nil, err
		}
		for _, rev := range revs {
			name := versionPath(path, rev)
			b, err := os.ReadFile(name)
			if err != nil {
				return nil, err
			}
			var v deckVersion
			if json.Unmarshal(b, &v) != nil || v.ID != e.Name() || v.Revision != rev {
				return nil, fmt.Errorf("cannot verify lecture revision %s", name)
			}
			for _, id := range imageIDs(v.Deck) {
				ids[id] = true
			}
		}
	}
	if rooms == "" {
		return ids, nil
	}
	entries, err := os.ReadDir(rooms)
	// A restored lectures-only volume may never have had a local room store.
	if errors.Is(err, fs.ErrNotExist) && rooms == filepath.Join(dir, ".rooms") {
		return ids, nil
	}
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if !e.Type().IsRegular() || !roomFile.MatchString(e.Name()) {
			continue
		}
		b, err := os.ReadFile(filepath.Join(rooms, e.Name()))
		if err != nil {
			return nil, err
		}
		var snap roomSnapshot
		if json.Unmarshal(b, &snap) != nil || snap.Expires.IsZero() {
			return nil, fmt.Errorf("cannot verify room %s", e.Name())
		}
		if !snap.Expires.After(time.Now()) {
			continue
		}
		for _, saved := range snap.Questions {
			for _, extra := range saved.Question.Extras {
				if extra.Kind == "image" {
					ids[extra.Value] = true
				}
			}
		}
	}
	return ids, nil
}

// Copying is restartable. Read back the target even if a previous run already
// transferred this key. Never delete or replace files at the source.
func copyMedia(ctx context.Context, from, to mediaStore, required map[string]bool) (int, error) {
	total := 0
	err := from.walk(ctx, func(id string) error {
		b, err := from.get(ctx, id)
		if err != nil {
			return fmt.Errorf("read source %s: %w", id, err)
		}
		mime, err := inspectImage(b)
		if err != nil {
			return fmt.Errorf("invalid source %s: %w", id, err)
		}
		if _, err = to.size(ctx, id); errors.Is(err, fs.ErrNotExist) {
			err = to.put(ctx, id, b, mime)
		}
		if err != nil {
			return fmt.Errorf("copy %s: %w", id, err)
		}
		out, err := to.get(ctx, id)
		if err != nil {
			return fmt.Errorf("verify %s: %w", id, err)
		}
		if !bytes.Equal(b, out) {
			return damagedMedia
		}
		delete(required, id)
		total++
		return nil
	})
	if err == nil && len(required) != 0 {
		return total, fmt.Errorf("missing %d referenced image(s) at source; check the volume, bucket and prefix before switching storage", len(required))
	}
	return total, err
}

func migrateMedia(dir, rooms, destination string) (int, error) {
	if dir == "" || (destination != "local" && destination != "s3") {
		return 0, errors.New("set WAVE2D_SLIDES_DIR and use media-copy local|s3")
	}
	required, err := requiredMedia(dir, rooms)
	if err != nil {
		return 0, err
	}
	local := localStore(dir)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Hour)
	defer cancel()
	remote, err := openBucket(ctx)
	if err != nil {
		return 0, err
	}
	if err = remote.probe(ctx); err != nil {
		return 0, err
	}
	if destination == "local" {
		return copyMedia(ctx, remote, local, required)
	}
	return copyMedia(ctx, local, remote, required)
}
