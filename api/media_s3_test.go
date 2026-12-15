package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// Exercise the actual SDK, signing and paginated listing, without network
// access, a developer's credentials, or an external S3 dependency.
func TestBucketMediaRoundTrip(t *testing.T) {
	const prefix = "demo/private/"
	const bucket = "/wave-media"
	data := imageFixture(t, true)
	id := imageDigest(data)
	var writes, heads, reads atomic.Int32
	var denied, corrupt, empty atomic.Bool
	service := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 Credential=fixture/") {
			t.Error("unsigned request or wrong credential")
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if strings.TrimSuffix(r.URL.Path, "/") == bucket && r.Method == "GET" {
			q := r.URL.Query()
			if q.Get("list-type") != "2" || q.Get("prefix") != prefix {
				t.Error("all listings must be restricted to the configured prefix")
				w.WriteHeader(400)
				return
			}
			w.Header().Set("Content-Type", "application/xml")
			fmt.Fprint(w, "<ListBucketResult>")
			switch {
			case q.Get("max-keys") == "1" || empty.Load():
				fmt.Fprint(w, "<IsTruncated>false</IsTruncated>")
			case q.Get("continuation-token") == "":
				fmt.Fprintf(w, "<Contents><Key>outside/%s</Key></Contents><Contents><Key>%smetadata.json</Key></Contents>", id, prefix)
				fmt.Fprint(w, "<IsTruncated>true</IsTruncated><NextContinuationToken>more</NextContinuationToken>")
			case q.Get("continuation-token") == "more":
				fmt.Fprintf(w, "<Contents><Key>%s%s</Key></Contents><IsTruncated>false</IsTruncated>", prefix, id)
			default:
				t.Error("bad list cursor")
			}
			fmt.Fprint(w, "</ListBucketResult>")
			return
		}
		if r.URL.Path != bucket+"/"+prefix+id {
			t.Error("object outside configured prefix or invalid id")
			w.WriteHeader(400)
			return
		}
		if denied.Load() {
			w.WriteHeader(403)
			return
		}
		switch r.Method {
		case "HEAD":
			heads.Add(1)
			if writes.Load() == 0 {
				w.WriteHeader(404)
				return
			}
			w.Header().Set("Content-Length", fmt.Sprint(len(data)))
			w.WriteHeader(200)
		case "PUT":
			b, err := io.ReadAll(r.Body)
			if err != nil || !bytes.Equal(b, data) || r.Header.Get("Content-Type") != "image/gif" || r.Header.Get("X-Amz-Acl") != "" {
				t.Error("unexpected image or object metadata")
			}
			writes.Add(1)
			w.WriteHeader(200)
		case "GET":
			reads.Add(1)
			b := bytes.Clone(data)
			if corrupt.Load() {
				b[0] ^= 1
			}
			w.Write(b)
		default:
			t.Errorf("unexpected S3 operation %s", r.Method)
			w.WriteHeader(405)
		}
	}))
	defer service.Close()
	for k, v := range map[string]string{
		"WAVE2D_MEDIA_STORAGE": "s3", "WAVE2D_S3_BUCKET": "wave-media", "WAVE2D_S3_ENDPOINT": service.URL,
		"WAVE2D_S3_PREFIX": prefix, "WAVE2D_S3_PATH_STYLE": "1", "WAVE2D_ROOMS_DIR": "",
		"AWS_EC2_METADATA_DISABLED": "true", "AWS_REGION": "us-east-1",
		"AWS_ACCESS_KEY_ID": "fixture", "AWS_SECRET_ACCESS_KEY": "test-only", "AWS_SESSION_TOKEN": "",
		"AWS_CONFIG_FILE": os.DevNull, "AWS_SHARED_CREDENTIALS_FILE": os.DevNull, "AWS_PROFILE": "",
	} {
		t.Setenv(k, v)
	}
	dir := t.TempDir()
	ctx := context.Background()
	if count, err := migrateMedia(dir, "", "s3"); err != nil || count != 0 {
		t.Fatalf("first empty migration: %d %v", count, err)
	}
	local := localStore(dir)
	if err := local.put(ctx, id, data, "image/gif"); err != nil {
		t.Fatal(err)
	}
	// An old, unpublished reference must still be included.
	s := lectureStore(t, dir)
	d := strings.Replace(lessonDeck, `"title":"Груз"`, fmt.Sprintf(`"title":"Груз","extras":[{"id":"photo","kind":"image","value":"%s"}]`, id), 1)
	expectStatus(t, lectureCall(s, "PUT", "editor/animation", lectureEdit(0, "draft", d), testAdmin), 200)
	expectStatus(t, lectureCall(s, "PUT", "editor/animation", lectureEdit(1, "publish", lessonDeck), testAdmin), 200)
	for range 2 {
		if n, err := migrateMedia(dir, "", "s3"); n != 1 || err != nil {
			t.Fatalf("outgoing copy: %d %v", n, err)
		}
	}
	if writes.Load() != 1 || reads.Load() != 2 || heads.Load() != 2 {
		t.Fatal("copy must only write once and always read back")
	}
	remote, err := configuredMedia(dir)
	if err != nil {
		t.Fatal(err)
	}
	s.media.store = remote
	before := reads.Load()
	var wg sync.WaitGroup
	for range 250 {
		wg.Go(func() {
			r := lectureCall(s, "POST", "media/read", `{"id":"`+id+`"}`, testAdmin)
			if r.Code != 200 || !bytes.Equal(r.Body.Bytes(), data) {
				t.Errorf("different bytes returned during simultaneous requests, status %d", r.Code)
			}
		})
	}
	wg.Wait()
	if reads.Load() != before+1 {
		t.Errorf("concurrent delivery used %d bucket reads", reads.Load()-before)
	}
	// The student cannot use an administrator's warm copy or an old revision.
	expectStatus(t, lectureCall(s, "POST", "media/read", `{"id":"`+id+`","deck":"animation"}`, ""), 404)
	remote.(*bucketMedia).window.recent[0].expires = time.Time{}
	expectStatus(t, lectureCall(s, "POST", "media/read", `{"id":"`+id+`"}`, testAdmin), 200)
	if reads.Load() != before+2 {
		t.Fatal("expired bytes were served")
	}
	if _, err = remote.get(ctx, "not-an-id"); !errors.Is(err, fs.ErrInvalid) {
		t.Fatal("invalid id reached S3")
	}
	denied.Store(true)
	if _, err = remote.size(ctx, id); err == nil || errors.Is(err, fs.ErrNotExist) {
		t.Fatal("denied reads must not look like missing objects")
	}
	if _, err = migrateMedia(dir, "", "s3"); err == nil || writes.Load() != 1 {
		t.Fatal("unexpected overwrite after permissions error")
	}
	denied.Store(false)
	corrupt.Store(true)
	if _, err = remote.get(ctx, id); !errors.Is(err, damagedMedia) {
		t.Fatal("corrupt response accepted")
	}
	if _, err = migrateMedia(dir, "", "s3"); err == nil {
		t.Fatal("bad readback was ignored")
	}
	corrupt.Store(false)
	if err = os.Remove(filepath.Join(local.dir, id)); err != nil {
		t.Fatal(err)
	}
	empty.Store(true)
	if _, err = migrateMedia(dir, "", "local"); err == nil || !strings.Contains(err.Error(), "missing 1") {
		t.Fatalf("incomplete migration: %v", err)
	}
	empty.Store(false)
	if n, err := migrateMedia(dir, "", "local"); n != 1 || err != nil {
		t.Fatalf("incoming copy: %d %v", n, err)
	}
	if got, err := local.get(ctx, id); err != nil || !bytes.Equal(got, data) {
		t.Fatal("wrong restored image")
	}
}

func TestMigrationIncludesLiveRooms(t *testing.T) {
	dir, rooms := t.TempDir(), t.TempDir()
	if files, err := requiredMedia(dir, filepath.Join(dir, ".rooms")); err != nil || len(files) != 0 {
		t.Fatal("lectures-only backup should be accepted", err)
	}
	if _, err := requiredMedia(dir, filepath.Join(dir, "wrong-room-path")); err == nil {
		t.Fatal("missing explicit room volume ignored")
	}
	id := imageDigest(imageFixture(t, false))
	file := filepath.Join(rooms, "room-AABBCC.json")
	for _, active := range []bool{false, true} {
		when := time.Now().Add(-time.Hour)
		if active {
			when = time.Now().Add(time.Hour)
		}
		q := question{Extras: []slideExtra{{ID: "slide", Kind: "image", Value: id}}}
		snap := roomSnapshot{Expires: when, Questions: map[string]savedQuestion{"slide": {Question: q}}}
		if err := writeAtomic(rooms, file, ".save-*", snap); err != nil {
			t.Fatal(err)
		}
		used, err := requiredMedia(dir, rooms)
		if err != nil || used[id] != active {
			t.Fatalf("stale or lost image in room: active=%v %v", active, err)
		}
	}
}

func TestDeliveryWindowLimits(t *testing.T) {
	var w imageWindow
	now := time.Unix(42, 0)
	b := make([]byte, maxImageBytes)
	for i := range 5 {
		w.remember(fmt.Sprint(i), b, now)
	}
	if len(w.recent) != 2 || w.recent[0].id != "3" || w.recent[1].id != "4" {
		t.Fatal("window must evict the oldest bytes first")
	}
	for i := range maxDeckImages + 20 {
		w.remember(fmt.Sprint(i), b[:1:1], now)
	}
	if len(w.recent) != maxDeckImages {
		t.Fatal("too many tiny objects kept")
	}
	w.remember("after", b, now.Add(deliveryTTL))
	if len(w.recent) != 1 || w.recent[0].id != "after" {
		t.Fatal("expired objects retained")
	}
}
