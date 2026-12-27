package main

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"testing"
)

func TestFitUploadShrinksLargeJPEG(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 1800, 1200))
	for y := 0; y < 1200; y++ {
		for x := 0; x < 1800; x++ {
			src.Set(x, y, color.RGBA{uint8(x), uint8(y), 80, 255})
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, src, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	out, ext, err := fitUpload(buf.Bytes(), ".jpg")
	if err != nil {
		t.Fatal(err)
	}
	if ext != ".jpg" {
		t.Fatalf("ext %s", ext)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(out))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Width > uploadMaxEdge || cfg.Height > uploadMaxEdge {
		t.Fatalf("still large: %dx%d", cfg.Width, cfg.Height)
	}
	if cfg.Width != uploadMaxEdge {
		t.Fatalf("width %d", cfg.Width)
	}
}

func TestFitUploadKeepsGIF(t *testing.T) {
	raw := []byte("GIF89a-not-a-real-decode")
	out, ext, err := fitUpload(raw, ".gif")
	if err != nil {
		t.Fatal(err)
	}
	if ext != ".gif" || !bytes.Equal(out, raw) {
		t.Fatal("gif changed")
	}
}

func TestParseThumbWidth(t *testing.T) {
	if parseThumbWidth("") != 0 {
		t.Fatal("empty")
	}
	if parseThumbWidth("12") != thumbMinEdge {
		t.Fatal("min")
	}
	if parseThumbWidth("240") != 240 {
		t.Fatal("240")
	}
	if parseThumbWidth("4000") != thumbMaxEdge {
		t.Fatal("max")
	}
}

func TestEnsureThumbWritesSmallerJPEG(t *testing.T) {
	dir := t.TempDir()
	prev := uploadsDir
	uploadsDir = dir
	t.Cleanup(func() { uploadsDir = prev })

	src := image.NewRGBA(image.Rect(0, 0, 640, 480))
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, src, &jpeg.Options{Quality: 85}); err != nil {
		t.Fatal(err)
	}
	name := "abcd1234.jpg"
	if err := os.WriteFile(filepath.Join(dir, name), buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	path, err := ensureThumb(name, 160)
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	cfg, _, err := image.DecodeConfig(f)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Width != 160 {
		t.Fatalf("thumb width %d", cfg.Width)
	}
}
