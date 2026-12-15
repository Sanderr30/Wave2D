package main

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"time"
)

// Bound the peak memory used by simultaneous image decodes and slow consumers.
// Request bodies are read after admission, not while waiting for a slot.
var uploads = make(chan struct{}, 1)
var downloads = make(chan struct{}, 6)
var mediaMissing = apiError{404, "Изображение недоступно."}
var mediaOffline = apiError{503, "Нет связи с хранилищем изображений. Попробуйте ещё раз."}

type mediaService struct{ store mediaStore }

type servedImage struct {
	body    []byte
	mime    string
	release func()
}

type mediaAccess struct {
	ID    string `json:"id"`
	Deck  string `json:"deck,omitempty"`
	Room  string `json:"room,omitempty"`
	Token string `json:"token,omitempty"`
}

func containsImage(blocks []slideExtra, id string) bool {
	for _, e := range blocks {
		if e.Kind == "image" && e.Value == id {
			return true
		}
	}
	return false
}

// A digest is not a bearer credential. Recheck publication visibility, the
// current round or the actual pages released to this test attempt on each read.
func (s *slideStore) canReadImage(in mediaAccess, access identity) bool {
	if !imageKey.MatchString(in.ID) || len(in.Token) > 64 {
		return false
	}
	if in.Room != "" {
		if in.Deck != "" || len(in.Room) != 6 {
			return false
		}
		c := s.classroom
		c.mu.Lock()
		defer c.mu.Unlock()
		room := c.rooms[in.Room]
		if room == nil || room.demoLogin && !c.mockITMO || !room.expires.After(c.now()) || !room.matchesIdentity(in.Token, access) {
			return false
		}
		q := c.view(room, in.Token)["question"].(question)
		return containsImage(q.Extras, in.ID)
	}
	if in.Deck == "" {
		return access.admin && in.Token == ""
	}
	if !slideID.MatchString(in.Deck) {
		return false
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	var v deckVersion
	var err error
	if access.lecturer && in.Token == "" {
		v, err = s.public(in.Deck)
	} else {
		v, err = s.visibleDeck(in.Deck)
	}
	if err != nil {
		return false
	}
	if v.Deck.Kind == "test" {
		reg := &s.attempts
		reg.mu.Lock()
		defer reg.mu.Unlock()
		a := reg.entries[in.Token]
		if a == nil || !a.expires.After(s.classroom.now()) || a.owner != access.isu || a.path != "public/"+v.ID || a.revision != v.Revision {
			return false
		}
		for _, p := range v.Deck.Slides {
			if (p.Kind != "question" || a.seen[p.ID]) && containsImage(p.Extras, in.ID) {
				return true
			}
		}
		return false
	}
	if !access.lecturer {
		v = studentView(v)
	}
	for _, p := range v.Deck.Slides {
		if containsImage(p.Extras, in.ID) {
			return true
		}
	}
	return false
}

func (s *slideStore) mediaRequest(w http.ResponseWriter, r *http.Request, path string, access identity) (any, error) {
	if r.Method != "POST" {
		return nil, mediaMissing
	}
	if path != "media/read" && !access.admin {
		return nil, adminOnly
	}
	store := s.media.store
	if store == nil {
		return nil, apiError{503, "Серверное хранение изображений отключено."}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	switch path {
	case "media/upload":
		if content, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); content != "application/octet-stream" {
			return nil, apiError{415, "Нужен файл изображения."}
		}
		if r.ContentLength > maxImageBytes {
			return nil, apiError{413, "Изображение больше 8 МиБ."}
		}
		select {
		case uploads <- struct{}{}:
			defer func() { <-uploads }()
		case <-ctx.Done():
			return nil, mediaOffline
		}
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxImageBytes))
		if err != nil {
			var large *http.MaxBytesError
			if errors.As(err, &large) {
				return nil, apiError{413, "Изображение больше 8 МиБ."}
			}
			return nil, apiError{400, "Не удалось получить изображение."}
		}
		content, err := inspectImage(b)
		if err != nil {
			return nil, err
		}
		id := imageDigest(b)
		// Re-uploading after an interrupted request always produces the same key.
		if err = store.put(ctx, id, b, content); err != nil {
			return nil, mediaOffline
		}
		return map[string]any{"id": id, "type": content, "size": len(b)}, nil
	case "media/check":
		var in struct {
			IDs []string `json:"ids"`
		}
		if err := slideBody(w, r, &in); err != nil {
			return nil, err
		}
		missing, total, err := s.media.check(ctx, in.IDs)
		if err != nil {
			return nil, err
		}
		return map[string]any{"missing": missing, "bytes": total}, nil
	case "media/read":
		var in mediaAccess
		if err := slideBody(w, r, &in); err != nil {
			return nil, err
		}
		if !s.canReadImage(in, access) {
			return nil, mediaMissing
		}
		select {
		case downloads <- struct{}{}:
		case <-ctx.Done():
			return nil, mediaOffline
		}
		release := func() { <-downloads }
		read := store.get
		if remote, ok := store.(*bucketMedia); ok {
			read = remote.deliver
		}
		b, err := read(ctx, in.ID)
		kind := mediaMIME(b)
		if err != nil || kind == "" {
			release()
			if errors.Is(err, fs.ErrNotExist) {
				return nil, mediaMissing
			}
			return nil, mediaOffline
		}
		return servedImage{b, kind, release}, nil
	}
	return nil, mediaMissing
}

func imageIDs(d deck) []string {
	ids := []string{}
	seen := map[string]bool{}
	for _, p := range d.Slides {
		for _, e := range p.Extras {
			if e.Kind == "image" && !seen[e.Value] {
				ids = append(ids, e.Value)
				seen[e.Value] = true
			}
		}
	}
	return ids
}

func (s mediaService) require(ctx context.Context, d deck) error {
	ids := imageIDs(d)
	if len(ids) == 0 {
		return nil
	}
	missing, _, err := s.check(ctx, ids)
	if err != nil {
		return err
	}
	if len(missing) != 0 {
		return apiError{422, "Не загружены все изображения. Откройте копию с вложениями."}
	}
	return nil
}

// Size checks never hold the lecture-store lock across a remote request.
func (s mediaService) check(ctx context.Context, ids []string) ([]string, int64, error) {
	if len(ids) > maxDeckImages {
		return nil, 0, apiError{413, "Не более 64 разных изображений в одном материале."}
	}
	if s.store == nil {
		return nil, 0, mediaOffline
	}
	for _, id := range ids {
		if !imageKey.MatchString(id) {
			return nil, 0, apiError{400, "Некорректный адрес изображения."}
		}
	}
	ctx, cancel := context.WithTimeout(ctx, 9*time.Second)
	defer cancel()
	type check struct {
		id   string
		size int64
		err  error
	}
	checks := make(chan check, len(ids))
	slots := make(chan struct{}, 6)
	for _, id := range ids {
		select {
		case slots <- struct{}{}:
		case <-ctx.Done():
			return nil, 0, mediaOffline
		}
		go func() {
			defer func() { <-slots }()
			n, err := s.store.size(ctx, id)
			checks <- check{id, n, err}
		}()
	}
	var total int64
	missing := []string{}
	for range ids {
		res := <-checks
		if errors.Is(res.err, fs.ErrNotExist) {
			missing = append(missing, res.id)
			continue
		}
		if res.err != nil || res.size <= 0 || res.size > maxImageBytes {
			return nil, 0, mediaOffline
		}
		total += res.size
		if total > maxDeckMedia {
			return nil, 0, apiError{413, "Общий размер изображений больше 64 МиБ."}
		}
	}
	return missing, total, nil
}
