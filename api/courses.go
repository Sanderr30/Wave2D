package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

// A course links to a lecture, a built-in exercise or experiment, or the current public
// revision of a deck. It never contains a second copy of the answer keys.
type courseItem struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
	// Keys of test items in this program, in the order chosen for this lecture.
	Tests  []string `json:"tests,omitempty"`
	Hidden bool     `json:"hidden,omitempty"`
}

func (item courseItem) key() string { return item.Kind + "/" + item.ID }

// A deck can change type after the course has been published. Classify it
// using the same revision that the viewer can actually open.
func (item courseItem) role(d deckVersion) string {
	switch item.Kind {
	case "deck":
		if d.Deck.Kind == "test" {
			return "test"
		}
		return "lecture"
	case "practice":
		return "test"
	default:
		return item.Kind
	}
}

func (item courseItem) linkedTests(roles map[string]string) []string {
	if len(item.Tests) == 0 || roles[item.key()] != "lecture" {
		return nil
	}
	var links []string
	seen := map[string]bool{}
	for _, k := range item.Tests {
		if roles[k] == "test" && !seen[k] {
			links = append(links, k)
			seen[k] = true
		}
	}
	return links
}

type courseData struct {
	Title string       `json:"title"`
	Items []courseItem `json:"items"`
}
type courseVersion struct {
	Unchanged bool   `json:"unchanged,omitempty"`
	ID        string `json:"id"`
	courseData
	Revision  int    `json:"revision"`
	Published int    `json:"published"`
	Updated   int64  `json:"updated"`
	Mutation  string `json:"mutation,omitempty"`
	Digest    string `json:"digest,omitempty"`
	Damaged   bool   `json:"damaged,omitempty"`
}
type courseChange struct {
	courseData
	Base     *int   `json:"base"`
	Mode     string `json:"mode"`
	Mutation string `json:"mutation"`
}

func (s *slideStore) courseDir(id string) string { return filepath.Join(s.dir, ".courses", id) }
func (s *slideStore) courseVersion(id string, n int) (courseVersion, error) {
	var v courseVersion
	dir := s.courseDir(id)
	if n == 0 {
		list, err := revisions(dir)
		if err != nil {
			return v, err
		}
		if len(list) == 0 {
			return v, apiError{404, "Курс не найден."}
		}
		n = list[len(list)-1]
	}
	b, err := os.ReadFile(versionPath(dir, n))
	if err != nil {
		return v, err
	}
	if json.Unmarshal(b, &v) != nil || v.ID != id || v.Revision != n || v.Published < 0 || v.Published > n || len(v.Items) > 100 {
		return courseVersion{}, invalidRevision
	}
	for _, item := range v.Items {
		if !slideID.MatchString(item.ID) || len(item.Tests) > len(v.Items) {
			return courseVersion{}, invalidRevision
		}
	}
	return v, nil
}

func (s *slideStore) publishedCourse(id string) (courseVersion, error) {
	v, err := s.courseVersion(id, 0)
	if err != nil {
		return v, err
	}
	if v.Published == 0 {
		return courseVersion{}, apiError{404, "Курс не опубликован."}
	}
	if v.Published != v.Revision {
		v, err = s.courseVersion(id, v.Published)
		if err != nil {
			return courseVersion{}, err
		}
		if v.Published != v.Revision {
			return courseVersion{}, invalidRevision
		}
	}
	return v, nil
}

func (s *slideStore) courseView(id string, private bool) (courseVersion, error) {
	if private {
		return s.courseVersion(id, 0)
	}
	v, err := s.publishedCourse(id)
	if err != nil {
		return courseVersion{}, err
	}
	v.Mutation = ""
	v.Digest = ""
	// Revoking an individual publication must also remove it from all courses.
	visible := make([]courseItem, 0, len(v.Items))
	roles := make(map[string]string, len(v.Items))
	for _, item := range v.Items {
		if item.Hidden {
			continue
		}
		var d deckVersion
		if item.Kind == "deck" {
			d, err = s.public(item.ID)
			if err != nil {
				continue
			}
		} else if !s.builtins[item.key()] {
			continue
		}
		roles[item.key()] = item.role(d)
		visible = append(visible, item)
	}
	for i, item := range visible {
		visible[i].Tests = item.linkedTests(roles)
	}
	v.Items = visible
	return v, nil
}
func (s *slideStore) saveCourse(id string, in courseChange) (courseVersion, error) {
	var current courseVersion
	if in.Base == nil || *in.Base < 0 || !clientKey.MatchString(in.Mutation) || (in.Mode != "draft" && in.Mode != "publish" && in.Mode != "unpublish") {
		return current, apiError{400, "Проверьте версию и способ сохранения."}
	}
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" || utf8.RuneCountInString(in.Title) > 160 || len(in.Items) > 100 || in.Items == nil {
		return current, apiError{400, "Укажите название курса и до 100 материалов."}
	}
	if in.Mode == "publish" && len(in.Items) == 0 {
		return current, apiError{400, "Добавьте в курс хотя бы один материал."}
	}
	b, err := json.Marshal(in)
	if err != nil {
		return current, err
	}
	digest := fmt.Sprintf("%x", sha256.Sum256(b))
	s.mu.Lock()
	defer s.mu.Unlock()
	dir := s.courseDir(id)
	prior, err := revisions(dir)
	if err != nil {
		return current, err
	}
	if len(prior) > 0 {
		current, err = s.courseVersion(id, prior[len(prior)-1])
		if err != nil {
			return current, err
		}
		if current.Mutation == in.Mutation {
			if current.Digest == digest && current.Revision == *in.Base+1 {
				return current, nil
			}
			return current, apiError{409, "Запрос сохранения изменился."}
		}
	}
	if current.Revision != *in.Base {
		return current, apiError{409, "Курс уже изменился. Откройте свежую версию или сохраните копию."}
	}
	roles := make(map[string]string, len(in.Items))
	for _, it := range in.Items {
		k := it.key()
		if !slideID.MatchString(it.ID) || roles[k] != "" {
			return current, apiError{400, "Проверьте список материалов. Повторять материалы нельзя."}
		}
		var d deckVersion
		if it.Kind == "deck" {
			if in.Mode == "publish" && !it.Hidden {
				d, err = s.public(it.ID)
				if err != nil {
					return current, apiError{400, "Сначала опубликуйте все материалы курса."}
				}
			} else if d, err = s.read(it.ID, 0); err != nil {
				return current, apiError{400, "Материал не найден в библиотеке."}
			}
		} else if !s.builtins[k] {
			return current, apiError{400, "Неизвестный материал курса."}
		}
		roles[k] = it.role(d)
	}
	for _, it := range in.Items {
		if len(it.Tests) > len(in.Items) || len(it.Tests) != len(it.linkedTests(roles)) {
			return current, apiError{400, "К лекции можно прикрепить только тесты из этого курса, каждый по одному разу."}
		}
	}
	if redundantSnapshot(current.Revision, current.Published, "", in.Mode, current.courseData, in.courseData) {
		current.Unchanged = true
		current.Mutation = in.Mutation
		current.Digest = ""
		return current, nil
	}
	n := current.Revision + 1
	pub := current.Published
	if in.Mode == "publish" {
		pub = n
	} else if in.Mode == "unpublish" {
		pub = 0
	}
	v := courseVersion{ID: id, courseData: in.courseData, Revision: n, Published: pub, Updated: time.Now().UnixMilli(), Mutation: in.Mutation, Digest: digest}
	if err = writeVersion(dir, versionPath(dir, n), v); err != nil {
		return current, err
	}
	trimVersions(dir, prior, pub)
	return v, nil
}

// The editor can open an older program without republishing it. References
// continue to point at the current public version of each individual deck.
func (s *slideStore) courseHistory(id string) ([]courseVersion, error) {
	revs, err := revisions(s.courseDir(id))
	if err != nil {
		return nil, err
	}
	items := []courseVersion{}
	for i := len(revs) - 1; i >= 0; i-- {
		v, err := s.courseVersion(id, revs[i])
		if errors.Is(err, invalidRevision) {
			continue
		}
		if err != nil {
			return nil, err
		}
		v.Mutation = ""
		v.Digest = ""
		items = append(items, v)
	}
	return items, nil
}

func (s *slideStore) courseRequest(w http.ResponseWriter, r *http.Request, parts []string, private bool) (any, error) {
	history := private && len(parts) == 3 && parts[2] == "history"
	if (len(parts) > 2 && !history) || len(parts) >= 2 && !slideID.MatchString(parts[1]) {
		return nil, apiError{404, "Курс не найден."}
	}
	if private && len(parts) == 2 && r.Method == http.MethodPut {
		var in courseChange
		if err := slideBody(w, r, &in); err != nil {
			return nil, err
		}
		return s.saveCourse(parts[1], in)
	}
	if r.Method != http.MethodGet {
		return nil, apiError{405, "Метод не поддерживается."}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	if history {
		return s.courseHistory(parts[1])
	}
	if len(parts) == 2 {
		return s.courseView(parts[1], private)
	}
	entries, err := os.ReadDir(s.courseDir(""))
	list := []courseVersion{}
	if os.IsNotExist(err) {
		return list, nil
	}
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if !e.IsDir() || !slideID.MatchString(e.Name()) {
			continue
		}
		v, err := s.courseView(e.Name(), private)
		if private && errors.Is(err, invalidRevision) {
			// Keep readable revisions reachable, but never overwrite broken storage.
			history, readErr := s.courseHistory(e.Name())
			if readErr != nil {
				return nil, readErr
			}
			if len(history) > 0 {
				recovered := history[0]
				recovered.Damaged = true
				list = append(list, recovered)
			}
			continue
		}
		var problem apiError
		if errors.Is(err, invalidRevision) || errors.As(err, &problem) && problem.status == 404 {
			continue
		}
		if err != nil {
			return nil, err
		}
		list = append(list, v)
	}
	sort.SliceStable(list, func(i, j int) bool { return list[i].Updated > list[j].Updated })
	return list, nil
}
