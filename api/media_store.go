package main

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
)

// Only immutable, content-addressed binaries use this interface. Revision
// numbers, transactions, ownership and room snapshots stay on the private volume.
type mediaStore interface {
	get(context.Context, string) ([]byte, error)
	put(context.Context, string, []byte, string) error
	size(context.Context, string) (int64, error)
	walk(context.Context, func(string) error) error
}

var damagedMedia = errors.New("media checksum or length mismatch")

func checkedBytes(r io.Reader, id string, size int64) ([]byte, error) {
	if size <= 0 || size > maxImageBytes {
		return nil, damagedMedia
	}
	b := make([]byte, int(size))
	if _, err := io.ReadFull(r, b); err != nil {
		return nil, err
	}
	if n, err := r.Read(make([]byte, 1)); n != 0 || err != io.EOF || imageDigest(b) != id {
		return nil, damagedMedia
	}
	return b, nil
}

type localMedia struct{ dir string }

func (m localMedia) get(_ context.Context, id string) ([]byte, error) {
	if !imageKey.MatchString(id) {
		return nil, fs.ErrInvalid
	}
	f, err := os.Open(filepath.Join(m.dir, id))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	return checkedBytes(f, id, info.Size())
}
func (m localMedia) size(_ context.Context, id string) (int64, error) {
	if !imageKey.MatchString(id) {
		return 0, fs.ErrInvalid
	}
	info, err := os.Lstat(filepath.Join(m.dir, id))
	if err != nil {
		return 0, err
	}
	if !info.Mode().IsRegular() {
		return 0, damagedMedia
	}
	return info.Size(), nil
}
func (m localMedia) put(_ context.Context, id string, b []byte, _ string) error {
	if !imageKey.MatchString(id) || id != imageDigest(b) {
		return fs.ErrInvalid
	}
	if err := os.MkdirAll(m.dir, 0700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(m.dir, ".incoming-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err = tmp.Write(b); err == nil {
		err = tmp.Sync()
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	if err = os.Rename(tmp.Name(), filepath.Join(m.dir, id)); err != nil {
		return err
	}
	dir, err := os.Open(m.dir)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}
func (m localMedia) walk(ctx context.Context, visit func(string) error) error {
	files, err := os.ReadDir(m.dir)
	if errors.Is(err, fs.ErrNotExist) {
		// Fresh installations create .media on the first upload.
		_, err = os.Stat(filepath.Dir(m.dir))
		return err
	}
	if err != nil {
		return err
	}
	for _, f := range files {
		if err := ctx.Err(); err != nil {
			return err
		}
		if f.Type().IsRegular() && imageKey.MatchString(f.Name()) {
			if err := visit(f.Name()); err != nil {
				return err
			}
		}
	}
	return nil
}

func mediaMIME(b []byte) string {
	mime := http.DetectContentType(b)
	for _, v := range imageTypes {
		if mime == v {
			return v
		}
	}
	return ""
}
