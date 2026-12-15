package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

// One immutable file per revision. Only complete renames are visible to readers.
func revisions(dir string) ([]int, error) {
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var result []int
	for _, e := range entries {
		if !revisionFile.MatchString(e.Name()) {
			continue
		}
		v, _ := strconv.Atoi(strings.TrimSuffix(e.Name(), ".json"))
		result = append(result, v)
	}
	return result, nil
}
func versionPath(dir string, rev int) string {
	return filepath.Join(dir, fmt.Sprintf("%010d.json", rev))
}
func (s *slideStore) read(id string, rev int) (deckVersion, error) {
	dir := filepath.Join(s.dir, id)
	var v deckVersion
	if rev == 0 {
		list, err := revisions(dir)
		if err != nil {
			return v, err
		}
		if len(list) == 0 {
			return v, apiError{404, "Лекция не найдена."}
		}
		rev = list[len(list)-1]
	}
	b, err := os.ReadFile(versionPath(dir, rev))
	if os.IsNotExist(err) {
		return v, apiError{404, "Версия не найдена."}
	}
	if err != nil {
		return v, err
	}
	if json.Unmarshal(b, &v) != nil || v.ID != id || v.Revision != rev || v.Published < 0 || v.Published > rev || s.validate(v.Deck, false) != nil {
		return deckVersion{}, invalidRevision
	}
	return v, nil
}
func (s *slideStore) public(id string) (deckVersion, error) {
	v, err := s.read(id, 0)
	if err != nil {
		return v, err
	}
	if v.Published == 0 {
		return deckVersion{}, apiError{404, "Лекция не опубликована."}
	}
	if v.Published != v.Revision {
		v, err = s.read(id, v.Published)
		if err != nil {
			return deckVersion{}, err
		}
		if v.Published != v.Revision {
			return deckVersion{}, invalidRevision
		}
	}
	if s.validate(v.Deck, true) != nil {
		return deckVersion{}, invalidRevision
	}
	return v, nil
}

// A damaged file must never make the other lectures inaccessible, nor can
// an earlier draft be promoted to public by falling back automatically.
func (s *slideStore) lastReadable(id string) (deckMeta, error) {
	list, err := revisions(filepath.Join(s.dir, id))
	if err != nil {
		return deckMeta{}, err
	}
	for i := len(list) - 1; i >= 0; i-- {
		v, err := s.read(id, list[i])
		if errors.Is(err, invalidRevision) {
			continue
		}
		if err != nil {
			return deckMeta{}, err
		}
		v.Damaged = true
		return v.deckMeta, nil
	}
	return deckMeta{ID: id, Title: "Повреждённая лекция " + id, Damaged: true}, nil
}
func (s *slideStore) list(private bool) ([]deckMeta, error) {
	entries, err := os.ReadDir(s.dir)
	if err != nil {
		return nil, err
	}
	var blocked map[string]bool
	if !private {
		blocked, err = s.hiddenMaterials()
		if err != nil {
			return nil, err
		}
	}
	list := []deckMeta{}
	for _, e := range entries {
		if !e.IsDir() || !slideID.MatchString(e.Name()) || blocked["deck/"+e.Name()] {
			continue
		}
		var v deckVersion
		if private {
			v, err = s.read(e.Name(), 0)
			if errors.Is(err, invalidRevision) {
				v.deckMeta, err = s.lastReadable(e.Name())
			}
		} else {
			v, err = s.public(e.Name())
		}
		if err != nil {
			var problem apiError
			if errors.As(err, &problem) && problem.status == 404 {
				continue
			}
			if !private {
				continue
			}
			return nil, err
		}
		if !private {
			if !studentCanOpen(v, blocked) {
				continue
			}
			v = studentView(v)
		}
		list = append(list, v.deckMeta)
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].Updated > list[j].Updated })
	return list, nil
}

// Hiding a previously saved deck must still work while the bucket is down.
// Newly referenced files always require a size and existence check. The
// revision is checked again inside the write lock below.
func (s *slideStore) knownImages(id string, base int, d deck) bool {
	ids := imageIDs(d)
	if len(ids) == 0 {
		return true
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	v, err := s.read(id, 0)
	if err != nil || v.Revision != base {
		return false
	}
	known := map[string]bool{}
	for _, k := range imageIDs(v.Deck) {
		known[k] = true
	}
	for _, k := range ids {
		if !known[k] {
			return false
		}
	}
	return true
}

func (s *slideStore) saveContext(ctx context.Context, id string, c deckChange) (deckVersion, error) {
	var current deckVersion
	if c.CourseID != "" && !slideID.MatchString(c.CourseID) {
		return current, apiError{400, "Неизвестный курс."}
	}
	if c.Base == nil || *c.Base < 0 || !clientKey.MatchString(c.Mutation) || (c.Mode != "auto" && c.Mode != "draft" && c.Mode != "publish" && c.Mode != "unpublish") {
		return current, apiError{400, "Проверьте версию лекции и способ сохранения."}
	}
	if err := s.validate(c.Deck, c.Mode == "publish"); err != nil {
		return current, err
	}
	if c.Mode != "unpublish" || !s.knownImages(id, *c.Base, c.Deck) {
		if err := s.media.require(ctx, c.Deck); err != nil {
			return current, err
		}
	}
	payload, err := json.Marshal(c)
	if err != nil {
		return current, err
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(payload))
	s.mu.Lock()
	defer s.mu.Unlock()
	dir := filepath.Join(s.dir, id)
	prior, err := revisions(dir)
	if err != nil {
		return current, err
	}
	if len(prior) > 0 {
		current, err = s.read(id, prior[len(prior)-1])
		if err != nil {
			return current, err
		}
		if current.Mutation == c.Mutation {
			if current.Digest == digest && current.Revision == *c.Base+1 {
				return current, nil
			}
			return deckVersion{}, apiError{409, "Запрос сохранения изменился. Проверьте версии лекции."}
		}
	}
	if current.Revision != *c.Base {
		return deckVersion{}, apiError{409, "На сервере уже есть другая версия."}
	}
	courseID := c.CourseID
	if courseID == "" {
		courseID = current.CourseID
	}
	if current.CourseID == courseID && redundantSnapshot(current.Revision, current.Published, current.Mode, c.Mode, current.Deck, c.Deck) {
		current.Unchanged = true
		current.Mutation = c.Mutation
		current.Digest = ""
		return current, nil
	}
	rev := current.Revision + 1
	published := current.Published
	if c.Mode == "publish" {
		published = rev
	} else if c.Mode == "unpublish" {
		published = 0
	}
	meta := deckMeta{CourseID: courseID, Mode: c.Mode, ID: id, Kind: c.Deck.Kind, Revision: rev, Published: published, Title: c.Deck.Title, Count: len(c.Deck.Slides), Updated: time.Now().UnixMilli()}
	for _, p := range c.Deck.Slides {
		if p.Kind == "question" {
			meta.Questions++
		}
	}
	v := deckVersion{deckMeta: meta, Deck: c.Deck, Mutation: c.Mutation, Digest: digest}
	if err = writeVersion(dir, versionPath(dir, rev), v); err != nil {
		return v, err
	}
	// Keep only the latest automatic snapshot. Never remove the previous
	// head until its successor is durably on disk.
	if current.Mode == "auto" && current.Revision != published {
		_ = os.Remove(versionPath(dir, current.Revision))
		prior = prior[:len(prior)-1]
	}
	trimVersions(dir, prior, published)
	return v, nil
}
