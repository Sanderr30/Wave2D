package main

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

const slideLimit = 512 << 10
const keepVersions = 30

var slideID = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)
var revisionFile = regexp.MustCompile(`^[0-9]{10}\.json$`)
var invalidRevision = errors.New("invalid slide revision")

type slide struct {
	ID          string                     `json:"id"`
	Kind        string                     `json:"kind"`
	Title       string                     `json:"title"`
	Text        string                     `json:"text,omitempty"`
	Formula     string                     `json:"formula,omitempty"`
	Experiment  string                     `json:"experiment,omitempty"`
	Parameters  map[string]json.RawMessage `json:"parameters,omitempty"`
	Options     []string                   `json:"options,omitempty"`
	Correct     *int                       `json:"correct,omitempty"`
	Explanation string                     `json:"explanation,omitempty"`
	Visual      string                     `json:"visual,omitempty"`
	Reveal      bool                       `json:"reveal,omitempty"`
	NoTitle     bool                       `json:"noTitle,omitempty"`
	NoText      bool                       `json:"noText,omitempty"`
	NoArt       bool                       `json:"noArt,omitempty"`
	Extras      []slideExtra               `json:"extras,omitempty"`
	Layout      map[string]blockBox        `json:"layout,omitempty"`
}
type deck struct {
	Kind     string  `json:"kind,omitempty"`
	Title    string  `json:"title"`
	Slides   []slide `json:"slides"`
	Feedback string  `json:"feedback,omitempty"`
}
type deckMeta struct {
	Kind      string `json:"kind,omitempty"`
	ID        string `json:"id"`
	Revision  int    `json:"revision"`
	Published int    `json:"published"`
	Updated   int64  `json:"updated"`
	Title     string `json:"title"`
	Count     int    `json:"count"`
	Questions int    `json:"questions"`
	Damaged   bool   `json:"damaged,omitempty"`
}
type deckVersion struct {
	deckMeta
	Deck     deck   `json:"deck"`
	Mutation string `json:"mutation,omitempty"`
	Digest   string `json:"digest,omitempty"`
}
type deckChange struct {
	Base     *int   `json:"base"`
	Mutation string `json:"mutation"`
	Mode     string `json:"mode"`
	Deck     deck   `json:"deck"`
}
type slideStore struct {
	mu        sync.RWMutex
	dir       string
	key       [32]byte
	classroom *classroom
	graphs    map[string]model
	visuals   map[string]bool
	builtins  map[string]bool
}

func openSlides(dir, key string, c catalog, rooms *classroom) (*slideStore, error) {
	s := &slideStore{dir: dir, classroom: rooms, graphs: make(map[string]model)}
	s.visuals = make(map[string]bool)
	for _, v := range c.Visuals {
		s.visuals[v] = true
	}
	s.builtins = make(map[string]bool)
	for _, id := range c.Lectures {
		s.builtins["lecture/"+id] = true
	}
	for _, q := range c.Practice {
		s.builtins["practice/"+q.ID] = true
	}
	s.builtins["sandbox/quantum"] = true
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
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	if key == "" {
		name := filepath.Join(dir, "editor.key")
		raw, err := os.ReadFile(name)
		if os.IsNotExist(err) {
			raw = []byte(randomHex(32) + "\n")
			err = os.WriteFile(name, raw, 0600)
		}
		if err != nil {
			return nil, err
		}
		key = strings.TrimSpace(string(raw))
	}
	if len(key) < 24 || len(key) > 256 || strings.ContainsAny(key, " \t\r\n") {
		return nil, errors.New("WAVE2D_EDITOR_KEY must contain 24 to 256 non-space characters")
	}
	s.key = sha256.Sum256([]byte(key))
	return s, nil
}

func (s *slideStore) validate(d deck, complete bool) error {
	if d.Kind != "" && d.Kind != "lecture" && d.Kind != "test" {
		return apiError{400, "Выберите лекцию или тест."}
	}
	hasQuestion := false
	if d.Feedback != "" && d.Feedback != "each" && d.Feedback != "end" {
		return apiError{400, "Выберите время проверки ответов."}
	}
	if len(d.Slides) < 1 || len(d.Slides) > 60 || utf8.RuneCountInString(d.Title) > 160 {
		return apiError{400, "Допустимы 1–60 слайдов и название до 160 символов."}
	}
	if complete && strings.TrimSpace(d.Title) == "" {
		return apiError{400, "Укажите название лекции."}
	}
	seen := map[string]bool{}
	for i, p := range d.Slides {
		bad := func(reason string) error { return apiError{400, fmt.Sprintf("Слайд %d. %s", i+1, reason)} }
		if !slideID.MatchString(p.ID) || seen[p.ID] {
			return bad("Проверьте идентификатор слайда.")
		}
		seen[p.ID] = true
		if err := s.checkBlocks(p, complete); err != "" {
			return bad(err)
		}
		maxTitle := 300
		if p.Kind == "question" {
			maxTitle = 1000
		}
		if utf8.RuneCountInString(p.Title) > maxTitle || utf8.RuneCountInString(p.Text) > 8000 || utf8.RuneCountInString(p.Formula) > 1000 || utf8.RuneCountInString(p.Explanation) > 2000 {
			return bad("Слишком длинный текст.")
		}
		if p.Kind != "question" && (len(p.Options) > 0 || p.Correct != nil || p.Explanation != "") {
			return bad("Варианты ответа допустимы только в вопросе.")
		}
		if p.Experiment != "" || p.Kind == "experiment" || len(p.Parameters) > 0 {
			graph, ok := s.graphs[p.Experiment]
			if !ok {
				return bad("Выберите опыт из библиотеки.")
			}
			if len(p.Parameters) > 0 {
				if len(p.Parameters) != len(graph.controls) {
					return bad("Укажите все параметры опыта.")
				}
				if _, err := graph.parameters(p.Parameters); err != nil {
					return bad("Проверьте параметры опыта.")
				}
			}
		}
		switch p.Kind {
		case "text", "cover", "experiment":
			if complete && strings.TrimSpace(p.Title+p.Text+p.Formula) == "" && p.Visual == "" && p.Experiment == "" && !p.hasExtraContent() {
				return bad("Заполните или удалите пустой слайд.")
			}
		case "question":
			hasQuestion = true
			if len(p.Options) < 2 || len(p.Options) > 6 || (p.Correct != nil && (*p.Correct < 0 || *p.Correct >= len(p.Options))) {
				return bad("Нужно от двух до шести вариантов ответа.")
			}
			if complete && (strings.TrimSpace(p.Title) == "" || p.Correct == nil) {
				return bad("Введите вопрос и отметьте правильный ответ.")
			}
			options := map[string]bool{}
			for _, v := range p.Options {
				value := strings.ToLower(strings.Join(strings.Fields(v), " "))
				if utf8.RuneCountInString(v) > 500 || (complete && (value == "" || options[value])) {
					return bad("Проверьте варианты ответа. Они должны отличаться.")
				}
				options[value] = true
			}
		default:
			return bad("Неизвестный тип слайда.")
		}
	}
	if complete && d.Kind == "test" && !hasQuestion {
		return apiError{400, "Добавьте в тест хотя бы один вопрос."}
	}
	return nil
}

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
	list := []deckMeta{}
	for _, e := range entries {
		if !e.IsDir() || !slideID.MatchString(e.Name()) {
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
		list = append(list, v.deckMeta)
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].Updated > list[j].Updated })
	return list, nil
}
func (s *slideStore) save(id string, c deckChange) (deckVersion, error) {
	var current deckVersion
	if c.Base == nil || *c.Base < 0 || !clientKey.MatchString(c.Mutation) || (c.Mode != "draft" && c.Mode != "publish" && c.Mode != "unpublish") {
		return current, apiError{400, "Проверьте версию лекции и способ сохранения."}
	}
	if err := s.validate(c.Deck, c.Mode == "publish"); err != nil {
		return current, err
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
	rev := current.Revision + 1
	published := current.Published
	if c.Mode == "publish" {
		published = rev
	} else if c.Mode == "unpublish" {
		published = 0
	}
	meta := deckMeta{ID: id, Kind: c.Deck.Kind, Revision: rev, Published: published, Title: c.Deck.Title, Count: len(c.Deck.Slides), Updated: time.Now().UnixMilli()}
	for _, p := range c.Deck.Slides {
		if p.Kind == "question" {
			meta.Questions++
		}
	}
	v := deckVersion{deckMeta: meta, Deck: c.Deck, Mutation: c.Mutation, Digest: digest}
	if err = writeVersion(dir, versionPath(dir, rev), v); err != nil {
		return v, err
	}
	trimVersions(dir, prior, published)
	return v, nil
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
		return map[string]any{"enabled": s.dir != ""}, nil
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, valid := requestOrigin(origin)
		if !valid || !strings.EqualFold(u.Host, r.Host) {
			return nil, apiError{403, "Запрос с другого сайта."}
		}
	}
	if path == "rooms" && r.Method == http.MethodPost {
		return s.startLocalPoll(w, r)
	}
	if s.dir == "" {
		return nil, apiError{503, "Серверное хранение отключено."}
	}
	parts := strings.Split(path, "/")
	private := parts[0] == "editor" || parts[0] == "editor-courses"
	if private {
		key, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		digest := sha256.Sum256([]byte(key))
		if !ok || subtle.ConstantTimeCompare(digest[:], s.key[:]) != 1 {
			return nil, apiError{401, "Проверьте ключ преподавателя."}
		}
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
		return s.save(id, change)
	}
	if len(parts) == 3 && r.Method == "POST" {
		if private && parts[2] == "rooms" {
			return s.startPoll(w, r, id)
		}
		if !private && parts[2] == "check" {
			return s.check(w, r, id)
		}
		if !private && parts[2] == "attempt" {
			return s.attempt(w, r, id)
		}
	}
	if r.Method != "GET" {
		return nil, apiError{405, "Метод не поддерживается."}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if private {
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
				list = append(list, v.deckMeta)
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
	v, err := s.public(id)
	if err != nil {
		return nil, err
	}
	v.Mutation = ""
	v.Digest = ""
	for i := range v.Deck.Slides {
		v.Deck.Slides[i].Correct = nil
		v.Deck.Slides[i].Explanation = ""
	}
	return v, nil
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
