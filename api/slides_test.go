package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// All stores, credentials and participant identities in this file are disposable.
const testAdmin = "admin"
const lessonDeck = `{"title":"Волны","slides":[{"id":"one","kind":"cover","title":"Груз"},{"id":"mass","kind":"question","title":"Масса вчетверо","options":["Период вдвое больше","Период вдвое меньше"],"correct":0,"explanation":"Корень из массы"},{"id":"spring","kind":"question","title":"Жёсткость вчетверо","options":["Период вдвое больше","Период вдвое меньше"],"correct":1,"explanation":"Обратная зависимость"}]}`

func lectureStore(t *testing.T, dir string) *slideStore {
	t.Helper()
	var data catalog
	raw, err := os.ReadFile("../web/private/classroom-catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &data); err != nil {
		t.Fatal(err)
	}
	s, err := openSlides(dir, data, newClassroom(data, settings{mockITMO: true}))
	if err != nil {
		t.Fatal(err)
	}
	return s
}
func lectureCall(s *slideStore, method, path, body, key string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://localhost/api/slides/"+path, strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:12345"
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Origin", "http://localhost")
	if key != "" {
		r.Header.Set("X-Wave2D-Demo", key)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}
func lectureEdit(base int, mode, data string) string {
	return fmt.Sprintf(`{"base":%d,"mode":"%s","mutation":"%s","deck":%s}`, base, mode, randomHex(16), data)
}
func expectStatus(t *testing.T, w *httptest.ResponseRecorder, want int) {
	t.Helper()
	if w.Code != want {
		t.Fatalf("expected status %d, received %d (%s)", want, w.Code, w.Body)
	}
	if !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
		t.Error("response can be cached")
	}
}
func TestEditorAccessAndPrivateStorage(t *testing.T) {
	dir := t.TempDir()
	disabled := lectureStore(t, "")
	if got := decode(t, lectureCall(disabled, "GET", "status", "", ""), 200); got["enabled"] != false {
		t.Error("disabled storage reported active")
	}
	for _, endpoint := range []string{"public", "courses"} {
		list := lectureCall(disabled, "GET", endpoint, "", "")
		expectStatus(t, list, 200)
		if strings.TrimSpace(list.Body.String()) != "[]" {
			t.Errorf("standalone %s list should be empty", endpoint)
		}
	}
	expectStatus(t, lectureCall(disabled, "GET", "public/absent", "", ""), 503)
	web := filepath.Join(dir, "web")
	if err := os.MkdirAll(web, 0700); err != nil {
		t.Fatal(err)
	}
	alias := filepath.Join(dir, "alias")
	if err := os.Symlink(web, alias); err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{web, filepath.Join(web, "private"), filepath.Join(alias, "lectures")} {
		if checkPrivateStore(web, private) == nil {
			t.Error("would expose the store through the static server")
		}
	}
	store := filepath.Join(dir, "web-private")
	if err := checkPrivateStore(web, store); err != nil {
		t.Fatal(err)
	}
	s := lectureStore(t, store)
	name := filepath.Join(store, "editor.key")
	if _, err := os.Stat(name); !os.IsNotExist(err) {
		t.Error("legacy credential was created")
	}
	token := testAdmin
	for _, key := range []string{"", "wrong"} {
		for _, path := range []string{"editor", "editor/deck", "editor/deck/history", "editor/deck/1"} {
			expectStatus(t, lectureCall(s, "GET", path, "", key), 403)
		}
		expectStatus(t, lectureCall(s, "PUT", "editor/deck", lectureEdit(0, "publish", lessonDeck), key), 403)
		expectStatus(t, lectureCall(s, "POST", "editor/deck/rooms", "{}", key), 403)
	}
	r := httptest.NewRequest("GET", "http://course.test/api/slides/editor", nil)
	r.Header.Set("Origin", "https://elsewhere.test")
	r.Header.Set("Authorization", "Bearer "+token)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	expectStatus(t, w, 403)
	w = lectureCall(s, "PUT", "editor/deck", lectureEdit(0, "draft", lessonDeck), token)
	expectStatus(t, w, 200)

	s = lectureStore(t, store)
	expectStatus(t, lectureCall(s, "GET", "editor/deck", "", token), 200)
	expectStatus(t, lectureCall(s, "GET", "public/deck", "", ""), 404)
	expectStatus(t, lectureCall(s, "GET", "public/deck/history", "", ""), 404)
	if info, err := os.Stat(versionPath(filepath.Join(store, "deck"), 1)); err != nil || info.Mode().Perm()&0077 != 0 {
		t.Fatal("insecure deck file mode")
	}
	s = lectureStore(t, store)
	expectStatus(t, lectureCall(s, "GET", "editor/deck", "", "old-key"), 403)
	expectStatus(t, lectureCall(s, "GET", "editor/deck", "", testAdmin), 200)
}

func TestSlideHistoryRetryPublicationAndRecovery(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	write := func(body string, status int) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/d", body, testAdmin), status)
	}
	first := lectureEdit(0, "publish", lessonDeck)
	write(first, 200)
	write(first, 200)
	write(strings.Replace(first, "Волны", "Конфликт", 1), 409)
	write(strings.Replace(first, "publish", "draft", 1), 409)
	write(lectureEdit(0, "draft", lessonDeck), 409)
	second := strings.Replace(lessonDeck, "Волны", "Черновик", 1)
	for base := 1; base <= keepVersions+4; base++ {
		write(lectureEdit(base, "draft", strings.Replace(second, "Черновик", fmt.Sprintf("Черновик %d", base), 1)), 200)
	}
	// Neither incomplete writes nor process restarts may expose a draft to a reader.
	path := filepath.Join(dir, "d")
	if err := os.WriteFile(filepath.Join(path, ".saving-partial"), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	s = lectureStore(t, dir)
	w := lectureCall(s, "GET", "public/d", "", "")
	view := decode(t, w, 200)
	if view["title"] != "Волны" || view["revision"] != float64(1) {
		t.Fatalf("wrong published snapshot: %v", view)
	}
	for _, private := range []string{`"correct"`, `"mutation"`, `"explanation"`, `"digest"`, "Черновик", "Корень из массы"} {
		if strings.Contains(w.Body.String(), private) {
			t.Errorf("private field %s in public response", private)
		}
	}
	for _, route := range []string{"public", "editor"} {
		w = lectureCall(s, "GET", route, "", testAdmin)
		expectStatus(t, w, 200)
		if strings.Contains(w.Body.String(), "Черновик") != (route == "editor") {
			t.Error("wrong list visibility")
		}
	}
	history := func() []deckMeta {
		w := lectureCall(s, "GET", "editor/d/history", "", testAdmin)
		expectStatus(t, w, 200)
		var list []deckMeta
		if err := json.Unmarshal(w.Body.Bytes(), &list); err != nil {
			t.Fatal(err)
		}
		return list
	}
	h := history()
	if len(h) != keepVersions+1 || h[0].Revision != keepVersions+5 || h[len(h)-1].Revision != 1 {
		t.Fatalf("wrong revision retention: %+v", h)
	}
	expectStatus(t, lectureCall(s, "GET", "editor/d/2", "", testAdmin), 404)
	original := decode(t, lectureCall(s, "GET", "editor/d/1", "", testAdmin), 200)["deck"]
	body, _ := json.Marshal(original)
	write(lectureEdit(h[0].Revision, "unpublish", string(body)), 200)
	expectStatus(t, lectureCall(s, "GET", "public/d", "", ""), 404)
	expectStatus(t, lectureCall(s, "POST", "public/d/check", `{"slideId":"mass","revision":1,"choice":0}`, ""), 404)
	h = history()
	if len(h) != keepVersions || h[0].Published != 0 || h[0].Title != "Волны" {
		t.Fatal("restoring a version did not preserve the history")
	}
	name := versionPath(path, h[0].Revision)
	if err := os.WriteFile(name, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	write(lectureEdit(h[0].Revision, "draft", lessonDeck), 503)
	expectStatus(t, lectureCall(s, "GET", "editor/d", "", testAdmin), 503)
	index := lectureCall(s, "GET", "editor", "", testAdmin)
	expectStatus(t, index, 200)
	var items []deckMeta
	if err := json.Unmarshal(index.Body.Bytes(), &items); err != nil || len(items) != 1 || !items[0].Damaged || items[0].Revision != h[1].Revision {
		t.Fatal("missing recovery option")
	}
	if recent := history(); len(recent) != keepVersions-1 || recent[0].Revision != h[1].Revision {
		t.Fatal("unreadable file hid valid history")
	}
	expectStatus(t, lectureCall(s, "GET", "public/d", "", ""), 503)
	expectStatus(t, lectureCall(s, "GET", fmt.Sprintf("editor/d/%d", h[1].Revision), "", testAdmin), 200)
}

func TestSlideValidationAndIncompleteDrafts(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	put := func(body string, status int) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/new", body, testAdmin), status)
	}
	for _, invalid := range []string{`{}`, "{", `null`, `[]`, `{"unexpected":1}`, lectureEdit(0, "wrong", lessonDeck), lectureEdit(-1, "draft", lessonDeck), lectureEdit(0, "draft", lessonDeck) + "{}"} {
		put(invalid, 400)
	}
	put(lectureEdit(0, "draft", strings.Replace(lessonDeck, "Волны", strings.Repeat("x", slideLimit), 1)), 413)
	const experiment = `{"title":"Период","slides":[{"id":"e","title":"Опыт","kind":"experiment","experiment":"oscillator","parameters":{"mass":1,"stiffness":4,"amplitude":1,"damping":0}}]}`
	for _, bad := range []string{
		strings.Replace(lessonDeck, `"mass"`, `"one"`, 1),
		strings.Replace(lessonDeck, `"one"`, `"../one"`, 1),
		strings.Replace(lessonDeck, "cover", "unknown", 1),
		strings.Replace(lessonDeck, `"correct":0`, `"correct":-1`, 1),
		strings.Replace(lessonDeck, `"correct":0`, `"correct":2`, 1),
		strings.Replace(lessonDeck, `"title":"Груз"`, `"title":"Груз","score":1`, 1),
		strings.Replace(experiment, `"oscillator"`, `"missing"`, 1),
		strings.Replace(experiment, `"mass":1`, `"mass":0.001`, 1),
		strings.Replace(experiment, `"mass":1`, `"mass":1.05`, 1),
		strings.Replace(experiment, `"damping":0`, `"damping":null`, 1),
		strings.Replace(experiment, `"mass":1,`, "", 1),
		strings.Replace(experiment, `"mass":1`, `"unlisted":1`, 1),
	} {
		put(lectureEdit(0, "draft", bad), 400)
	}
	put(lectureEdit(0, "publish", experiment), 200)
	for i, data := range []string{
		strings.Replace(lessonDeck, `"correct":0,`, "", 1),
		strings.Replace(lessonDeck, "Период вдвое меньше", " ПЕРИОД  вдвое больше ", 1),
		strings.Replace(lessonDeck, "Волны", "", 1),
		strings.Replace(lessonDeck, "Груз", "", 1),
	} {
		put(lectureEdit(i+1, "publish", data), 400)
		put(lectureEdit(i+1, "draft", data), 200)
	}
	expectStatus(t, lectureCall(s, "POST", "editor/new/rooms", `{"revision":5,"slideId":"mass","requestId":"temporary-request-1234567"}`, testAdmin), 400)
}

func TestSimultaneousSlideChanges(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	const n = 20
	results := make(chan int, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			edit := lectureEdit(0, "draft", strings.Replace(lessonDeck, "Волны", fmt.Sprint(i), 1))
			results <- lectureCall(s, "PUT", "editor/concurrent", edit, testAdmin).Code
		}()
	}
	wg.Wait()
	close(results)
	counts := map[int]int{}
	for code := range results {
		counts[code]++
	}
	if counts[200] != 1 || counts[409] != n-1 {
		t.Errorf("simultaneous editors lost updates: %v", counts)
	}
}

func TestLectureRoomTicketsAndServerGrading(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	expectStatus(t, lectureCall(s, "PUT", "editor/d", lectureEdit(0, "publish", lessonDeck), testAdmin), 200)
	check := func(body string, status int) map[string]any {
		t.Helper()
		return decode(t, lectureCall(s, "POST", "public/d/check", body, ""), status)
	}
	const correct = `{"revision":1,"slideId":"mass","choice":0}`
	check(correct, 404)
	check(strings.Replace(correct, `"choice":0`, `"choice":0,"isCorrect":true`, 1), 400)
	start := func(body string, status int) map[string]any {
		t.Helper()
		return decode(t, lectureCall(s, "POST", "editor/d/rooms", body, testAdmin), status)
	}
	const open = `{"revision":1,"slideId":"mass","requestId":"lecture-test-request-001","tickets":2}`
	start(strings.Replace(open, `"tickets":2`, `"tickets":251`, 1), 400)
	start(strings.Replace(open, `"revision":1`, `"revision":2`, 1), 409)
	ct := start(open, 200)
	if start(open, 200)["teacherToken"] != ct["teacherToken"] {
		t.Fatal("request retry created another room")
	}
	start(strings.Replace(open, `"tickets":2`, `"tickets":1`, 1), 409)
	room := ct["room"].(map[string]any)
	tickets := room["tickets"].([]any)
	if len(tickets) != 2 || len(room["questions"].([]any)) != 2 {
		t.Fatal("wrong number of participant codes or questions")
	}
	teacher := ct["teacherToken"].(string)
	url := "/rooms/" + ct["code"].(string)
	c := s.classroom
	check(correct, 404)
	read := func(token string) map[string]any { return decode(t, call(c, http.MethodGet, url, "", token, ""), 200) }
	post := func(op, body, token string, status int) map[string]any {
		t.Helper()
		return decode(t, call(c, http.MethodPost, url+"/"+op, body, token, ""), status)
	}
	private := func(view map[string]any) {
		t.Helper()
		if view["ticketRequired"] != true {
			t.Error("missing access mode")
		}
		for _, key := range []string{"correct", "explanation", "isCorrect", "questions", "tickets", "counts", "teacherToken", "participantToken"} {
			if _, ok := view[key]; ok {
				t.Errorf("unexpected field %s", key)
			}
			if _, ok := view["question"].(map[string]any)[key]; ok {
				t.Errorf("unexpected question field %s", key)
			}
		}
	}
	private(read(""))
	join := func(i int, code string) string {
		return fmt.Sprintf(`{"clientId":"room-test-client-12345-%d","ticket":"%s"}`, i, code)
	}
	post("join", join(1, ""), "", 403)
	post("join", join(1, "unused"), "", 403)
	a := post("join", join(1, strings.ToLower(tickets[0].(string))), "", 201)["participantToken"].(string)
	if post("join", join(1, tickets[0].(string)), "", 201)["participantToken"] != a {
		t.Error("lost retry token")
	}
	post("join", join(2, tickets[0].(string)), "", 403)
	const attempts = 20
	results := make(chan int, attempts)
	for i := range attempts {
		go func() { results <- call(c, "POST", url+"/join", join(10+i, tickets[1].(string)), "", "").Code }()
	}
	accepted := 0
	for range attempts {
		switch code := <-results; code {
		case 201:
			accepted++
		case 403:
		default:
			t.Errorf("unexpected join status %d", code)
		}
	}
	if accepted != 1 || read(teacher)["participants"] != float64(2) {
		t.Error("a code was consumed more than once")
	}
	const next = `{"round":1,"action":"next","questionId":"spring"}`
	const reveal = `{"round":1,"action":"reveal"}`
	post("action", next, teacher, 409)
	post("action", reveal, a, 403)
	for _, field := range []string{"correct", "score", "isCorrect", "participantToken", "role", "points"} {
		post("answer", fmt.Sprintf(`{"round":1,"choice":1,"%s":1}`, field), a, 400)
	}
	if read(teacher)["answered"] != float64(0) {
		t.Fatal("invalid answer affected the result")
	}
	private(post("answer", `{"round":1,"choice":1}`, a, 200))
	post("answer", `{"round":1,"choice":1}`, a, 200)
	post("answer", `{"round":1,"choice":0}`, a, 200)
	if read(teacher)["answered"] != float64(1) {
		t.Error("counted multiple answers from one participant")
	}
	// Republishing during voting must never change this room's question or key.
	expectStatus(t, lectureCall(s, "PUT", "editor/d", lectureEdit(1, "publish", strings.Replace(lessonDeck, `"correct":0`, `"correct":1`, 1)), testAdmin), 200)
	post("action", reveal, teacher, 200)
	if got := read(a); got["correct"] != float64(0) || got["isCorrect"] != true {
		t.Errorf("lost original key: %v", got)
	}
	post("answer", `{"round":1,"choice":1}`, a, 409)
	post("action", next, teacher, 200)
	post("answer", `{"round":1,"choice":1}`, a, 409)
	private(read(a))
	post("answer", `{"round":2,"choice":0}`, a, 200)
	post("action", `{"round":2,"action":"reveal"}`, teacher, 200)
	if got := read(a); got["isCorrect"] != false || got["correct"] != float64(1) {
		t.Error("second round not graded by server")
	}
	check(`{"revision":2,"slideId":"mass","choice":0}`, 404)
	now := time.Now().Add(3 * time.Hour)
	c.now = func() time.Time { return now }
	decode(t, call(c, "GET", url, "", teacher, ""), 404)
	post("join", join(1, tickets[0].(string)), "", 404)
}

func TestStandaloneServesOnlyPublicCourseFiles(t *testing.T) {
	dir := t.TempDir()
	web := filepath.Join(dir, "dist")
	if err := os.MkdirAll(filepath.Join(web, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"dist/index.html", "dist/assets/course.js", "dist/assets/course.js.map", "dist/classroom-catalog.json", "outside.json"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte("file"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Symlink(filepath.Join(dir, "outside.json"), filepath.Join(web, "assets", "link.js")); err != nil {
		t.Fatal(err)
	}
	root, err := os.OpenRoot(web)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	if checkPrivatePath(web, filepath.Join(web, "classroom-catalog.json")) == nil {
		t.Fatal("public catalog")
	}
	handler := publicFiles(root)
	for _, path := range []string{"/", "/assets/course.js", "/assets/", "/assets/link.js", "/classroom-catalog.json", "/assets/course.js.map", "/teacher/lessons.json"} {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if (path == "/" || path == "/assets/course.js") != (w.Code == 200) {
			t.Fatalf("static response %s: %d", path, w.Code)
		}
	}
}
