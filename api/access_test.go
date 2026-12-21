package main

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestVerifiedCourseAccess(t *testing.T) {
	const secret = "synthetic-integration-test-service-key"
	const admin = "123456"
	cfg := settings{}
	for _, v := range []map[string]string{
		{"WAVE2D_ADMIN_ISU": "123456"},
		{"WAVE2D_IDENTITY_KEY": secret, "WAVE2D_ADMIN_ISU": "123456, admin"},
		{"WAVE2D_IDENTITY_KEY": secret, "WAVE2D_MOCK_ITMO": "1"},
		{"WAVE2D_IDENTITY_KEY": "short"},
		{"WAVE2D_MOCK_ITMO": "true"},
		{"WAVE2D_PUBLIC_URL": "ftp://example.test/"},
	} {
		if cfg.configureAccess(func(k string) string { return v[k] }) == nil {
			t.Error("accepted invalid identity configuration")
		}
	}
	s := lectureStore(t, t.TempDir())
	env := map[string]string{"WAVE2D_ADMIN_ISU": "234567, " + admin, "WAVE2D_IDENTITY_KEY": secret}
	if err := s.classroom.configureAccess(func(k string) string { return env[k] }); err != nil {
		t.Fatal(err)
	}
	for _, sample := range []struct{ isu, role, key, want string }{
		{admin, "student", secret, "admin"}, {"234567", "student", secret, "admin"},
		{"000000", "student", secret, "student"}, {"456789", "teacher", secret, "teacher"},
		{"456789", "admin", secret, "teacher"}, {admin, "student", "", "guest"},
		{admin, "admin", "wrong", "guest"}, {"", "teacher", secret, "guest"},
		{admin, "bad", secret, "guest"},
	} {
		for _, path := range []string{"status", "editor", "editor-courses", "present/audience/polarizers/measure-filter", "practice/polarizers/template"} {
			r := httptest.NewRequest("GET", "https://course.test/api/slides/"+path, nil)
			r.Header.Set("X-Wave2D-Identity-Key", sample.key)
			r.Header.Set("X-Wave2D-Role", sample.role)
			r.Header.Set("X-Wave2D-ISU", sample.isu)
			r.Header.Set("X-Wave2D-Demo", "admin")
			r.Header.Set("Authorization", "Bearer "+secret)
			w := httptest.NewRecorder()
			s.ServeHTTP(w, r)
			if path == "status" {
				if v := decode(t, w, 200); v["role"] != sample.want || v["mock"] != false || (sample.want == "guest" && v["isu"] != "") {
					t.Errorf("status: %v", v)
				}
			} else if sample.want == "admin" || sample.want == "teacher" && strings.HasPrefix(path, "present/") {
				expectStatus(t, w, 200)
			} else {
				expectStatus(t, w, 403)
			}
		}
	}
}

func TestLocalDemoRequiresServerOptInAndLoopback(t *testing.T) {
	cfg, err := parseSettings("", "172.16.0.0/12")
	if err != nil {
		t.Fatal(err)
	}
	c := newClassroom(catalog{}, cfg)
	for _, tc := range []struct {
		on                 bool
		host, peer, marker string
		allow              bool
	}{
		{false, "localhost", "127.0.0.1:2345", "1", false},
		{true, "localhost", "192.0.2.1:2345", "1", false},
		{true, "localhost.invalid", "127.0.0.1:2345", "", false},
		{true, "127.0.0.1:8080", "172.18.0.1:8000", "", false},
		{true, "127.0.0.1:8080", "172.18.0.1:8000", "1", true},
		{true, "[::1]:4000", "[::1]:5000", "", true},
		{true, "localhost", "127.0.0.1:1234", "", true},
		{true, "192.168.1.1", "127.0.0.1:1234", "", false},
	} {
		c.mockITMO = tc.on
		r := httptest.NewRequest("GET", "http://"+tc.host+"/", nil)
		r.RemoteAddr = tc.peer
		r.Header.Set("X-Wave2D-Local", tc.marker)
		r.Header.Set("X-Wave2D-Demo", "admin")
		if c.identityFor(r).admin != tc.allow {
			t.Errorf("unexpected demo access: %+v", tc)
		}
	}
}

func TestPublishedLecturesHaveNoPublicQuestionEndpoints(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	d := strings.Replace(lessonDeck, `"slides":[`, `"slides":[{"id":"built","kind":"text","title":"QR hidden","visual":"12/audience/measure-filter"},`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/lec", lectureEdit(0, "publish", d), testAdmin), 200)
	expectStatus(t, lectureCall(s, "PUT", "editor/lec", lectureEdit(1, "draft", strings.Replace(d, "Масса", "DRAFT", 1)), testAdmin), 200)
	for _, role := range []string{"", "student", "teacher", "admin"} {
		public := lectureCall(s, "GET", "public/lec", "", role)
		v := decode(t, public, 200)
		if v["count"] != float64(1) || v["questions"] != float64(0) {
			t.Fatal(v)
		}
		for _, bad := range []string{"Масса", "Жёсткость", "measure-filter", "QR hidden", "correct", "DRAFT", "Период", "Корень"} {
			if strings.Contains(public.Body.String(), bad) {
				t.Error("question data in public lecture: " + bad)
			}
		}
		for _, action := range []string{"start", "page", "attempt", "check"} {
			expectStatus(t, lectureCall(s, "POST", "public/lec/"+action, `{}`, role), 404)
		}
	}
	for _, role := range []string{"", "student"} {
		expectStatus(t, lectureCall(s, "GET", "present/lec", "", role), 403)
		expectStatus(t, lectureCall(s, "POST", "present/lec/rooms", "{}", role), 403)
		expectStatus(t, lectureCall(s, "POST", "rooms", localQuestions, role), 403)
	}
	present := lectureCall(s, "GET", "present/lec", "", "teacher")
	expectStatus(t, present, 200)
	if !strings.Contains(present.Body.String(), "Масса") || strings.Contains(present.Body.String(), "correct") || strings.Contains(present.Body.String(), "DRAFT") {
		t.Fatal("wrong presenter data")
	}
	launch := `{"revision":1,"slideId":"mass","requestId":"publish-test-room-request-1","tickets":2}`
	made := decode(t, lectureCall(s, "POST", "present/lec/rooms", launch, "teacher"), 200)
	path := "/rooms/" + made["code"].(string)
	obs := call(s.classroom, "GET", path, "", "", "")
	if strings.Contains(obs.Body.String(), "Масса") {
		t.Fatal("ticketed question visible before join")
	}
	expectStatus(t, lectureCall(s, "POST", "present/lec/rooms", strings.Replace(launch, "revision\":1", "revision\":2", 1), "teacher"), 409)
	expectStatus(t, lectureCall(s, "PUT", "editor/lec", lectureEdit(2, "unpublish", d), testAdmin), 200)
	for _, path := range []string{"public/lec", "present/lec"} {
		expectStatus(t, lectureCall(s, "GET", path, "", "teacher"), 404)
	}
}

func TestAttemptBoundToQuestionAndSession(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	now := time.Unix(123123, 0)
	s.classroom.now = func() time.Time { return now }
	const path = "practice/induction/"
	open := lectureCall(s, "POST", path+"start", "{}", "")
	v := decode(t, open, 200)
	rev := int(v["revision"].(float64))
	token := v["token"].(string)
	q := s.practice["induction"].Deck.Slides[0]
	if strings.Contains(open.Body.String(), q.Title) || strings.Contains(open.Body.String(), q.Options[0]) || strings.Contains(open.Body.String(), "correct") {
		t.Fatal("outline leaked exercise")
	}
	args := fmt.Sprintf(`{"token":"%s","revision":%d,"slideId":"%s"}`, token, rev, q.ID)
	for _, role := range []string{"", "teacher", "student"} {
		expectStatus(t, lectureCall(s, "GET", path+"template", "", role), 403)
	}
	expectStatus(t, lectureCall(s, "POST", "practice/rl/page", strings.Replace(args, fmt.Sprintf(":%d", rev), fmt.Sprintf(":%d", s.practice["rl"].Revision), 1), ""), 410)
	expectStatus(t, lectureCall(s, "POST", path+"page", strings.Replace(args, token, "invalid", 1), ""), 410)
	page := lectureCall(s, "POST", path+"page", args, "")
	got := decode(t, page, 200)
	if got["title"] != q.Title || got["correct"] != nil || got["explanation"] != nil {
		t.Fatal("wrong question payload")
	}
	resume := lectureCall(s, "POST", path+"start", fmt.Sprintf(`{"token":"%s"}`, token), "")
	if !strings.Contains(resume.Body.String(), q.Title) || strings.Contains(resume.Body.String(), s.practice["induction"].Deck.Slides[1].Title) {
		t.Error("wrong resumed questions")
	}
	now = now.Add(4 * time.Hour)
	expectStatus(t, lectureCall(s, "POST", path+"page", args, ""), 410)
}

func TestRollingAutosavePreservesHistory(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	for i := range 45 {
		mode := "auto"
		if i == 0 {
			mode = "publish"
		} else if i == 20 {
			mode = "draft"
		}
		body := lectureEdit(i, mode, strings.Replace(lessonDeck, "Волны", fmt.Sprintf("Волны %d", i), 1))
		for range 2 {
			expectStatus(t, lectureCall(s, "PUT", "editor/d", body, testAdmin), 200)
		}
	}
	s = lectureStore(t, dir)
	revs, err := revisions(dir + "/d")
	if err != nil || fmt.Sprint(revs) != "[1 21 45]" {
		t.Fatalf("expected publication, manual save, latest recovery point: %v %v", revs, err)
	}
	expectStatus(t, lectureCall(s, "PUT", "editor/d", lectureEdit(44, "auto", lessonDeck), testAdmin), 409)
	expectStatus(t, lectureCall(s, "GET", "public/d", "", ""), 200)
}

func TestIdenticalSavesDoNotCreateVersions(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	for _, tc := range []struct {
		base int
		mode string
		next int
	}{
		{0, "auto", 1}, {1, "auto", 1}, {1, "draft", 2}, {2, "draft", 2}, {2, "publish", 3}, {3, "publish", 3}, {3, "auto", 3}, {3, "unpublish", 4}, {4, "unpublish", 4},
	} {
		body := lectureEdit(tc.base, tc.mode, lessonDeck)
		for range 2 {
			v := decode(t, lectureCall(s, "PUT", "editor/lecture", body, testAdmin), 200)
			if int(v["revision"].(float64)) != tc.next {
				t.Fatal(tc, v)
			}
		}
	}
}

func TestHiddenMaterialAccessAndCourseLinks(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	d := strings.Replace(lessonDeck, `"slides":`, `"kind":"test","slides":`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/quiz", lectureEdit(0, "publish", d), testAdmin), 200)
	set := func(id string, base int, hidden bool) {
		body := fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"publish","title":"Физика","items":[{"kind":"lecture","id":"5","tests":["deck/quiz"]},{"kind":"deck","id":"quiz","hidden":%t},{"kind":"practice","id":"induction","hidden":%t}]}`, base, randomHex(16), hidden, hidden)
		expectStatus(t, lectureCall(s, "PUT", "editor-courses/"+id, body, testAdmin), 200)
	}
	set("wave2d-general", 0, true)
	first := decode(t, lectureCall(s, "GET", "courses/wave2d-general", "", ""), 200)
	if list := first["items"].([]any); len(list) != 1 || list[0].(map[string]any)["tests"] != nil {
		t.Fatal("hidden test links", list)
	}
	for _, step := range []struct {
		id     string
		base   int
		hidden bool
		status int
	}{{"spring", 0, true, 404}, {"spring", 1, false, 200}, {"spring", 2, true, 404}} {
		set(step.id, step.base, step.hidden)
		expectStatus(t, lectureCall(s, "GET", "public/quiz", "", ""), step.status)
		expectStatus(t, lectureCall(s, "POST", "public/quiz/start", "{}", ""), step.status)
		expectStatus(t, lectureCall(s, "POST", "practice/induction/start", "{}", ""), step.status)
		if got := strings.Contains(lectureCall(s, "GET", "public", "", "").Body.String(), "quiz"); got != (step.status == 200) {
			t.Error("wrong list visibility")
		}
		expectStatus(t, lectureCall(s, "GET", "editor/quiz", "", testAdmin), 200)
	}
}

func TestPracticeLimitsRespectSharedClassroom(t *testing.T) {
	var store attemptStore
	store.entries = make(map[string]*testAttempt)
	now := time.Unix(100000, 0)
	for i := range 600 {
		if !store.admit("peer:a", false, now) {
			t.Fatalf("group could not start: %d", i)
		}
		store.entries[fmt.Sprint(i)] = &testAttempt{opened: now, client: "peer:a"}
	}
	if store.admit("peer:a", false, now) || !store.admit("peer:b", false, now) || !store.admit("peer:a", false, now.Add(time.Minute)) {
		t.Fatal("guest burst limit")
	}
	for i := range 24 {
		if !store.admit("isu:c", true, now) {
			t.Fatal("normal attempts rejected")
		}
		store.entries[fmt.Sprint(600+i)] = &testAttempt{opened: now, client: "isu:c"}
	}
	if store.admit("isu:c", true, now) || !store.admit("isu:d", true, now) {
		t.Fatal("verified burst limit")
	}
}

func TestCoursePublicationWaitsForVisibleCourse(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	body := strings.Replace(lectureEdit(0, "publish", lessonDeck), `"base":`, `"courseId":"algebra","base":`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/pend", body, testAdmin), 200)
	expectStatus(t, lectureCall(s, "GET", "editor/pend/visibility", "", ""), 403)
	verify := func(visible bool) {
		t.Helper()
		info := decode(t, lectureCall(s, "GET", "editor/pend/visibility", "", testAdmin), 200)
		if info["visible"] != visible {
			t.Fatal(info)
		}
		page := lectureCall(s, "GET", "public/pend", "", "")
		if visible != (page.Code == 200) || strings.Contains(page.Body.String(), "courseId") {
			t.Fatal("wrong public availability", page.Code)
		}
		list := lectureCall(s, "GET", "public", "", "")
		if strings.Contains(list.Body.String(), "pend") != visible || strings.Contains(list.Body.String(), "courseId") {
			t.Fatal("wrong publication list")
		}
	}
	verify(false)
	for i, step := range []struct {
		mode    string
		visible bool
	}{{"draft", false}, {"publish", true}, {"unpublish", false}} {
		course := fmt.Sprintf(`{"base":%d,"mutation":"%s","mode":"%s","title":"Физика","items":[{"kind":"deck","id":"pend"}]}`, i, randomHex(16), step.mode)
		expectStatus(t, lectureCall(s, "PUT", "editor-courses/algebra", course, testAdmin), 200)
		verify(step.visible)
	}
}

func TestLocalChecksStayOnSlidesAndOutOfRooms(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	d := strings.Replace(lessonDeck, `"id":"mass"`, `"id":"mass","localCheck":true,"allowOverlap":true`, 1)
	d = strings.Replace(d, `"title":"Груз"`, `"title":"Груз","question":"На месте","localCheck":true,"options":["Да","Нет"],"correct":1`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/lec", lectureEdit(0, "publish", d), testAdmin), 200)
	for _, path := range []string{"public/lec", "present/lec"} {
		v := lectureCall(s, "GET", path, "", "teacher")
		expectStatus(t, v, 200)
		body := v.Body.String()
		if strings.Count(body, `"localCheck":true`) != 2 || strings.Count(body, `"correct":`) != 2 ||
			!strings.Contains(body, "Корень из массы") || !strings.Contains(body, `"allowOverlap":true`) ||
			strings.Contains(body, "Обратная зависимость") || strings.Contains(body, "Жёсткость") != (path == "present/lec") {
			t.Fatal(body)
		}
	}
	launch := `{"revision":1,"slideId":"mass","requestId":"publish-test-room-request-1"}`
	expectStatus(t, lectureCall(s, "POST", "present/lec/rooms", launch, "teacher"), 400)
	room := lectureCall(s, "POST", "present/lec/rooms", strings.Replace(launch, "mass", "spring", 1), "teacher")
	expectStatus(t, room, 200)
	if strings.Contains(room.Body.String(), "Масса") || strings.Contains(room.Body.String(), "На месте") {
		t.Fatal("local exercise in poll")
	}
	for _, bad := range []string{
		strings.Replace(d, `"slides"`, `"kind":"test","slides"`, 1),
		strings.Replace(lessonDeck, `"kind":"cover"`, `"kind":"cover","localCheck":true`, 1),
	} {
		expectStatus(t, lectureCall(s, "PUT", "editor/bad", lectureEdit(0, "publish", bad), testAdmin), 400)
	}
}
