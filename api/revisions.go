package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
)

// Identical content is only a checkpoint when it changes publication
// state or promotes the latest autosave to a deliberate manual save.
// Check the caller's base revision and mutation before calling this.
func redundantSnapshot(revision, published int, previous, mode string, saved, incoming any) bool {
	if revision == 0 {
		return false
	}
	switch mode {
	case "draft":
		if previous == "auto" {
			return false
		}
	case "publish":
		if published != revision {
			return false
		}
	case "unpublish":
		if published != 0 {
			return false
		}
	case "auto":
	default:
		return false
	}
	before, e1 := json.Marshal(saved)
	after, e2 := json.Marshal(incoming)
	return e1 == nil && e2 == nil && bytes.Equal(before, after)
}

// Compare the head observed in the history dialog under the same lock as
// publication. Removing a historical snapshot never renumbers later files.
func (s *slideStore) removeRevision(id string, rev, base int, course bool) (any, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	dir := filepath.Join(s.dir, id)
	var latest, published int
	if course {
		v, err := s.courseVersion(id, 0)
		if err != nil {
			return nil, err
		}
		dir, latest, published = s.courseDir(id), v.Revision, v.Published
	} else {
		v, err := s.read(id, 0)
		if err != nil {
			return nil, err
		}
		latest, published = v.Revision, v.Published
	}
	if base != latest {
		return nil, apiError{409, "История изменилась. Откройте версии заново."}
	}
	if rev == latest || rev == published {
		return nil, apiError{409, "Текущая и опубликованная версии защищены."}
	}
	if rev > latest {
		return nil, apiError{404, "Версия не найдена."}
	}
	if err := os.Remove(versionPath(dir, rev)); err != nil {
		if os.IsNotExist(err) {
			return nil, apiError{404, "Версия не найдена."}
		}
		return nil, err
	}
	if parent, err := os.Open(dir); err == nil {
		_ = parent.Sync()
		_ = parent.Close()
	}
	return map[string]int{"deleted": rev}, nil
}

func writeVersion(dir, path string, v any) error {
	return writeAtomic(dir, path, ".saving-*", v)
}

func writeAtomic(dir, path, pattern string, v any) error {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, pattern)
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	err = json.NewEncoder(f).Encode(v)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Rename(f.Name(), path); err != nil {
		return err
	}
	if parent, e := os.Open(dir); e == nil {
		_ = parent.Sync()
		_ = parent.Close()
	}
	return nil
}

func trimVersions(dir string, prior []int, published int) {
	for len(prior) >= keepVersions {
		if prior[0] != published {
			_ = os.Remove(versionPath(dir, prior[0]))
		}
		prior = prior[1:]
	}
}
