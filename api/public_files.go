package main

import (
	"net/http"
	"os"
	"strings"
)

// Standalone deployment serves the same static build as nginx. Only public
// paths may leave the process, even if a directory contains old exports.
// os.Root also prevents a symlink inside dist from escaping the static root.
func publicFiles(root *os.Root) http.Handler {
	files := http.FileServerFS(root.FS())
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		path := r.URL.Path
		allowed := path == "/" || path == "/index.html" || path == "/favicon.svg" || path == "/wave2d-config.js" || path == "/course-manifest.json" ||
			(strings.HasPrefix(path, "/assets/") || strings.HasPrefix(path, "/sources/")) && !strings.HasSuffix(path, "/") && !strings.HasSuffix(path, ".map")
		if !allowed || (r.Method != "GET" && r.Method != "HEAD") {
			http.NotFound(w, r)
			return
		}
		files.ServeHTTP(w, r)
	})
}
