package main

import (
	"encoding/json"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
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
	handler := newClassroom(data, cfg)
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
	mux := http.NewServeMux()
	mux.Handle("/api/classroom/", handler)
	mux.Handle("/api/study/", newStudy(data, handler.peer,
		os.Getenv("OPENROUTER_API_KEY"), os.Getenv("OPENROUTER_MODEL"), openRouterEndpoint))
	if webDir != "" {
		mux.Handle("/", http.FileServer(http.Dir(webDir)))
	}
	server := &http.Server{
		Addr:    net.JoinHostPort(env("HOST", "127.0.0.1"), env("PORT", "4318")),
		Handler: mux, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 24 * time.Second, IdleTimeout: 30 * time.Second, MaxHeaderBytes: 16 << 10,
	}
	log.Printf("Wave2D API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
