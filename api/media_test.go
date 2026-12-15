package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/gif"
	"image/png"
	"io/fs"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func imageFixture(t *testing.T, animate bool) []byte {
	t.Helper()
	var b bytes.Buffer
	rect := image.Rect(0, 0, 24, 16)
	a := image.NewPaletted(rect, color.Palette{color.Black, color.White})
	a.SetColorIndex(1, 2, 1)
	if animate {
		z := image.NewPaletted(rect, a.Palette)
		z.SetColorIndex(4, 5, 1)
		if err := gif.EncodeAll(&b, &gif.GIF{Image: []*image.Paletted{a, z}, Delay: []int{10, 10}}); err != nil {
			t.Fatal(err)
		}
	} else if err := png.Encode(&b, a); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}
func uploadImage(s *slideStore, b []byte, who string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", "http://localhost/api/slides/media/upload", bytes.NewReader(b))
	r.RemoteAddr = "127.0.0.1:12345"
	r.Header.Set("Content-Type", "application/octet-stream")
	r.Header.Set("Origin", "http://localhost")
	r.Header.Set("X-Wave2D-Demo", who)
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}
func TestImagesInPublicLessonsAndQR(t *testing.T) {
	dir := t.TempDir()
	s := lectureStore(t, dir)
	photo, animation := imageFixture(t, false), imageFixture(t, true)
	id, anim := imageDigest(photo), imageDigest(animation)
	for _, who := range []string{"", "student", "teacher"} {
		expectStatus(t, uploadImage(s, photo, who), 403)
		expectStatus(t, lectureCall(s, "POST", "media/check", "{}", who), 403)
	}
	add := func(blob []byte, kind string) {
		t.Helper()
		v := decode(t, uploadImage(s, blob, testAdmin), 200)
		if v["id"] != imageDigest(blob) || v["type"] != kind {
			t.Fatal("incorrect media identifier")
		}
	}
	add(photo, "image/png")
	add(photo, "image/png")
	add(animation, "image/gif")
	entries, err := os.ReadDir(filepath.Join(dir, ".media"))
	if err != nil || len(entries) != 2 {
		t.Fatal("missing or duplicate media")
	}
	if info, err := entries[0].Info(); err != nil || info.Mode().Perm()&0077 != 0 {
		t.Fatal("stored media is not private")
	}
	deck := strings.Replace(lessonDeck, `"title":"Груз"`, fmt.Sprintf(`"title":"Груз","extras":[{"id":"photo","kind":"image","value":"%s","alt":"Груз на пружине"}]`, id), 1)
	deck = strings.Replace(deck, `"title":"Масса вчетверо"`, fmt.Sprintf(`"title":"Масса вчетверо","extras":[{"id":"motion","kind":"image","value":"%s"}]`, anim), 1)
	write := func(base int, mode, data string, want int) {
		t.Helper()
		expectStatus(t, lectureCall(s, "PUT", "editor/gallery", lectureEdit(base, mode, data), testAdmin), want)
	}
	write(0, "publish", strings.Replace(deck, id, "missing", 1), 400)
	write(0, "publish", strings.Replace(deck, id, strings.Repeat("a", 64), 1), 422)
	write(0, "draft", deck, 200)
	s = lectureStore(t, dir)
	read := func(in mediaAccess, role string, want int, wantImage []byte) {
		t.Helper()
		b, _ := json.Marshal(in)
		w := lectureCall(s, "POST", "media/read", string(b), role)
		expectStatus(t, w, want)
		if want == 200 && (!bytes.Equal(w.Body.Bytes(), wantImage) || w.Header().Get("Content-Type") != mediaMIME(wantImage) || w.Header().Get("X-Content-Type-Options") != "nosniff") {
			t.Fatal("binary did not round-trip")
		}
	}
	read(mediaAccess{ID: id}, "", 404, nil)
	read(mediaAccess{ID: id}, "teacher", 404, nil)
	read(mediaAccess{ID: id}, "admin", 200, photo)
	read(mediaAccess{ID: id, Deck: "gallery"}, "student", 404, nil)
	write(1, "publish", deck, 200)
	read(mediaAccess{ID: id, Deck: "gallery"}, "student", 200, photo)
	read(mediaAccess{ID: anim, Deck: "gallery"}, "student", 404, nil)
	read(mediaAccess{ID: anim, Deck: "gallery"}, "teacher", 200, animation)
	made := decode(t, lectureCall(s, "POST", "present/gallery/rooms", `{"slideId":"mass","revision":2,"tickets":1,"requestId":"media-gallery-0000000001"}`, "teacher"), 200)
	code, owner := made["code"].(string), made["teacherToken"].(string)
	room := "/rooms/" + code
	read(mediaAccess{ID: anim, Room: code}, "", 404, nil)
	read(mediaAccess{ID: anim, Room: code, Token: owner}, "teacher", 200, animation)
	pass := made["room"].(map[string]any)["tickets"].([]any)[0].(string)
	token := decode(t, call(s.classroom, "POST", room+"/join", fmt.Sprintf(`{"clientId":"media-student-test-001","ticket":"%s"}`, pass), "", ""), 201)["participantToken"].(string)
	read(mediaAccess{ID: anim, Room: code, Token: token}, "", 200, animation)
	read(mediaAccess{ID: id, Room: code, Token: token}, "", 404, nil)
	// During storage maintenance, the lecturer can still revoke access to
	// an existing deck. Adding a new, unverified file must still fail.
	liveStore := s.media.store
	s.media.store = nil
	write(2, "publish", deck, 503)
	write(2, "unpublish", strings.Replace(deck, id, strings.Repeat("a", 64), 1), 503)
	write(2, "unpublish", deck, 200)
	s.media.store = liveStore
	read(mediaAccess{ID: id, Deck: "gallery"}, "", 404, nil)
	read(mediaAccess{ID: anim, Room: code, Token: token}, "", 200, animation)
	decode(t, call(s.classroom, "POST", room+"/action", closeFirst, owner, ""), 200)
	decode(t, call(s.classroom, "POST", room+"/action", `{"action":"next","round":1,"questionId":"spring"}`, owner, ""), 200)
	read(mediaAccess{ID: anim, Room: code, Token: token}, "", 404, nil)
	// An unrelated active test does not grant access to unseen illustrations.
	quiz := strings.Replace(deck, "{", `{"kind":"test",`, 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/quiz", lectureEdit(0, "publish", quiz), testAdmin), 200)
	start := func() string {
		return decode(t, lectureCall(s, "POST", "public/quiz/start", "{}", ""), 200)["token"].(string)
	}
	a, b := start(), start()
	read(mediaAccess{ID: id, Deck: "quiz"}, "", 404, nil)
	read(mediaAccess{ID: id, Deck: "quiz", Token: a}, "", 200, photo)
	read(mediaAccess{ID: anim, Deck: "quiz", Token: a}, "", 404, nil)
	decode(t, lectureCall(s, "POST", "public/quiz/page", fmt.Sprintf(`{"token":"%s","slideId":"mass","revision":1}`, a), ""), 200)
	read(mediaAccess{ID: anim, Deck: "quiz", Token: a}, "", 200, animation)
	read(mediaAccess{ID: anim, Deck: "quiz", Token: b}, "", 404, nil)
	expectStatus(t, lectureCall(s, "PUT", "editor/quiz", lectureEdit(1, "unpublish", quiz), testAdmin), 200)
	read(mediaAccess{ID: anim, Deck: "quiz", Token: a}, "", 404, nil)
}
func TestImageValidationAndStorageMigration(t *testing.T) {
	s := lectureStore(t, t.TempDir())
	photo, g := imageFixture(t, false), imageFixture(t, true)
	for _, sample := range [][]byte{nil, []byte("a text document"), photo[:len(photo)/2], g[:len(g)-1]} {
		expectStatus(t, uploadImage(s, sample, testAdmin), 415)
	}
	expectStatus(t, uploadImage(s, make([]byte, maxImageBytes+1), testAdmin), 413)
	tooBig := bytes.Clone(g)
	tooBig[6] = 255
	tooBig[7] = 255
	expectStatus(t, uploadImage(s, tooBig, testAdmin), 413)
	var many bytes.Buffer
	anim, _ := gif.DecodeAll(bytes.NewReader(g))
	for len(anim.Image) <= maxGIFFrames {
		anim.Image = append(anim.Image, anim.Image[0])
		anim.Delay = append(anim.Delay, 1)
		anim.Disposal = append(anim.Disposal, 0)
	}
	if err := gif.EncodeAll(&many, anim); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, uploadImage(s, many.Bytes(), testAdmin), 415)
	expectStatus(t, uploadImage(s, g, testAdmin), 200)
	dest := localStore(t.TempDir())
	for range 2 {
		if count, err := copyMedia(context.Background(), s.media.store, dest, nil); err != nil || count != 1 {
			t.Fatalf("copy failed %d %v", count, err)
		}
	}
	if err := os.WriteFile(filepath.Join(dest.dir, imageDigest(g)), photo, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := copyMedia(context.Background(), s.media.store, dest, nil); err == nil {
		t.Fatal("copy silently accepted a different destination")
	}
	if _, err := dest.get(context.Background(), "file"); err != fs.ErrInvalid {
		t.Fatal("not a digest")
	}
	t.Setenv("WAVE2D_MEDIA_STORAGE", "unknown")
	if _, err := configuredMedia(t.TempDir()); err == nil {
		t.Fatal("unknown storage silently accepted")
	}
	t.Setenv("WAVE2D_S3_BUCKET", "wave-demo")
	t.Setenv("AWS_REGION", "us-east-1")
	t.Setenv("WAVE2D_S3_ENDPOINT", "http://storage.example.test")
	if _, err := openBucket(context.Background()); err == nil {
		t.Fatal("insecure remote endpoint")
	}
}
