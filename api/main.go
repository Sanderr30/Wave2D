package main

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const apiIdleTimeout = 30 * time.Second

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

// Never put the editor key or unpublished revisions under the static site.
func checkPrivateStore(webDir, slideDir string) error {
	if webDir == "" || slideDir == "" {
		return nil
	}
	if err := os.MkdirAll(slideDir, 0700); err != nil {
		return err
	}
	resolve := func(path string) (string, error) {
		absolute, err := filepath.Abs(path)
		if err != nil {
			return "", err
		}
		return filepath.EvalSymlinks(absolute)
	}
	web, err := resolve(webDir)
	if err != nil {
		return err
	}
	slides, err := resolve(slideDir)
	if err != nil {
		return err
	}
	rel, err := filepath.Rel(web, slides)
	if err != nil {
		return err
	}
	if rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return errors.New("WAVE2D_SLIDES_DIR must be outside WAVE2D_WEB_DIR")
	}
	return nil
}

func main() {
	cfg, err := parseSettings(os.Getenv("CLASSROOM_ALLOWED_ORIGINS"), os.Getenv("CLASSROOM_TRUSTED_PROXIES"))
	if err != nil {
		log.Fatal(err)
	}
	webDir := os.Getenv("WAVE2D_WEB_DIR")
	catalogPath := "web/public/classroom-catalog.json"
	if webDir != "" {
		index, err := os.Stat(filepath.Join(webDir, "index.html"))
		if err != nil || !index.Mode().IsRegular() {
			log.Fatalf("Wave2D build not found in %q", webDir)
		}
		catalogPath = filepath.Join(webDir, "classroom-catalog.json")
	}
	file, err := os.ReadFile(env("CLASSROOM_CATALOG", catalogPath))
	if err != nil {
		log.Fatal(err)
	}
	var data catalog
	if err := json.Unmarshal(file, &data); err != nil {
		log.Fatal(err)
	}
	cfg.identityKey = os.Getenv("WAVE2D_IDENTITY_KEY")
	if key := cfg.identityKey; key != "" && (len(key) < 32 || len(key) > 256 || strings.ContainsAny(key, " \t\r\n")) {
		log.Fatal("WAVE2D_IDENTITY_KEY must contain 32 to 256 non-space characters")
	}
	handler := newClassroom(data, cfg)
	slideDir := os.Getenv("WAVE2D_SLIDES_DIR")
	if err := checkPrivateStore(webDir, slideDir); err != nil {
		log.Fatal(err)
	}
	slides, err := openSlides(slideDir, os.Getenv("WAVE2D_EDITOR_KEY"), data, handler)
	if err != nil {
		log.Fatal(err)
	}
	for id, model := range handler.models {
		if len(model.questions) == 0 {
			log.Fatalf("no questions for classroom model %q", id)
		}
		for _, q := range model.questions {
			if q.Correct < 0 || q.Correct >= len(q.Options) {
				log.Fatalf("invalid correct option in %s/%s", id, q.ID)
			}
		}
	}
	if len(handler.models) == 0 {
		log.Fatal("empty classroom catalog")
	}
	roomsDir := os.Getenv("WAVE2D_ROOMS_DIR")
	if roomsDir == "" && slideDir != "" {
		roomsDir = filepath.Join(slideDir, ".rooms")
	}
	if err := checkPrivateStore(webDir, roomsDir); err != nil {
		log.Fatal("WAVE2D_ROOMS_DIR must be a writable directory outside WAVE2D_WEB_DIR")
	}
	if err := handler.restoreRooms(roomsDir); err != nil {
		log.Fatal(err)
	}
	go handler.sweepRooms()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.Handle("/api/classroom/", handler)
	mux.Handle("/api/slides/", slides)
	provider, err := providerConfig(os.Getenv)
	if err != nil {
		// The lecture store and classroom must remain usable independently
		// of the optional study provider. Validation messages omit values.
		log.Printf("Study provider disabled: %v", err)
		provider = aiProvider{}
	}
	mux.Handle("/api/study/", newStudy(data, handler.peer, provider))
	if webDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(webDir)))
	}
	server := &http.Server{
		Addr:    net.JoinHostPort(env("HOST", "127.0.0.1"), env("PORT", "4318")),
		Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 24 * time.Second, IdleTimeout: apiIdleTimeout, MaxHeaderBytes: 16 << 10,
	}
	log.Printf("Wave2D API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
