package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestReadinessRequiresBothVolumesAndLocalPeer(t *testing.T) {
	a, b := t.TempDir(), t.TempDir()
	blocked := filepath.Join(b, "record.json")
	if err := os.WriteFile(blocked, []byte("existing"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		peer, lectures, rooms string
		status                int
	}{
		{"127.0.0.1:4", a, b, 204},
		{"[::1]:5", a, blocked, 503},
		{"127.0.0.1:4", blocked, b, 503},
		{"192.0.2.1:3", a, b, 404},
		{"127.0.0.1:4", "", "", 204},
	} {
		r := httptest.NewRequest("GET", "/ready", nil)
		r.RemoteAddr = test.peer
		w := httptest.NewRecorder()
		storeReadiness(test.lectures, test.rooms)(w, r)
		if w.Code != test.status {
			t.Fatalf("%+v: %d", test, w.Code)
		}
	}
	if files, err := os.ReadDir(a); err != nil || len(files) != 0 {
		t.Fatal(files, err)
	}
	if files, err := os.ReadDir(b); err != nil || len(files) != 1 {
		t.Fatal(files, err)
	}
	if data, err := os.ReadFile(blocked); err != nil || string(data) != "existing" {
		t.Fatal("probe touched existing files")
	}
}
