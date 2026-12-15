package main

import (
	"context"
	"log"
	"net/http"
	"net/netip"
	"os"
	"sync"
	"time"
)

// Check the two stores independently of liveness. A process may still serve
// lectures on a full disk, but must not pass a deployment readiness check.
func probeStore(dir string) error {
	if dir == "" {
		return nil
	} // memory-only server
	f, err := os.CreateTemp(dir, ".ready-*")
	if err != nil {
		return err
	}
	_, err = f.WriteString("wave2d\n")
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if e := os.Remove(f.Name()); err == nil {
		err = e
	}
	return err
}

func storeReadiness(dirs ...string) http.HandlerFunc { return mediaReadiness(nil, dirs...) }
func mediaReadiness(media mediaStore, dirs ...string) http.HandlerFunc {
	var mu sync.Mutex
	var until time.Time
	var ready bool
	return func(w http.ResponseWriter, r *http.Request) {
		peer, err := netip.ParseAddrPort(r.RemoteAddr)
		if err != nil || !peer.Addr().Unmap().IsLoopback() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		mu.Lock()
		defer mu.Unlock()
		if time.Now().After(until) {
			ready = true
			for _, dir := range dirs {
				if err := probeStore(dir); err != nil {
					log.Printf("Storage is not writable: %v", err)
					ready = false
				}
			}
			if bucket, ok := media.(*bucketMedia); ok && ready {
				ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
				err := bucket.probe(ctx)
				cancel()
				if err != nil {
					log.Printf("Media storage unavailable: %v", err)
					ready = false
				}
			}
			if ready {
				until = time.Now().Add(20 * time.Second)
			} else {
				until = time.Now().Add(3 * time.Second)
			}
		}
		if !ready {
			http.Error(w, "storage unavailable", http.StatusServiceUnavailable)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
