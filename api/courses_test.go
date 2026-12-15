package main

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"
)

func TestCoursePublicationAndRevocation(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	items := `[{"kind":"lecture","id":"5"},{"kind":"deck","id":"spring"},{"kind":"practice","id":"rl"}]`
	edit := func(n int, mode, name, links string) string {
		return fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"%s","title":"%s","items":%s}`, n, randomHex(16), mode, name, links)
	}
	const path = "editor-courses/fall"
	put := func(body string, status int) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", path, body, testAdmin), status)
	}
	draft := edit(0, "draft", "Черновик", items)
	expectStatus(t, lectureCall(s, "PUT", path, draft, ""), 403)
	expectStatus(t, lectureCall(s, "PUT", "courses/fall", draft, ""), 405)
	expectStatus(t, lectureCall(s, "GET", path, "", ""), 403)
	put(draft, 400)
	for _, incorrect := range []string{`[]`, `[{"kind":"lecture","id":"0"}]`, `[{"kind":"site","id":"1"}]`, `[{"kind":"practice","id":"rl"},{"kind":"practice","id":"rl"}]`, `[{"kind":"deck","id":".."}]`} {
		put(edit(0, "publish", "Курс", incorrect), 400)
	}
	deckEdit := func(base int, mode string) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/spring", lectureEdit(base, mode, lessonDeck), testAdmin), 200)
	}
	deckEdit(0, "draft")
	put(draft, 200)
	put(draft, 200)
	put(edit(0, "draft", "Ещё один", items), 409)
	expectStatus(t, lectureCall(s, "GET", "courses/fall", "", ""), 404)
	put(edit(1, "publish", "Волны", items), 400)
	deckEdit(1, "publish")
	put(edit(1, "publish", "Волны", items), 200)
	put(edit(2, "draft", "Будущий семестр", items), 200)
	s = lectureStore(t, dir)
	expectStatus(t, lectureCall(s, "GET", path+"/history", "", ""), 403)
	expectStatus(t, lectureCall(s, "GET", "courses/fall/history", "", ""), 404)
	h := lectureCall(s, "GET", path+"/history", "", testAdmin)
	expectStatus(t, h, 200)
	var history []courseVersion
	if err := json.Unmarshal(h.Body.Bytes(), &history); err != nil || len(history) != 3 || history[2].Title != "Черновик" || history[1].Title != "Волны" || history[0].Revision != 3 || history[2].Mutation != "" {
		t.Fatalf("Unexpected course history %s", h.Body)
	}
	check := func(length int) {
		t.Helper()
		pub := lectureCall(s, "GET", "courses/fall", "", "")
		expectStatus(t, pub, 200)
		var v courseVersion
		if e := json.Unmarshal(pub.Body.Bytes(), &v); e != nil || v.Revision != 2 || v.Title != "Волны" || len(v.Items) != length || v.Mutation != "" || v.Digest != "" || v.Items[0].ID != "5" || v.Items[length-1].ID != "rl" {
			t.Fatalf("bad publication %s", pub.Body)
		}
		if list := lectureCall(s, "GET", "courses", "", "").Body.String(); strings.Contains(list, "Будущий") || !strings.Contains(list, "Волны") {
			t.Fatalf("bad list %s", list)
		}
	}
	check(3)
	deckEdit(2, "unpublish")
	check(2)
	put(edit(3, "unpublish", "Будущий семестр", items), 200)
	expectStatus(t, lectureCall(s, "GET", "courses/fall", "", ""), 404)
	expectStatus(t, lectureCall(s, "GET", path, "", testAdmin), 200)
	if err := os.WriteFile(versionPath(s.courseDir("fall"), 4), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	list := lectureCall(s, "GET", "editor-courses", "", testAdmin)
	expectStatus(t, list, 200)
	var recovered []courseVersion
	if err := json.Unmarshal(list.Body.Bytes(), &recovered); err != nil || len(recovered) != 1 || !recovered[0].Damaged || recovered[0].Revision != 3 {
		t.Fatal("expected recoverable previous program")
	}
	if pub := lectureCall(s, "GET", "courses", "", "").Body.String(); strings.Contains(pub, "Волны") {
		t.Fatal("corrupted program was republished")
	}
}
func TestLectureTestsBelongToTheirCourse(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	testDeck := strings.Replace(lessonDeck, `"slides":`, `"kind":"test","slides":`, 1)
	saveDeck := func(id string, base int, mode, deck string) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/"+id, lectureEdit(base, mode, deck), testAdmin), 200)
	}
	saveDeck("talk", 0, "publish", lessonDeck)
	saveDeck("quiz", 0, "draft", testDeck)
	const linked = `[{"kind":"lecture","id":"5","tests":["deck/quiz","practice/rl"]},{"kind":"practice","id":"rl"},{"kind":"deck","id":"quiz"},{"kind":"deck","id":"talk","tests":["deck/quiz"]}]`
	const plain = `[{"kind":"deck","id":"talk"},{"kind":"deck","id":"quiz"}]`
	put := func(id string, base int, mode, items string, status int) {
		t.Helper()
		data := fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"%s","title":"Тесты","items":%s}`, base, randomHex(16), mode, items)
		expectStatus(t, lectureCall(s, "PUT", "editor-courses/"+id, data, testAdmin), status)
	}
	put("a", 0, "draft", linked, 200)
	put("a", 1, "publish", linked, 400)
	saveDeck("quiz", 1, "publish", testDeck)
	for _, invalid := range []string{
		`[{"kind":"lecture","id":"1","tests":["practice/rl"]}]`, // exists outside this program
		strings.Replace(linked, "deck/quiz", "deck/talk", 1),
		strings.Replace(linked, "deck/quiz", "lecture/5", 1),
		strings.Replace(linked, "deck/quiz", "practice/rl", 1),
		strings.Replace(linked, "deck/quiz", "quiz", 1),
		strings.Replace(linked, `"id":"rl"`, `"id":"rl","tests":["deck/quiz"]`, 1),
		strings.Replace(linked, `"id":"quiz"`, `"id":"quiz","tests":["practice/rl"]`, 1),
		strings.Replace(linked, `"deck/quiz"`, `{"id":"quiz","answer":1}`, 1),
	} {
		put("a", 1, "publish", invalid, 400)
	}
	put("a", 1, "publish", linked, 200)
	put("a", 2, "draft", plain, 200)
	put("b", 0, "publish", plain, 200)
	s = lectureStore(t, dir)
	read := func(id string) []courseItem {
		t.Helper()
		res := lectureCall(s, "GET", "courses/"+id, "", "")
		expectStatus(t, res, 200)
		var v courseVersion
		if err := json.Unmarshal(res.Body.Bytes(), &v); err != nil || strings.Contains(res.Body.String(), "correct") {
			t.Fatalf("unexpected public course %s", res.Body)
		}
		return v.Items
	}
	if items := read("a"); len(items) != 4 || !slices.Equal(items[0].Tests, []string{"deck/quiz", "practice/rl"}) || !slices.Equal(items[3].Tests, []string{"deck/quiz"}) {
		t.Fatalf("lecture assignments lost: %+v", items)
	}
	if items := read("b"); len(items) != 2 || len(items[0].Tests) != 0 {
		t.Fatalf("links crossed course boundary: %+v", items)
	}
	saveDeck("quiz", 2, "draft", lessonDeck)
	if items := read("a"); len(items[0].Tests) != 2 {
		t.Fatal("a private revision changed public assignments")
	}
	saveDeck("quiz", 3, "publish", lessonDeck)
	if items := read("a"); len(items) != 4 || !slices.Equal(items[0].Tests, []string{"practice/rl"}) || len(items[3].Tests) != 0 {
		t.Fatalf("retagged test still linked: %+v", items)
	}
	saveDeck("quiz", 4, "unpublish", lessonDeck)
	if items := read("a"); len(items) != 3 || !slices.Equal(items[0].Tests, []string{"practice/rl"}) || len(items[2].Tests) != 0 {
		t.Fatalf("revoked test still linked: %+v", items)
	}
	history, err := s.courseHistory("a")
	if err != nil || len(history) != 3 || len(history[0].Items[0].Tests) != 0 || !slices.Equal(history[1].Items[0].Tests, []string{"deck/quiz", "practice/rl"}) {
		t.Fatalf("links lost in history: %+v, %v", history, err)
	}
}

func TestFinalPracticeAttempt(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	body := strings.Replace(lessonDeck, `"slides":`, `"kind":"test","feedback":"end","slides":`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/test", lectureEdit(0, "publish", body), testAdmin), 200)
	session := decode(t, lectureCall(s, "POST", "public/test/start", "{}", ""), 200)
	token := session["token"].(string)
	prefix := `{"token":"` + token + `",`
	for _, slideID := range []string{"mass", "spring"} {
		expectStatus(t, lectureCall(s, "POST", "public/test/page", prefix+`"revision":1,"slideId":"`+slideID+`"}`, ""), 200)
	}
	check := func(in string, status int) string {
		t.Helper()
		w := lectureCall(s, "POST", "public/test/attempt", prefix+in[1:], "")
		expectStatus(t, w, status)
		return w.Body.String()
	}
	const attempt = `{"revision":1,"answers":[{"slideId":"spring","choice":1},{"slideId":"mass","choice":1}]}`
	for _, in := range []string{
		`{"revision":1,"answers":[{"slideId":"mass","choice":0}]}`,
		strings.Replace(attempt, "spring", "mass", 1), strings.Replace(attempt, "spring", "unknown", 1),
		strings.Replace(attempt, `"choice":1`, `"choice":3`, 1), strings.Replace(attempt, `"choice":1`, `"choice":null`, 1),
		strings.Replace(attempt, `"revision"`, `"score":2,"revision"`, 1),
	} {
		check(in, 400)
	}
	check(strings.Replace(attempt, `"revision":1`, `"revision":2`, 1), 409)
	expectStatus(t, lectureCall(s, "POST", "public/test/check", prefix+`"revision":1,"slideId":"mass","choice":0}`, ""), 409)
	var grades []practiceResult
	if err := json.Unmarshal([]byte(check(attempt, 200)), &grades); err != nil || len(grades) != 2 || !grades[0].IsCorrect || grades[1].IsCorrect || grades[0].Answer != 1 || grades[1].Answer != 0 {
		t.Fatalf("wrong grade %+v", grades)
	}
	start := fmt.Sprintf(`{"revision":1,"slideId":"mass","requestId":"%s","tickets":2}`, randomHex(16))
	expectStatus(t, lectureCall(s, "POST", "editor/test/rooms", start, testAdmin), 400)
	check(attempt, 200)
	// On a lost response the server, not browser storage, restores checked work.
	resume := decode(t, lectureCall(s, "POST", "public/test/start", `{"token":"`+token+`"}`, ""), 200)
	checked := resume["checked"].([]any)
	if len(checked) != 2 || checked[0].(map[string]any)["choice"] != float64(1) || checked[0].(map[string]any)["isCorrect"] != false {
		t.Fatal("wrong restored submission")
	}
	if blocked := check(strings.Replace(attempt, `"choice":1`, `"choice":0`, 1), 409); strings.Contains(blocked, "isCorrect") || strings.Contains(blocked, "\"answer\"") {
		t.Fatal("second submission overwrote the original attempt")
	}
}
func TestSlideBlocks(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	body := `{"title":"Опыт","slides":[{"id":"abc","kind":"text","visual":"5/section-0-0","title":"Блоки","extras":[{"id":"x","kind":"text","value":"Текст"}],"layout":{"extra-x":{"x":200,"y":500,"w":300}}}]}`
	for _, bad := range []string{strings.Replace(body, "extra-x", "extra-y", 1), strings.Replace(body, "200", "790", 1), strings.Replace(body, "300", "-1", 1), strings.Replace(body, "500", "9000", 1), strings.Replace(body, "section-0-0", "custom", 1)} {
		expectStatus(t, lectureCall(s, "PUT", "editor/blocks", lectureEdit(0, "publish", bad), testAdmin), 400)
	}
	expectStatus(t, lectureCall(s, "PUT", "editor/blocks", lectureEdit(0, "publish", body), testAdmin), 200)
	v := decode(t, lectureCall(s, "GET", "public/blocks", "", ""), 200)
	if !strings.Contains(fmt.Sprint(v), "extra-x") {
		t.Fatal("layout missing")
	}
}

func TestCourseSavesOnlyRecordChanges(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	const path = "editor-courses/test"
	save := func(base int, mode, title string, want int, unchanged bool) {
		t.Helper()
		mutation := randomHex(16)
		body := fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"%s","title":"%s","items":[{"kind":"lecture","id":"5"}]}`, base, mutation, mode, title)
		rec := lectureCall(s, "PUT", path, body, testAdmin)
		expectStatus(t, rec, 200)
		var v courseVersion
		if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil || v.Mutation != mutation || v.Revision != want || v.Unchanged != unchanged {
			t.Fatalf("unexpected save of %s %d: %+v %v", mode, base, v, err)
		}
	}
	save(0, "draft", "Свет", 1, false)
	save(1, "draft", " Свет ", 1, true)
	save(1, "publish", "Свет", 2, false)
	save(2, "publish", "Свет", 2, true)
	save(2, "draft", "Свет", 2, true)
	save(2, "draft", "Преломление", 3, false)
	save(3, "publish", "Преломление", 4, false)
	save(4, "unpublish", "Преломление", 5, false)
	save(5, "unpublish", "Преломление", 5, true)
	latest, err := s.courseVersion("test", 0)
	if err != nil || latest.Revision != 5 || latest.Published != 0 || latest.Unchanged {
		t.Fatalf("acknowledgement must never replace a saved snapshot: %+v %v", latest, err)
	}
}
