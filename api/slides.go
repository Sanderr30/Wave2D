package main

import (
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
)

const slideLimit = 512 << 10
const keepVersions = 30

var slideID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
var revisionFile = regexp.MustCompile(`^[0-9]{10}\.json$`)
var invalidRevision = errors.New("invalid slide revision")

type slide struct {
	ID           string                     `json:"id"`
	Kind         string                     `json:"kind"`
	Title        string                     `json:"title"`
	Text         string                     `json:"text,omitempty"`
	Formula      string                     `json:"formula,omitempty"`
	Experiment   string                     `json:"experiment,omitempty"`
	Parameters   map[string]json.RawMessage `json:"parameters,omitempty"`
	Question     *string                    `json:"question,omitempty"`
	Options      []string                   `json:"options,omitempty"`
	Correct      *int                       `json:"correct,omitempty"`
	Explanation  string                     `json:"explanation,omitempty"`
	Visual       string                     `json:"visual,omitempty"`
	LocalCheck   bool                       `json:"localCheck,omitempty"`
	AllowOverlap bool                       `json:"allowOverlap,omitempty"`
	Reveal       bool                       `json:"reveal,omitempty"`
	NoTitle      bool                       `json:"noTitle,omitempty"`
	NoText       bool                       `json:"noText,omitempty"`
	NoArt        bool                       `json:"noArt,omitempty"`
	Extras       []slideExtra               `json:"extras,omitempty"`
	Layout       map[string]blockBox        `json:"layout,omitempty"`
}

func (p slide) hasQuestion() bool {
	return p.Kind == "question" || p.Question != nil
}

func (p slide) questionPrompt() string {
	if p.Question != nil {
		return *p.Question
	}
	return p.Title
}

type deck struct {
	Kind     string  `json:"kind,omitempty"`
	Title    string  `json:"title"`
	Slides   []slide `json:"slides"`
	Feedback string  `json:"feedback,omitempty"`
}
type deckMeta struct {
	CourseID  string `json:"courseId,omitempty"`
	Kind      string `json:"kind,omitempty"`
	ID        string `json:"id"`
	Revision  int    `json:"revision"`
	Published int    `json:"published"`
	Updated   int64  `json:"updated"`
	Title     string `json:"title"`
	Count     int    `json:"count"`
	Questions int    `json:"questions"`
	Mode      string `json:"mode,omitempty"`
	Damaged   bool   `json:"damaged,omitempty"`
}
type deckVersion struct {
	Unchanged bool `json:"unchanged,omitempty"`
	deckMeta
	Deck     deck   `json:"deck"`
	Mutation string `json:"mutation,omitempty"`
	Digest   string `json:"digest,omitempty"`
}
type deckChange struct {
	CourseID string `json:"courseId,omitempty"`
	Base     *int   `json:"base"`
	Mutation string `json:"mutation"`
	Mode     string `json:"mode"`
	Deck     deck   `json:"deck"`
}
type slideStore struct {
	media     mediaService
	example   deck
	programs  []courseVersion
	mu        sync.RWMutex
	dir       string
	practice  map[string]deckVersion
	attempts  attemptStore
	classroom *classroom
	graphs    map[string]model
	visuals   map[string]bool
	builtins  map[string]bool
}

func openSlides(dir string, c catalog, rooms *classroom) (*slideStore, error) {
	s := &slideStore{example: c.Example, programs: c.Programs, dir: dir, classroom: rooms, graphs: make(map[string]model)}
	s.visuals = make(map[string]bool)
	for _, v := range c.Visuals {
		s.visuals[v] = true
	}
	s.builtins = make(map[string]bool)
	for _, id := range c.Lectures {
		s.builtins["lecture/"+id] = true
	}
	s.practice = make(map[string]deckVersion)
	for _, q := range c.Practice {
		s.practice[q.ID] = makePractice(q)
		s.builtins["practice/"+q.ID] = true
	}
	s.builtins["sandbox/quantum"] = true
	s.graphs["quantum"] = model{controls: map[string]control{}}
	for _, w := range c.Workshops {
		s.builtins["sandbox/"+w.ID] = true
	}
	for _, g := range c.Experiments {
		s.builtins["lab/"+g.ID] = true
		controls := map[string]control{}
		for _, k := range g.Controls {
			controls[k.Key] = k
		}
		s.graphs[g.ID] = model{controls: controls}
	}
	if dir == "" {
		return s, nil
	}
	s.media.store = localStore(dir)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	return s, nil
}

func slideBody(w http.ResponseWriter, r *http.Request, dst any) error {
	media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if media != "application/json" {
		return apiError{415, "Нужен JSON."}
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, slideLimit))
	dec.DisallowUnknownFields()
	err := dec.Decode(dst)
	if err == nil {
		err = dec.Decode(new(any))
		if err == io.EOF {
			return nil
		}
	}
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		return apiError{413, "Файл больше 512 КиБ."}
	}
	return apiError{400, "Проверьте формат запроса."}
}
func (s *slideStore) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	value, err := s.handle(w, r)
	if err == nil {
		if img, ok := value.(servedImage); ok {
			defer img.release()
			w.Header().Set("Content-Type", img.mime)
			w.Header().Set("Content-Length", strconv.Itoa(len(img.body)))
			w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
			_, _ = w.Write(img.body)
			return
		}
		sendJSON(w, 200, value)
		return
	}
	var failure apiError
	if !errors.As(err, &failure) {
		failure = apiError{503, "Ошибка хранилища лекций. Скачайте резервную копию."}
	}
	sendJSON(w, failure.status, map[string]string{"error": failure.message})
}

func (s *slideStore) handle(w http.ResponseWriter, r *http.Request) (any, error) {
	path := strings.TrimPrefix(r.URL.Path, "/api/slides/")
	if path == "status" && r.Method == "GET" {
		return s.classroom.accessStatus(r, s.dir != ""), nil
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, valid := requestOrigin(origin)
		if !valid || !strings.EqualFold(u.Host, r.Host) {
			return nil, apiError{403, "Запрос с другого сайта."}
		}
	}
	access := s.classroom.identityFor(r)
	if strings.HasPrefix(path, "media/") {
		return s.mediaRequest(w, r, path, access)
	}
	parts := strings.Split(path, "/")
	private := parts[0] == "editor" || parts[0] == "editor-courses" || parts[0] == "editor-legacy"
	if path == "editor-example" && r.Method == "GET" {
		if !access.admin {
			return nil, adminOnly
		}
		return s.example, nil
	}
	if private && !access.admin {
		return nil, adminOnly
	}
	if parts[0] == "editor-legacy" {
		if path != "editor-legacy" || r.Method != "GET" || os.Getenv("WAVE2D_LEGACY_LESSONS") == "" {
			return nil, apiError{404, "Нет сборника для импорта."}
		}
		file, err := os.Open(os.Getenv("WAVE2D_LEGACY_LESSONS"))
		if err != nil {
			return nil, err
		}
		defer file.Close()
		raw, err := io.ReadAll(io.LimitReader(file, (6<<20)+1))
		if err != nil || len(raw) > 6<<20 || !json.Valid(raw) {
			return nil, apiError{400, "Не удалось прочитать сборник."}
		}
		return json.RawMessage(raw), nil
	}
	if parts[0] == "present" || path == "rooms" {
		if !access.lecturer {
			return nil, presenterOnly
		}
		return s.presenter(w, r, parts, access)
	}
	if parts[0] == "practice" || (parts[0] == "public" && len(parts) == 3 && r.Method == "POST") {
		return s.testRequest(w, r, parts, access)
	}
	if s.dir == "" {
		// In standalone mode the two bundled courses still work. There are
		// deliberately no server publications, not a failed catalog request.
		if r.Method == "GET" && (path == "public" || path == "courses") {
			return []struct{}{}, nil
		}
		return nil, apiError{503, "Серверное хранение отключено."}
	}
	missing := apiError{404, "Страница не найдена."}
	if private && len(parts) == 3 && r.Method == http.MethodDelete && slideID.MatchString(parts[1]) {
		rev, err := strconv.Atoi(parts[2])
		if err != nil || rev < 1 || strconv.Itoa(rev) != parts[2] {
			return nil, missing
		}
		var in struct {
			Base int `json:"base"`
		}
		if err := slideBody(w, r, &in); err != nil {
			return nil, err
		}
		return s.removeRevision(parts[1], rev, in.Base, parts[0] == "editor-courses")
	}
	if parts[0] == "courses" || parts[0] == "editor-courses" {
		return s.courseRequest(w, r, parts, private)
	}
	if !private && parts[0] != "public" {
		return nil, missing
	}
	if len(parts) == 1 && r.Method == "GET" {
		s.mu.RLock()
		defer s.mu.RUnlock()
		return s.list(private)
	}
	if len(parts) < 2 || len(parts) > 3 || !slideID.MatchString(parts[1]) {
		return nil, missing
	}
	id := parts[1]
	if private && len(parts) == 2 && r.Method == "PUT" {
		var change deckChange
		if err := slideBody(w, r, &change); err != nil {
			return nil, err
		}
		return s.saveContext(r.Context(), id, change)
	}
	if private && len(parts) == 3 && parts[2] == "rooms" && r.Method == "POST" {
		return s.startPoll(w, r, id, false)
	}
	if r.Method != "GET" {
		return nil, apiError{405, "Метод не поддерживается."}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if private {
		if len(parts) == 3 && parts[2] == "visibility" {
			return s.publicationStatus(id)
		}
		if len(parts) == 3 && parts[2] == "history" {
			revs, err := revisions(filepath.Join(s.dir, id))
			if err != nil {
				return nil, err
			}
			list := []deckMeta{}
			for i := len(revs) - 1; i >= 0; i-- {
				v, err := s.read(id, revs[i])
				if errors.Is(err, invalidRevision) {
					continue
				}
				if err != nil {
					return nil, err
				}
				if v.Mode != "auto" || i == len(revs)-1 {
					list = append(list, v.deckMeta)
				}
			}
			return list, nil
		}
		if len(parts) == 2 {
			return s.read(id, 0)
		}
		rev, err := strconv.Atoi(parts[2])
		if err != nil || rev < 1 {
			return nil, missing
		}
		return s.read(id, rev)
	}
	if len(parts) != 2 {
		return nil, missing
	}
	v, err := s.visibleDeck(id)
	if err != nil {
		return nil, err
	}
	return studentView(v), nil
}
