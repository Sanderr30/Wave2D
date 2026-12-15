package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/synctest"
	"time"
)

const localQuestions = `{"slideId":"mass","requestId":"temporary-room-request-0001","tickets":2,"title":"Изменение периода","slides":[{"id":"mass","kind":"question","title":"Увеличили массу вчетверо","options":["Период × 2","Период / 2"],"correct":0,"explanation":"Корень из массы"},{"id":"spring","kind":"question","title":"Увеличили жёсткость вчетверо","options":["Период × 2","Период / 2"],"correct":1,"explanation":"Обратная зависимость"}]}`
const closeFirst = `{"action":"reveal","round":1}`

func restoredClass(t *testing.T, dir string, config settings) *classroom {
	t.Helper()
	srv := testServer(t, config)
	if err := srv.restoreRooms(dir); err != nil {
		t.Fatal(err)
	}
	return srv
}

func TestTemporaryQuestionsAreIsolatedFromStoredDecks(t *testing.T) {
	for _, dir := range []string{"", t.TempDir()} {
		s := lectureStore(t, dir, testEditor)
		launch := func(body string, status int) map[string]any {
			t.Helper()
			return decode(t, lectureCall(s, "POST", "rooms", body, ""), status)
		}
		made := launch(localQuestions, 200)
		if launch(localQuestions, 200)["teacherToken"] != made["teacherToken"] {
			t.Fatal("lost create response did not recover")
		}
		for _, change := range [][2]string{{"Изменение", "Новое"}, {"Корень", "Логарифм"}, {`"correct":0`, `"correct":1`}} {
			launch(strings.Replace(localQuestions, change[0], change[1], 1), 409)
		}
		for _, bad := range []string{`"correct":-1`, `"correct":null`, `"correct":2`, `"correct":0,"score":100`} {
			launch(strings.Replace(localQuestions, `"correct":0`, bad, 1), 400)
		}
		launch(strings.Replace(localQuestions, `"tickets":2`, `"tickets":251`, 1), 400)
		launch(strings.Replace(localQuestions, `"kind":"question"`, `"kind":"text"`, 1), 400)
		launch(strings.Replace(localQuestions, `"tickets":2`, `"deckId":"someone-else"`, 1), 400)
		launch(strings.Replace(localQuestions, `"tickets":2`, `"tickets":0,"identity":{"isu":"123456"}`, 1), 400)
		path := "/rooms/" + made["code"].(string)
		public := call(s.classroom, "GET", path, "", "", "")
		for _, field := range []string{"Корень", "correct", "explanation", "teacherToken", "tickets", "questions", "Увеличили жёсткость"} {
			if strings.Contains(public.Body.String(), field) {
				t.Fatalf("public state leaked %s", field)
			}
		}
		if dir != "" {
			entries, err := os.ReadDir(dir)
			if err != nil || len(entries) != 0 {
				t.Fatal("temporary room changed lecture files")
			}
			decode(t, lectureCall(s, "GET", "editor", "", ""), 401)
			decode(t, lectureCall(s, "POST", "editor/other/rooms", localQuestions, ""), 401)
		}
	}
}

func TestPollSurvivesProcessRestartWithRosterAndReport(t *testing.T) {
	dir := t.TempDir()
	clock := time.Date(2026, 1, 1, 9, 0, 0, 0, time.UTC)
	cfg := settings{now: func() time.Time { return clock }}
	restart := func() *slideStore {
		t.Helper()
		s := lectureStore(t, "", "")
		s.classroom = restoredClass(t, dir, cfg)
		return s
	}
	s := restart()
	ct := decode(t, lectureCall(s, "POST", "rooms", localQuestions, ""), 200)
	code := ct["code"].(string)
	path := "/rooms/" + code
	owner := ct["teacherToken"].(string)
	tickets := ct["room"].(map[string]any)["tickets"].([]any)
	join := func(id int, pass any, status int) map[string]any {
		t.Helper()
		form := fmt.Sprintf(`{"clientId":"participant-browser-%03d","ticket":"%s"}`, id, pass)
		return decode(t, call(s.classroom, "POST", path+"/join", form, "", ""), status)
	}
	first := join(1, tickets[1], 201)["participantToken"].(string)
	decode(t, call(s.classroom, "POST", path+"/answer", `{"choice":1,"round":1}`, first, ""), 200)
	file := s.classroom.roomPath(code)
	info, err := os.Stat(file)
	if err != nil || info.Mode().Perm()&0077 != 0 {
		t.Fatal("room not written privately")
	}
	s = restart()
	replay := decode(t, lectureCall(s, "POST", "rooms", localQuestions, ""), 200)
	if replay["code"] != code || replay["teacherToken"] != owner {
		t.Fatal("retry after crash did not return the same session")
	}
	if join(1, "", 201)["participantToken"] != first {
		t.Fatal("lost participant")
	}
	join(2, tickets[1], 403)
	participantView := decode(t, call(s.classroom, "GET", path, "", first, ""), 200)
	if participantView["ownChoice"] != float64(1) || participantView["role"] != "participant" || participantView["correct"] != nil {
		t.Fatal("incorrect restored vote or early reveal")
	}
	for _, key := range []string{"", first, randomHex(32)} {
		decode(t, call(s.classroom, "GET", path+"/results", "", key, ""), 403)
	}
	decode(t, call(s.classroom, "GET", path+"/results", "", owner, ""), 409)
	decode(t, call(s.classroom, "POST", path+"/answer", `{"choice":0,"round":1}`, first, ""), 200)
	decode(t, call(s.classroom, "POST", path+"/action", closeFirst, owner, ""), 200)
	s = restart()
	again := decode(t, call(s.classroom, "POST", path+"/action", closeFirst, owner, ""), 200)
	if again["explanation"] != "Корень из массы" || again["correct"] != float64(0) {
		t.Fatal("lost explanation after restore")
	}
	decode(t, call(s.classroom, "POST", path+"/action", `{"action":"next","round":1,"questionId":"spring"}`, owner, ""), 200)
	second := join(2, tickets[0], 201)["participantToken"].(string)
	decode(t, call(s.classroom, "POST", path+"/answer", `{"choice":0,"round":2}`, second, ""), 200)
	firstReport := decode(t, call(s.classroom, "GET", path+"/results", "", owner, ""), 200)
	if len(firstReport["rounds"].([]any)) != 1 {
		t.Fatal("open question included")
	}
	s = restart()
	decode(t, call(s.classroom, "POST", path+"/action", `{"action":"reveal","round":2}`, owner, ""), 200)
	s = restart()
	w := call(s.classroom, "GET", path+"/results", "", owner, "")
	if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("unprotected report")
	}
	for _, secret := range []string{first, second, owner, tickets[0].(string), tickets[1].(string), "participant-browser-", "temporary-room-request", "Token"} {
		if strings.Contains(w.Body.String(), secret) {
			t.Fatal("secret in report")
		}
	}
	var report roomResults
	if err := json.Unmarshal(w.Body.Bytes(), &report); err != nil {
		t.Fatal(err)
	}
	if len(report.People) != 2 || report.People[0].Ticket != 2 || report.People[1].Ticket != 1 || len(report.Rounds) != 2 {
		t.Fatal("lost seats or rounds")
	}
	a, b := report.Rounds[0], report.Rounds[1]
	if len(a.Answers) != 1 || *a.Answers[0] != 0 || a.Correct != 0 || len(b.Answers) != 2 || b.Answers[0] != nil || *b.Answers[1] != 0 || b.Correct != 1 {
		t.Fatal("report mixed final choices, absences or answer keys")
	}
	clock = clock.Add(2 * time.Hour)
	s = restart()
	decode(t, call(s.classroom, "GET", path, "", owner, ""), 404)
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Fatal("expired snapshot still present")
	}
}

func TestRoomStorageFailureDoesNotAnnounceChanges(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, "", "")
	c := s.classroom
	if err := c.restoreRooms(dir); err != nil {
		t.Fatal(err)
	}
	broken := filepath.Join(dir, "not-a-directory")
	if err := os.WriteFile(broken, []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	c.dir = broken
	decode(t, lectureCall(s, "POST", "rooms", localQuestions, ""), 503)
	if len(c.rooms) != 0 || len(c.creations) != 0 {
		t.Fatal("phantom room")
	}
	c.dir = dir
	made := decode(t, lectureCall(s, "POST", "rooms", localQuestions, ""), 200)
	path := "/rooms/" + made["code"].(string)
	owner := made["teacherToken"].(string)
	ticket := made["room"].(map[string]any)["tickets"].([]any)[0]
	join := fmt.Sprintf(`{"clientId":"first-guest-identity-000","ticket":"%s"}`, ticket)
	c.dir = broken
	decode(t, call(c, "POST", path+"/join", join, "", ""), 503)
	c.dir = dir
	p := decode(t, call(c, "POST", path+"/join", strings.Replace(join, "first", "other", 1), "", ""), 201)["participantToken"].(string)
	c.dir = broken
	decode(t, call(c, "POST", path+"/answer", `{"round":1,"choice":0}`, p, ""), 503)
	decode(t, call(c, "POST", path+"/action", closeFirst, owner, ""), 503)
	for _, server := range []*classroom{c, restoredClass(t, dir, settings{})} {
		v := decode(t, call(server, "GET", path, "", owner, ""), 200)
		if v["participants"] != float64(1) || v["answered"] != float64(0) || v["phase"] != "open" || v["sequence"] != float64(1) {
			t.Fatal("failed write took effect")
		}
	}
}

func TestRoomBatchCommitsVotesBeforeAnyReceipt(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		c := restoredClass(t, dir, settings{})
		made := decode(t, call(c, "POST", "/rooms", testCreate, "", ""), 201)
		code, owner := made["code"].(string), made["teacherToken"].(string)
		path := "/rooms/" + code
		post := func(action, body, token string) <-chan *httptest.ResponseRecorder {
			t.Helper()
			result := make(chan *httptest.ResponseRecorder, 1)
			go func() { result <- call(c, "POST", path+action, body, token, "") }()
			synctest.Wait()
			if len(result) != 0 {
				t.Fatal("sent a response before the pending batch was durable")
			}
			return result
		}
		first := `{"clientId":"first-guest-identity-000"}`
		join1 := post("/join", first, "")
		batch := c.rooms[code].pending
		again := post("/join", first, "")
		join2 := post("/join", `{"clientId":"other-guest-identity-000"}`, "")
		if batch == nil || batch != c.rooms[code].pending || len(batch.next.people) != 2 {
			t.Fatal("simultaneous joins did not share one snapshot")
		}
		v := decode(t, call(c, "GET", path, "", owner, ""), 200)
		if v["participants"] != float64(0) {
			t.Fatal("uncommitted seats visible")
		}
		time.Sleep(roomWriteWindow)
		p := decode(t, <-join1, 201)["participantToken"].(string)
		q := decode(t, <-join2, 201)["participantToken"].(string)
		if p == q || decode(t, <-again, 201)["participantToken"] != p {
			t.Fatal("lost seat or duplicate join")
		}

		// Fail the whole snapshot. No vote or answer key may leak, even via
		// another request in the same batch or after restarting the API.
		broken := filepath.Join(dir, "bad-path")
		if err := os.WriteFile(broken, []byte("x"), 0600); err != nil {
			t.Fatal(err)
		}
		for _, fail := range []bool{true, false} {
			c.dir = dir
			if fail {
				c.dir = broken
			}
			a := post("/answer", `{"round":1,"choice":0}`, p)
			b := post("/answer", `{"round":1,"choice":1}`, q)
			reveal := post("/action", closeFirst, owner)
			late := post("/answer", `{"round":1,"choice":2}`, p)
			view := decode(t, call(c, "GET", path, "", p, ""), 200)
			if view["answered"] != float64(0) || view["phase"] != "open" || view["correct"] != nil {
				t.Fatal("saw an uncommitted vote or reveal")
			}
			time.Sleep(roomWriteWindow)
			if fail {
				for _, response := range []*httptest.ResponseRecorder{<-a, <-b, <-reveal, <-late} {
					decode(t, response, 503)
				}
				for _, s := range []*classroom{c, restoredClass(t, dir, settings{})} {
					v := decode(t, call(s, "GET", path, "", owner, ""), 200)
					if v["answered"] != float64(0) || v["phase"] != "open" || v["sequence"] != float64(2) {
						t.Fatal("failed batch changed the tally")
					}
				}
				continue
			}
			decode(t, <-a, 200)
			decode(t, <-b, 200)
			decode(t, <-reveal, 200)
			decode(t, <-late, 409)
		}
		restored := restoredClass(t, dir, settings{})
		results := decode(t, call(restored, "GET", path+"/results", "", owner, ""), 200)
		answers := results["rounds"].([]any)[0].(map[string]any)["answers"].([]any)
		if len(answers) != 2 || answers[0] != float64(0) || answers[1] != float64(1) {
			t.Fatal("last batch missing after restart")
		}
	})
}

func TestExpiringRoomCannotBeRecreatedByPendingWrite(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		dir := t.TempDir()
		c := restoredClass(t, dir, settings{ttl: roomWriteWindow / 2})
		made := decode(t, call(c, "POST", "/rooms", testCreate, "", ""), 201)
		code := made["code"].(string)
		path := "/rooms/" + code
		done := make(chan *httptest.ResponseRecorder, 1)
		go func() { done <- call(c, "POST", path+"/join", `{"clientId":"first-guest-identity-000"}`, "", "") }()
		synctest.Wait()
		time.Sleep(roomWriteWindow / 2)
		decode(t, call(c, "GET", path, "", "", ""), 404)
		decode(t, <-done, 404)
		if _, err := os.Stat(c.roomPath(code)); !os.IsNotExist(err) {
			t.Fatal("pending update restored an expired room on disk")
		}
	})
}

func TestBuiltInRecoveryAndCorruptNeighbor(t *testing.T) {
	dir := t.TempDir()
	c := restoredClass(t, dir, settings{})
	made := decode(t, call(c, "POST", "/rooms", testCreate, "", ""), 201)
	path := "/rooms/" + made["code"].(string)
	teacher := made["teacherToken"].(string)
	decode(t, call(c, "POST", path+"/action", closeFirst, teacher, ""), 200)
	for _, name := range []string{"room-BABA00.json", "room-CCCC00.json", ".saving-partial", ".saving-room-partial"} {
		if name == "room-"+made["code"].(string)+".json" {
			continue
		}
		if err := os.WriteFile(filepath.Join(dir, name), []byte(`{"Code":`), 0600); err != nil {
			t.Fatal(err)
		}
	}
	other := restoredClass(t, dir, settings{})
	verify := decode(t, call(other, "GET", path, "", teacher, ""), 200)
	if verify["correct"] != float64(0) || verify["role"] != "teacher" || verify["phase"] != "revealed" || len(other.rooms) != 1 {
		t.Fatal("unreadable neighbor disrupted valid room")
	}
	if _, err := os.Stat(filepath.Join(dir, ".saving-partial")); err != nil {
		t.Fatal("removed an unrelated file")
	}
	if _, err := os.Stat(filepath.Join(dir, ".saving-room-partial")); !os.IsNotExist(err) {
		t.Fatal("stale secret not cleared")
	}
}

// The only assertions that count are injected by an authenticated site server.
func TestIdentityIsOptInServerVerifiedAndBoundToTheRoom(t *testing.T) {
	const testKey = "only-for-the-synthetic-test-gateway"
	const studentID = "123456"
	const subject = `{"clientId":"test-browser-identity-101"}`
	dir := t.TempDir()
	cfg := settings{identityKey: testKey}
	c := restoredClass(t, dir, cfg)
	gateway := func(key, role, isu string) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			r.Header.Set("X-Wave2D-Identity-Key", key)
			r.Header.Set("X-Wave2D-Role", role)
			r.Header.Set("X-Wave2D-ISU", isu)
			c.ServeHTTP(w, r)
		})
	}
	lecturer := gateway(testKey, "teacher", "654321")
	student := gateway(testKey, "student", studentID)
	other := gateway(testKey, "student", "654322")
	wrong := gateway("invalid", "teacher", studentID)
	made := decode(t, call(lecturer, "POST", "/rooms", testCreate, "", ""), 201)
	path := "/rooms/" + made["code"].(string)
	owner := made["teacherToken"].(string)
	if made["room"].(map[string]any)["identified"] != true {
		t.Fatal("did not mark identified room")
	}
	for _, h := range []http.Handler{c, wrong, gateway(testKey, "student", "not-an-isu")} {
		decode(t, call(h, "POST", path+"/join", subject, "", ""), 403)
	}
	decode(t, call(student, "POST", path+"/join", strings.Replace(subject, "}", `,"isu":"654322"}`, 1), "", ""), 400)
	p := decode(t, call(student, "POST", path+"/join", subject, "", ""), 201)["participantToken"].(string)
	same := decode(t, call(student, "POST", path+"/join", strings.Replace(subject, "101", "102", 1), "", ""), 201)
	if same["participantToken"] != p {
		t.Fatal("verified identity occupied a second seat")
	}
	decode(t, call(other, "POST", path+"/answer", `{"round":1,"choice":1}`, p, ""), 403)
	decode(t, call(student, "POST", path+"/answer", `{"round":1,"choice":0}`, p, ""), 200)
	decode(t, call(lecturer, "POST", path+"/action", closeFirst, owner, ""), 200)
	c = restoredClass(t, dir, cfg)
	for _, h := range []http.Handler{c, wrong, student, gateway(testKey, "teacher", "333333")} {
		decode(t, call(h, "GET", path+"/results", "", owner, ""), 403)
	}
	for _, token := range []string{"", owner} {
		if strings.Contains(call(lecturer, "GET", path, "", token, "").Body.String(), studentID) {
			t.Fatal("number on projector")
		}
	}
	report := decode(t, call(lecturer, "GET", path+"/results", "", owner, ""), 200)
	people := report["people"].([]any)
	if len(people) != 1 || people[0].(map[string]any)["isu"] != studentID {
		t.Fatal("trusted ID missing")
	}
	for _, h := range []http.Handler{student, wrong, c} {
		anonymous := decode(t, call(h, "POST", "/rooms", strings.Replace(testCreate, "creation-id-", "public-room-", 1), "", ""), 201)
		if anonymous["room"].(map[string]any)["identified"] != nil {
			t.Fatal("untrusted owner collected IDs")
		}
		url := "/rooms/" + anonymous["code"].(string)
		decode(t, call(student, "POST", url+"/join", subject, "", ""), 201)
		host := anonymous["teacherToken"].(string)
		decode(t, call(h, "POST", url+"/action", closeFirst, host, ""), 200)
		if strings.Contains(call(h, "GET", url+"/results", "", host, "").Body.String(), studentID) {
			t.Fatal("unexpected student identity disclosure")
		}
	}
}
