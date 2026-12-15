package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestProxyRetiresIdleAPIConnectionsFirst(t *testing.T) {
	raw, err := os.ReadFile("../nginx.conf")
	if err != nil {
		t.Fatal(err)
	}
	// Scope this check to the upstream pool. The browser-facing keepalive
	// setting on the server block cannot prevent a stale POST to Go.
	match := regexp.MustCompile(`(?m)^\s*upstream\s+wave2d_api\s*\{[^}]*?^\s*keepalive_timeout\s+([^;\s]+)\s*;`).FindSubmatch(raw)
	if len(match) != 2 {
		t.Fatal("set an explicit keepalive_timeout inside upstream wave2d_api")
	}
	expiry, err := time.ParseDuration(string(match[1]))
	if err != nil || expiry <= 0 || expiry >= apiIdleTimeout {
		t.Fatalf("nginx upstream idle timeout %q must be shorter than Go's %s", match[1], apiIdleTimeout)
	}
}

func testServer(t *testing.T, cfg settings) *classroom {
	t.Helper()
	raw, err := os.ReadFile("../web/private/classroom-catalog.json")
	if err != nil {
		t.Fatal(err)
	}
	var c catalog
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	cfg.mockITMO = cfg.identityKey == ""
	if cfg.origins == nil {
		cfg.origins = map[string]bool{}
	}
	cfg.origins["https://rooms.example.test"] = true
	return newClassroom(c, cfg)
}

const testCreate = `{"modelId":"polarizers","parameters":{"middle":45,"analyzer":90},"questionId":"measure-filter","requestId":"creation-id-0123456789"}`

func call(s http.Handler, method, path, body, token, origin string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://rooms.example.test/api/classroom"+path, strings.NewReader(body))
	if c, ok := s.(*classroom); ok && c.mockITMO {
		r.Host = "localhost"
		r.RemoteAddr = "127.0.0.1:54321"
		r.Header.Set("X-Wave2D-Demo", "teacher")
	}
	if method == "POST" {
		r.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func decode(t *testing.T, w *httptest.ResponseRecorder, want int) map[string]any {
	t.Helper()
	if w.Code != want {
		t.Fatalf("expected HTTP %d, got %d: %s", want, w.Code, w.Body)
	}
	out := make(map[string]any)
	if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestApprovedOriginPreflightAndWrites(t *testing.T) {
	const origin = "https://physics.example.test"
	s := testServer(t, settings{origins: map[string]bool{origin: true}})
	r := httptest.NewRequest("OPTIONS", "http://rooms.example.test/api/classroom/rooms", nil)
	r.Header.Set("Origin", origin)
	r.Header.Set("Access-Control-Request-Method", "POST")
	r.Header.Set("Access-Control-Request-Headers", "authorization, content-type")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 204 || w.Header().Get("Access-Control-Allow-Origin") != origin ||
		!strings.Contains(w.Header().Get("Access-Control-Allow-Headers"), "Authorization") ||
		w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Fatalf("bad preflight: %d %v", w.Code, w.Header())
	}
	r.Header.Set("Origin", "https://foreign.example.test")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 403 || w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("foreign preflight was allowed: %d", w.Code)
	}
	r.Header.Set("Origin", origin)
	r.Header.Set("Access-Control-Request-Headers", "authorization,x-unknown")
	w = httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatalf("unapproved header accepted: %d", w.Code)
	}
	w = call(s, "POST", "/rooms", testCreate, "", origin)
	a := decode(t, w, 201)
	if w.Header().Get("Access-Control-Allow-Origin") != origin {
		t.Fatal("missing CORS on actual POST")
	}
	w = call(s, "POST", "/rooms", "{", "", origin)
	decode(t, w, 400)
	if w.Header().Get("Access-Control-Allow-Origin") != origin {
		t.Fatal("missing CORS on a validation error")
	}
	decode(t, call(s, "POST", "/rooms", testCreate, "", "null"), 403)
	decode(t, call(s, "POST", "/rooms", testCreate, "", "https://different.example.test"), 403)
	path := "/rooms/" + a["code"].(string)
	w = call(s, "GET", path, "", a["teacherToken"].(string), origin)
	got := decode(t, w, 200)
	if got["role"] != "teacher" || w.Header().Get("Access-Control-Allow-Origin") != origin {
		t.Fatal("cross-origin authenticated GET failed")
	}
}

func TestRoomLifecycle(t *testing.T) {
	s := testServer(t, settings{})
	const origin = "https://rooms.example.test" // TLS terminates at nginx.
	ct := decode(t, call(s, "POST", "/rooms", testCreate, "", origin), 201)
	next := decode(t, call(s, "POST", "/rooms", testCreate, "", origin), 201)
	if next["code"] != ct["code"] || next["teacherToken"] != ct["teacherToken"] {
		t.Fatal("creation retry changed the room or its token")
	}
	changed := strings.Replace(testCreate, "measure-filter", "measure-symmetry", 1)
	decode(t, call(s, "POST", "/rooms", changed, "", origin), 409)
	path := "/rooms/" + ct["code"].(string)
	teacher := ct["teacherToken"].(string)
	public := decode(t, call(s, "GET", path, "", "", origin), 200)
	if public["counts"] != nil || public["question"].(map[string]any)["correct"] != nil || public["role"] != "observer" {
		t.Fatal("public state disclosed an answer or a role")
	}
	const browser = `{"clientId":"browser-id-012345678901"}`
	join := decode(t, call(s, "POST", path+"/join", browser, "", origin), 201)
	p := join["participantToken"].(string)
	joinedAgain := decode(t, call(s, "POST", path+"/join", browser, "", origin), 201)
	if joinedAgain["participantToken"] != p {
		t.Fatal("repeat join allocated a new seat")
	}
	decode(t, call(s, "POST", path+"/answer", `{"round":1}`, p, origin), 400)
	for _, vote := range []int{1, 1, 0} {
		decode(t, call(s, "POST", path+"/answer", fmt.Sprintf(`{"round":1,"choice":%d}`, vote), p, origin), 200)
	}
	v := decode(t, call(s, "GET", path, "", teacher, origin), 200)
	if v["answered"] != float64(1) || v["counts"].([]any)[0] != float64(1) {
		t.Fatal("repeat votes changed the number of participants or counted twice")
	}
	const reveal = `{"round":1,"action":"reveal"}`
	decode(t, call(s, "POST", path+"/action", reveal, p, origin), 403)
	decode(t, call(s, "POST", path+"/action", reveal, teacher, origin), 200)
	revealed := decode(t, call(s, "GET", path, "", p, origin), 200)
	if revealed["correct"] != float64(0) || revealed["ownChoice"] != float64(0) {
		t.Fatal("correct or own choice was lost")
	}
	decode(t, call(s, "POST", path+"/answer", `{"round":1,"choice":2}`, p, origin), 409)
	const nextRound = `{"round":1,"action":"next","questionId":"measure-symmetry"}`
	v = decode(t, call(s, "POST", path+"/action", nextRound, teacher, origin), 200)
	if v["round"] != float64(2) || v["answered"] != float64(0) || v["participants"] != float64(1) {
		t.Fatal("new round did not keep the participant and clear the previous answer")
	}
	decode(t, call(s, "POST", path+"/action", nextRound, teacher, origin), 409)
	decode(t, call(s, "POST", path+"/answer", `{"round":1,"choice":0}`, p, origin), 409)
	decode(t, call(s, "POST", path+"/answer", `{"round":2,"choice":2}`, p, origin), 200)
}

func TestConcurrentVotes(t *testing.T) {
	s := testServer(t, settings{})
	ct := decode(t, call(s, "POST", "/rooms", testCreate, "", ""), 201)
	path := "/rooms/" + ct["code"].(string)
	var group sync.WaitGroup
	for i := range 60 {
		group.Add(1)
		go func() {
			defer group.Done()
			id := fmt.Sprintf(`{"clientId":"browser-test-client-%03d"}`, i)
			w := call(s, "POST", path+"/join", id, "", "")
			var joined struct{ ParticipantToken string }
			if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &joined) != nil {
				t.Errorf("join %d failed: %d %s", i, w.Code, w.Body)
				return
			}
			w = call(s, "POST", path+"/answer", fmt.Sprintf(`{"round":1,"choice":%d}`, i%2), joined.ParticipantToken, "")
			if w.Code != 200 {
				t.Errorf("vote %d failed: %d", i, w.Code)
			}
		}()
	}
	group.Wait()
	v := decode(t, call(s, "GET", path, "", ct["teacherToken"].(string), ""), 200)
	counts := v["counts"].([]any)
	if v["answered"] != float64(60) || counts[0] != float64(30) || counts[1] != float64(30) {
		t.Fatalf("incorrect concurrent tally: %v", v)
	}
}

func TestInvalidParametersAndExpiration(t *testing.T) {
	now := time.Unix(0, 0)
	s := testServer(t, settings{now: func() time.Time { return now }, ttl: time.Minute, maxRooms: 1, maxMembers: 1})
	for _, invalid := range []string{"null", "45.5", "181", `"45"`} {
		body := strings.Replace(testCreate, `"middle":45`, `"middle":`+invalid, 1)
		decode(t, call(s, "POST", "/rooms", body, "", ""), 400)
	}
	decode(t, call(s, "POST", "/rooms", strings.Repeat(" ", 17000), "", ""), 413)
	first := decode(t, call(s, "POST", "/rooms", testCreate, "", ""), 201)
	path := "/rooms/" + first["code"].(string)
	full := decode(t, call(s, "POST", "/rooms", strings.Replace(testCreate, "creation-id-", "another-id-", 1), "", ""), 429)
	if full["error"] != "Все комнаты заняты. Повторите через 1 мин." {
		t.Fatalf("no retry time for a full classroom: %v", full)
	}
	decode(t, call(s, "POST", path+"/join", `{"clientId":"browser-id-012345678901"}`, "", ""), 201)
	decode(t, call(s, "POST", path+"/join", `{"clientId":"browser-id-012345678902"}`, "", ""), 429)
	now = now.Add(time.Minute)
	decode(t, call(s, "GET", path, "", "", ""), 404)
	again := decode(t, call(s, "POST", "/rooms", testCreate, "", ""), 201)
	if again["teacherToken"] == first["teacherToken"] {
		t.Fatal("expired create key returned the previous room")
	}
}
