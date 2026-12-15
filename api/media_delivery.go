package main

import (
	"context"
	"sync"
	"time"
)

// A full classroom can ask for the same object at once. Share the verified
// bytes, never the access decision. Migration and integrity checks always
// bypass this window and read directly from the bucket.
const (
	deliveryBudget = 2 * maxImageBytes
	deliveryTTL    = 15 * time.Second
)

type delivery struct {
	ready chan struct{}
	data  []byte
	err   error
}
type recentImage struct {
	id      string
	data    []byte
	expires time.Time
}
type imageWindow struct {
	mu      sync.Mutex
	pending map[string]*delivery
	recent  []recentImage
}

// Called with the lock held. Evict old entries by completion order. Clearing
// references matters because a single GIF can be several megabytes.
func (w *imageWindow) remember(id string, data []byte, now time.Time) {
	keep, total := len(w.recent), len(data)
	for keep > 0 && len(w.recent)-keep < maxDeckImages-1 {
		item := w.recent[keep-1]
		total += len(item.data)
		if total > deliveryBudget || !now.Before(item.expires) {
			break
		}
		keep--
	}
	clear(w.recent[:keep])
	w.recent = append(w.recent[keep:], recentImage{id, data, now.Add(deliveryTTL)})
}

func (m *bucketMedia) deliver(ctx context.Context, id string) ([]byte, error) {
	w := &m.window
	for {
		w.mu.Lock()
		for _, v := range w.recent {
			if v.id == id && time.Now().Before(v.expires) {
				w.mu.Unlock()
				return v.data, nil
			}
		}
		if first := w.pending[id]; first != nil {
			w.mu.Unlock()
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-first.ready:
				if first.err == context.Canceled && ctx.Err() == nil {
					continue
				}
				return first.data, first.err
			}
		}
		if w.pending == nil {
			w.pending = make(map[string]*delivery)
		}
		call := &delivery{ready: make(chan struct{})}
		w.pending[id] = call
		w.mu.Unlock()

		call.data, call.err = m.get(ctx, id)
		w.mu.Lock()
		delete(w.pending, id)
		if call.err == nil {
			w.remember(id, call.data, time.Now())
		} else if ctx.Err() != nil {
			// If the first browser left, the remaining readers can elect a new one.
			call.err = ctx.Err()
		}
		close(call.ready)
		w.mu.Unlock()
		return call.data, call.err
	}
}
