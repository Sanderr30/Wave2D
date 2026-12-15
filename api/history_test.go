package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestDestroyHistoricalSnapshots(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	for n, mode := range []string{"draft", "publish", "draft", "draft"} {
		expectStatus(t, lectureCall(s, "PUT", "editor/one", lectureEdit(n, mode, strings.Replace(lessonDeck, "Волны", fmt.Sprintf("Волны %d", n), 1)), testAdmin), 200)
		course := fmt.Sprintf(`{"base":%d,"mutation":"%s","title":"Свет %d","mode":"%s","items":[{"kind":"lecture","id":"5"}]}`, n, randomHex(16), n, mode)
		expectStatus(t, lectureCall(s, "PUT", "editor-courses/one", course, testAdmin), 200)
	}
	for _, part := range []string{"editor", "editor-courses"} {
		path := part + "/one/"
		remove := func(n string, key string, base int, status int) {
			t.Helper()
			expectStatus(t, lectureCall(s, "DELETE", path+n, fmt.Sprintf(`{"base":%d}`, base), key), status)
		}
		remove("3", "", 4, 403)
		remove("3", testAdmin, 3, 409)
		remove("3", testAdmin, 0, 409)
		for _, n := range []string{"4", "2"} {
			remove(n, testAdmin, 4, 409)
		}
		for _, n := range []string{"0", "-1", "1.5", "history", "99", "01"} {
			remove(n, testAdmin, 4, 404)
		}
		remove("3", testAdmin, 4, 200)
		remove("3", testAdmin, 4, 404)
		s = lectureStore(t, dir)
		var items []map[string]any
		got := lectureCall(s, "GET", path+"history", "", testAdmin)
		expectStatus(t, got, 200)
		if json.Unmarshal(got.Body.Bytes(), &items) != nil || len(items) != 3 || items[0]["revision"] != float64(4) || items[1]["revision"] != float64(2) || items[2]["revision"] != float64(1) {
			t.Fatal("wrong surviving revisions")
		}
		if part == "editor" && len(safeCourseHistory(t, s)) != 4 {
			t.Fatal("a different course with the same id changed")
		}
	}
	for _, part := range []string{"public", "courses"} {
		pub := decode(t, lectureCall(s, "GET", part+"/one", "", ""), 200)
		if pub["revision"] != float64(2) {
			t.Error("publication changed")
		}
	}
	expectStatus(t, lectureCall(s, "GET", "editor/one/3", "", testAdmin), 404)
	fresh := decode(t, lectureCall(s, "PUT", "editor/one", lectureEdit(4, "draft", lessonDeck), testAdmin), 200)
	if fresh["revision"] != float64(5) {
		t.Fatal("reused a deleted revision")
	}
}
func safeCourseHistory(t *testing.T, s *slideStore) []courseVersion {
	t.Helper()
	list, err := s.courseHistory("one")
	if err != nil {
		t.Fatal(err)
	}
	return list
}
func TestExperimentEmbeddedInQuestion(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	data := `{"title":"Колебания","kind":"test","feedback":"end","slides":[{"id":"mass","kind":"question","title":"Какой период?","experiment":"oscillator","parameters":{"mass":4,"stiffness":4,"amplitude":1,"damping":0},"layout":{"model":{"x":20,"y":110,"w":600,"h":400}},"options":["Пи","Два пи"],"correct":1}]}`
	for _, bad := range []string{strings.Replace(data, `"h":400`, `"h":564`, 1), strings.Replace(data, `"h":400`, `"h":-10`, 1), strings.Replace(data, "oscillator", "missing", 1), strings.Replace(data, `"mass":4`, `"mass":99`, 1), strings.Replace(data, `"kind":"test"`, `"kind":"other"`, 1), `{"title":"Тест","kind":"test","slides":[{"id":"x","title":"Тема","kind":"cover"}]}`} {
		expectStatus(t, lectureCall(s, "PUT", "editor/m", lectureEdit(0, "publish", bad), testAdmin), 400)
	}
	expectStatus(t, lectureCall(s, "PUT", "editor/m", lectureEdit(0, "publish", strings.Replace(data, `"kind":"test"`, `"kind":"lecture"`, 1)), testAdmin), 200)
	r := decode(t, lectureCall(s, "POST", "editor/m/rooms", `{"revision":1,"slideId":"mass","requestId":"temporary-request-1234567"}`, testAdmin), 200)
	out := call(s.classroom, "GET", "/rooms/"+r["code"].(string), "", "", "")
	q := decode(t, out, 200)["question"].(map[string]any)
	if q["experiment"] != "oscillator" || q["parameters"].(map[string]any)["mass"] != float64(4) || q["correct"] != nil {
		t.Fatal("unexpected student model")
	}
}
