package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"image"
	"image/gif"
	_ "image/jpeg"
	_ "image/png"
	"regexp"

	_ "golang.org/x/image/webp"
)

const (
	maxImageBytes  = 8 << 20
	maxDeckImages  = 64
	maxDeckMedia   = 64 << 20
	maxImagePixels = 9_000_000
	maxGIFPixels   = 40_000_000
	maxGIFFrames   = 256
)

var imageKey = regexp.MustCompile(`^[0-9a-f]{64}$`)
var imageTypes = map[string]string{"jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp"}

func imageDigest(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// DecodeConfig bounds a single canvas. GIF may contain many image descriptors
// and smaller patches, so bound their total cost before DecodeAll allocates.
func gifBudget(b []byte) bool {
	if len(b) < 13 {
		return false
	}
	u16 := func(p []byte) int64 { return int64(binary.LittleEndian.Uint16(p)) }
	width, height := u16(b[6:]), u16(b[8:])
	table := func(flags byte) int {
		if flags&0x80 == 0 {
			return 0
		}
		return 3 * (2 << (flags & 7))
	}
	i := 13 + table(b[10])
	frames := 0
	var pixels int64
	for i < len(b) {
		kind := b[i]
		i++
		switch kind {
		case 0x3b:
			return frames > 0 && i == len(b)
		case 0x21:
			i++ // extension label
		case 0x2c:
			if len(b)-i < 10 {
				return false
			}
			x, y := u16(b[i:]), u16(b[i+2:])
			w, h := u16(b[i+4:]), u16(b[i+6:])
			frames++
			pixels += w * h
			if w == 0 || h == 0 || x+w > width || y+h > height || frames > maxGIFFrames || pixels > maxGIFPixels {
				return false
			}
			i += 9 + table(b[i+8]) + 1 // descriptor, optional palette, LZW code size
		default:
			return false
		}
		for {
			if i >= len(b) {
				return false
			}
			n := int(b[i])
			i++
			if n == 0 {
				break
			}
			i += n
		}
	}
	return false
}

// Go's static PNG decoder ignores APNG control chunks. Browsers can play
// them, bypassing our animation budget, so animations must use GIF.
func staticPNG(b []byte) bool {
	for i := 8; i+12 <= len(b); {
		length := binary.BigEndian.Uint32(b[i:])
		if uint64(length) > uint64(len(b)-i-12) {
			return false
		}
		switch string(b[i+4 : i+8]) {
		case "acTL":
			return false
		case "IEND":
			return length == 0 && i+12 == len(b)
		}
		i += 12 + int(length)
	}
	return false
}

// A bounded decoder is shared by HTTP uploads and the storage migration tool.
// File names, extensions and browser MIME types have no authority.
func inspectImage(b []byte) (string, error) {
	bad := apiError{415, "Нужен корректный файл PNG, JPEG, GIF или WebP."}
	if len(b) > maxImageBytes {
		return "", apiError{413, "Изображение больше 8 МиБ."}
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || imageTypes[format] == "" {
		return "", bad
	}
	if cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 8192 || cfg.Height > 8192 || int64(cfg.Width)*int64(cfg.Height) > maxImagePixels {
		return "", apiError{413, "Изображение больше 9 мегапикселей или длиннее 8192 пикселей."}
	}
	if format == "png" && !staticPNG(b) {
		return "", apiError{415, "Проверьте PNG. Для анимации используйте GIF."}
	}
	if format == "gif" {
		if !gifBudget(b) {
			return "", apiError{415, "Проверьте GIF. Допустимо до 256 кадров и 40 млн пикселей суммарно."}
		}
		if _, err := gif.DecodeAll(bytes.NewReader(b)); err != nil {
			return "", bad
		}
	} else {
		im, kind, err := image.Decode(bytes.NewReader(b))
		if err != nil || kind != format || im.Bounds().Dx() != cfg.Width || im.Bounds().Dy() != cfg.Height {
			return "", bad
		}
	}
	return imageTypes[format], nil
}
