package main

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDemoAttendance(t *testing.T) {
	dir := t.TempDir()
	c := restoredClass(t, dir, settings{})
	launch := func(role string, want int) map[string]any {
		t.Helper()
		req := httptest.NewRequest("POST", "http://localhost/api/classroom/rooms", strings.NewReader(testCreate))
		req.RemoteAddr = "127.0.0.1:12345"
		req.Header.Set("X-Wave2D-Demo", role)
		req.Header.Set("X-Wave2D-Audience-Demo", "1")
		req.Header.Set("Content-Type", "application/json")
		out := httptest.NewRecorder()
		c.ServeHTTP(out, req)
		return decode(t, out, want)
	}
	launch("student", 403)
	made := launch("teacher", 201)
	owner := made["teacherToken"].(string)
	path := "/rooms/" + made["code"].(string)
	// Registration from a phone without the projector's account or network.
	join := func(body string, want int) map[string]any {
		t.Helper()
		req := httptest.NewRequest("POST", "http://example.test/api/classroom"+path+"/join", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		out := httptest.NewRecorder()
		c.ServeHTTP(out, req)
		return decode(t, out, want)
	}
	get := func(token string) map[string]any { return decode(t, call(c, "GET", path, "", token, ""), 200) }
	if g := get(""); g["demoLogin"] != true || g["question"].(map[string]any)["prompt"] != "" || g["demoIsu"] != nil {
		t.Fatal("expected a private demo room")
	}
	join(`{"clientId":"demo-student-session001","demoIsu":"234567"}`, 400)
	join(`{"clientId":"demo-student-session001","isu":"123456"}`, 400)
	one := `{"clientId":"demo-student-session001"}`
	first := join(one, 201)["participantToken"].(string)
	second := join(`{"clientId":"demo-student-session002"}`, 201)["participantToken"].(string)
	decode(t, call(c, "POST", path+"/answer", `{"choice":0,"round":1}`, first, ""), 200)
	c = restoredClass(t, dir, settings{})
	if join(one, 201)["participantToken"] != first || get(first)["demoIsu"] != "900001" || get(second)["demoIsu"] != "900002" || get(owner)["demoIsu"] != nil {
		t.Fatal("demo number changed or disclosed")
	}
	decode(t, call(c, "POST", path+"/action", closeFirst, owner, ""), 200)
	c = restoredClass(t, dir, settings{})
	decode(t, call(c, "GET", path+"/results", "", first, ""), 403)
	report := decode(t, call(c, "GET", path+"/results", "", owner, ""), 200)["people"].([]any)
	if len(report) != 2 || report[0].(map[string]any)["isu"] != nil || report[0].(map[string]any)["demoIsu"] != "900001" || report[1].(map[string]any)["demoIsu"] != "900002" {
		t.Fatal("incorrect demo roster")
	}
	c.mockITMO = false
	decode(t, call(c, "GET", path, "", first, ""), 404)
}
