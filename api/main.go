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

// Never put private questions or unpublished revisions under the static site.
func checkPrivateStore(webDir, slideDir string) error {
	if webDir == "" || slideDir == "" {
		return nil
	}
	if err := os.MkdirAll(slideDir, 0700); err != nil {
		return err
	}
	return checkPrivatePath(webDir, slideDir)
}

func checkPrivatePath(webDir, private string) error {
	if webDir == "" || private == "" {
		return nil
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
	slides, err := resolve(private)
	if err != nil {
		return err
	}
	rel, err := filepath.Rel(web, slides)
	if err != nil {
		return err
	}
	if rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return errors.New("private data must be outside WAVE2D_WEB_DIR")
	}
	return nil
}

func main() {
	cfg, err := parseSettings(os.Getenv("CLASSROOM_ALLOWED_ORIGINS"), os.Getenv("CLASSROOM_TRUSTED_PROXIES"))
	if err != nil {
		log.Fatal(err)
	}
	webDir := os.Getenv("WAVE2D_WEB_DIR")
	catalogPath := env("CLASSROOM_CATALOG", "web/private/classroom-catalog.json")
	if webDir != "" {
		index, err := os.Stat(filepath.Join(webDir, "index.html"))
		if err != nil || !index.Mode().IsRegular() {
			log.Fatalf("Wave2D build not found in %q", webDir)
		}
	}
	for _, private := range []string{catalogPath, os.Getenv("WAVE2D_LEGACY_LESSONS")} {
		if err := checkPrivatePath(webDir, private); err != nil {
			log.Fatal(err)
		}
	}
	file, err := os.ReadFile(catalogPath)
	if err != nil {
		log.Fatal(err)
	}
	var data catalog
	if err := json.Unmarshal(file, &data); err != nil {
		log.Fatal(err)
	}
	if err := cfg.configureAccess(os.Getenv); err != nil {
		log.Fatal(err)
	}
	handler := newClassroom(data, cfg)
	slideDir := os.Getenv("WAVE2D_SLIDES_DIR")
	if err := checkPrivateStore(webDir, slideDir); err != nil {
		log.Fatal(err)
	}
	roomsDir := os.Getenv("WAVE2D_ROOMS_DIR")
	if roomsDir == "" && slideDir != "" {
		roomsDir = filepath.Join(slideDir, ".rooms")
	}
	if err := checkPrivateStore(webDir, roomsDir); err != nil {
		log.Fatal("WAVE2D_ROOMS_DIR must be a writable directory outside WAVE2D_WEB_DIR")
	}
	if len(os.Args) > 1 && os.Args[1] == "media-copy" {
		if len(os.Args) != 3 {
			log.Fatal("usage: classroom media-copy local|s3")
		}
		n, err := migrateMedia(slideDir, roomsDir, os.Args[2])
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("Checked %d image(s) at destination %s", n, os.Args[2])
		return
	}
	slides, err := openSlides(slideDir, data, handler)
	if err != nil {
		log.Fatal(err)
	}
	slides.media.store, err = configuredMedia(slideDir)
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
	if err := handler.restoreRooms(roomsDir); err != nil {
		log.Fatal(err)
	}
	go handler.sweepRooms()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /ready", mediaReadiness(slides.media.store, slideDir, roomsDir))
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
	host := env("HOST", "127.0.0.1")
	demo := handler.standaloneDemo(webDir, host)
	if webDir != "" {
		root, err := os.OpenRoot(webDir)
		if err != nil {
			log.Fatal(err)
		}
		defer root.Close()
		mux.Handle("/", publicFiles(root))
	}
	server := &http.Server{
		Addr:    net.JoinHostPort(host, env("PORT", "4318")),
		Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 24 * time.Second,
		WriteTimeout: 35 * time.Second, IdleTimeout: apiIdleTimeout, MaxHeaderBytes: 16 << 10,
	}
	listener, err := net.Listen("tcp", server.Addr)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("Wave2D API listening on %s", listener.Addr())
	if demo {
		_, port, _ := net.SplitHostPort(listener.Addr().String())
		handler.directLAN = host == "0.0.0.0"
		handler.announceDemo(host, port)
	}
	log.Fatal(server.Serve(listener))
}
