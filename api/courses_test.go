package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
)

func TestCoursePublicationAndRevocation(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir, testEditor)
	items := `[{"kind":"lecture","id":"5"},{"kind":"deck","id":"spring"},{"kind":"practice","id":"rl"}]`
	edit := func(n int, mode, name, links string) string {
		return fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"%s","title":"%s","items":%s}`, n, randomHex(16), mode, name, links)
	}
	const path = "editor-courses/fall"
	put := func(body string, status int) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", path, body, testEditor), status)
	}
	draft := edit(0, "draft", "Черновик", items)
	expectStatus(t, lectureCall(s, "PUT", path, draft, ""), 401)
	expectStatus(t, lectureCall(s, "PUT", "courses/fall", draft, ""), 405)
	expectStatus(t, lectureCall(s, "GET", path, "", ""), 401)
	put(draft, 400)
	for _, incorrect := range []string{`[]`, `[{"kind":"lecture","id":"0"}]`, `[{"kind":"site","id":"1"}]`, `[{"kind":"practice","id":"rl"},{"kind":"practice","id":"rl"}]`, `[{"kind":"deck","id":".."}]`} {
		put(edit(0, "publish", "Курс", incorrect), 400)
	}
	deckEdit := func(base int, mode string) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/spring", lectureEdit(base, mode, lessonDeck), testEditor), 200)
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
	s = lectureStore(t, dir, testEditor)
	expectStatus(t, lectureCall(s, "GET", path+"/history", "", ""), 401)
	expectStatus(t, lectureCall(s, "GET", "courses/fall/history", "", ""), 404)
	h := lectureCall(s, "GET", path+"/history", "", testEditor)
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
	expectStatus(t, lectureCall(s, "GET", path, "", testEditor), 200)
	if err := os.WriteFile(versionPath(s.courseDir("fall"), 4), []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	list := lectureCall(s, "GET", "editor-courses", "", testEditor)
	expectStatus(t, list, 200)
	var recovered []courseVersion
	if err := json.Unmarshal(list.Body.Bytes(), &recovered); err != nil || len(recovered) != 1 || !recovered[0].Damaged || recovered[0].Revision != 3 {
		t.Fatal("expected recoverable previous program")
	}
	if pub := lectureCall(s, "GET", "courses", "", "").Body.String(); strings.Contains(pub, "Волны") {
		t.Fatal("corrupted program was republished")
	}
}
func TestFinalPracticeAttempt(t *testing.T) {
	s := lectureStore(t, t.TempDir(), testEditor)
	body := strings.Replace(lessonDeck, `"slides":`, `"feedback":"end","slides":`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/test", lectureEdit(0, "publish", body), testEditor), 200)
	check := func(in string, status int) string {
		t.Helper()
		w := lectureCall(s, "POST", "public/test/attempt", in, "")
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
	expectStatus(t, lectureCall(s, "POST", "public/test/check", `{"revision":1,"slideId":"mass","choice":0}`, ""), 409)
	var grades []practiceResult
	if err := json.Unmarshal([]byte(check(attempt, 200)), &grades); err != nil || len(grades) != 2 || !grades[0].IsCorrect || grades[1].IsCorrect || grades[0].Answer != 1 || grades[1].Answer != 0 {
		t.Fatalf("wrong grade %+v", grades)
	}
	start := fmt.Sprintf(`{"revision":1,"slideId":"mass","requestId":"%s","tickets":2}`, randomHex(16))
	expectStatus(t, lectureCall(s, "POST", "editor/test/rooms", start, testEditor), 200)
	if blocked := check(attempt, 409); strings.Contains(blocked, "isCorrect") || strings.Contains(blocked, "\"answer\"") {
		t.Fatal("answer revealed during live poll")
	}
}
func TestSlideBlocks(t *testing.T) {
	s := lectureStore(t, t.TempDir(), testEditor)
	body := `{"title":"Опыт","slides":[{"id":"abc","kind":"text","visual":"5/section-0-0","title":"Блоки","extras":[{"id":"x","kind":"text","value":"Текст"}],"layout":{"extra-x":{"x":200,"y":500,"w":300}}}]}`
	for _, bad := range []string{strings.Replace(body, "extra-x", "extra-y", 1), strings.Replace(body, "200", "790", 1), strings.Replace(body, "300", "-1", 1), strings.Replace(body, "500", "9000", 1), strings.Replace(body, "section-0-0", "custom", 1)} {
		expectStatus(t, lectureCall(s, "PUT", "editor/blocks", lectureEdit(0, "publish", bad), testEditor), 400)
	}
	expectStatus(t, lectureCall(s, "PUT", "editor/blocks", lectureEdit(0, "publish", body), testEditor), 200)
	v := decode(t, lectureCall(s, "GET", "public/blocks", "", ""), 200)
	if !strings.Contains(fmt.Sprint(v), "extra-x") {
		t.Fatal("layout missing")
	}
}
