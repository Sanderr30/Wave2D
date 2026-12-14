package main

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
)

func TestRolesAreRoomScoped(t *testing.T) {
	s := testServer(t, settings{})
	const open = `{"modelId":"polarizers","parameters":{},"questionId":"measure-filter"}`
	const client = `{"clientId":"local-test-participant-001"}`
	const answer = `{"round":1,"choice":1}`
	const reveal = `{"round":1,"action":"reveal"}`
	const next = `{"round":1,"action":"next","questionId":"measure-symmetry"}`
	create := func() (string, string, string) {
		c := decode(t, call(s, "POST", "/rooms", open, "", ""), 201)
		path := "/rooms/" + c["code"].(string)
		joined := decode(t, call(s, "POST", path+"/join", client, "", ""), 201)
		return path, c["teacherToken"].(string), joined["participantToken"].(string)
	}
	path, teacher, student := create()
	_, otherTeacher, otherStudent := create()
	for _, token := range []string{"", otherTeacher, otherStudent, student} {
		for _, action := range []string{reveal, next} {
			decode(t, call(s, "POST", path+"/action", action, token, ""), 403)
		}
	}
	for _, token := range []string{"", otherTeacher, otherStudent, teacher} {
		decode(t, call(s, "POST", path+"/answer", answer, token, ""), 403)
	}
	for _, choice := range []string{"-1", "3", "null", "0.5", `"1"`} {
		body := fmt.Sprintf(`{"round":1,"choice":%s}`, choice)
		decode(t, call(s, "POST", path+"/answer", body, student, ""), 400)
	}
	view := decode(t, call(s, "GET", path, "", teacher, ""), 200)
	if view["answered"] != float64(0) || view["phase"] != "open" || view["round"] != float64(1) {
		t.Fatal("a rejected action changed the room")
	}
	first := decode(t, call(s, "POST", path+"/answer", answer, student, ""), 200)
	retry := decode(t, call(s, "POST", path+"/answer", answer, student, ""), 200)
	if first["sequence"] != retry["sequence"] {
		t.Error("identical vote retried as a new change")
	}
	for _, token := range []string{"", otherTeacher, otherStudent} {
		public := decode(t, call(s, "GET", path, "", token, ""), 200)
		if public["role"] != "observer" {
			t.Error("foreign session has a local role")
		}
		for _, key := range []string{"ownChoice", "counts", "correct", "explanation", "teacherToken", "participantToken", "clientId"} {
			if _, present := public[key]; present {
				t.Errorf("unexpected field %s in public response", key)
			}
		}
	}
	closed := decode(t, call(s, "POST", path+"/action", reveal, teacher, ""), 200)
	again := decode(t, call(s, "POST", path+"/action", reveal, teacher, ""), 200)
	if closed["sequence"] != again["sequence"] {
		t.Error("repeat reveal advanced the room sequence")
	}
}

func TestRevealWhileStudentsAnswer(t *testing.T) {
	s := testServer(t, settings{})
	created := decode(t, call(s, "POST", "/rooms", testCreate, "", ""), 201)
	path := "/rooms/" + created["code"].(string)
	teacher := created["teacherToken"].(string)
	const size = 48
	start := make(chan struct{})
	var wg sync.WaitGroup
	var statuses [size]int
	for i := range size {
		body := fmt.Sprintf(`{"clientId":"student-during-reveal-%03d"}`, i)
		student := decode(t, call(s, "POST", path+"/join", body, "", ""), 201)["participantToken"].(string)
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			vote := fmt.Sprintf(`{"round":1,"choice":%d}`, i%3)
			statuses[i] = call(s, "POST", path+"/answer", vote, student, "").Code
		}()
	}
	close(start)
	const reveal = `{"round":1,"action":"reveal"}`
	closed := decode(t, call(s, "POST", path+"/action", reveal, teacher, ""), 200)
	wg.Wait()
	var votes [3]int
	for i, status := range statuses {
		switch status {
		case http.StatusOK:
			votes[i%3]++
		case http.StatusConflict:
		default:
			t.Fatalf("vote %d returned %d", i, status)
		}
	}
	after := decode(t, call(s, "GET", path, "", teacher, ""), 200)
	for _, view := range []map[string]any{closed, after} {
		for i, count := range votes {
			if view["counts"].([]any)[i] != float64(count) {
				t.Errorf("choice %d differs from accepted votes at close", i)
			}
		}
	}
}
