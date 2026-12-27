package main

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"

	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	uploadMaxEdge = 1024
	uploadMaxPixels = 40_000_000
	thumbMinEdge  = 64
	thumbMaxEdge  = 1024
)

// fitUpload shrinks a stored photo so phones and tablets never decode a
// multi-megapixel original for a card tile. GIFs stay as uploaded.
func fitUpload(data []byte, ext string) ([]byte, string, error) {
	if ext == ".gif" || len(data) == 0 {
		return data, ext, nil
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return data, ext, nil
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width*cfg.Height > uploadMaxPixels {
		return nil, "", fmt.Errorf("image too large")
	}
	if cfg.Width <= uploadMaxEdge && cfg.Height <= uploadMaxEdge {
		return data, ext, nil
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return data, ext, nil
	}
	fitted := resizeToMax(img, uploadMaxEdge)
	var out bytes.Buffer
	if err := jpeg.Encode(&out, fitted, &jpeg.Options{Quality: 82}); err != nil {
		return data, ext, nil
	}
	if out.Len() == 0 {
		return data, ext, nil
	}
	return out.Bytes(), ".jpg", nil
}

func resizeToMax(src image.Image, maxEdge int) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	if w <= maxEdge && h <= maxEdge {
		return src
	}
	if w >= h {
		h = h * maxEdge / w
		w = maxEdge
	} else {
		w = w * maxEdge / h
		h = maxEdge
	}
	if w < 1 {
		w = 1
	}
	if h < 1 {
		h = 1
	}
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	draw.ApproxBiLinear.Scale(dst, dst.Bounds(), src, b, draw.Src, nil)
	return dst
}

func parseThumbWidth(raw string) int {
	n, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || n <= 0 {
		return 0
	}
	if n < thumbMinEdge {
		return thumbMinEdge
	}
	if n > thumbMaxEdge {
		return thumbMaxEdge
	}
	return n
}

func thumbCachePath(name string, width int) string {
	base := strings.TrimSuffix(name, filepath.Ext(name))
	return filepath.Join(uploadsDir, fmt.Sprintf("%s.w%d.jpg", base, width))
}

func ensureThumb(name string, width int) (string, error) {
	cached := thumbCachePath(name, width)
	if st, err := os.Stat(cached); err == nil && st.Size() > 0 {
		return cached, nil
	}
	srcPath := filepath.Join(uploadsDir, name)
	f, err := os.Open(srcPath)
	if err != nil {
		return "", err
	}
	defer f.Close()
	img, _, err := image.Decode(f)
	if err != nil {
		return "", err
	}
	fitted := resizeToMax(img, width)
	tmp := cached + ".tmp"
	out, err := os.Create(tmp)
	if err != nil {
		return "", err
	}
	encErr := jpeg.Encode(out, fitted, &jpeg.Options{Quality: 78})
	closeErr := out.Close()
	if encErr != nil {
		_ = os.Remove(tmp)
		return "", encErr
	}
	if closeErr != nil {
		_ = os.Remove(tmp)
		return "", closeErr
	}
	if err := os.Rename(tmp, cached); err != nil {
		_ = os.Remove(tmp)
		return "", err
	}
	return cached, nil
}
