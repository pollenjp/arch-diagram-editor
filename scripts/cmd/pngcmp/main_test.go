package main

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeTestPNG(t *testing.T, path string, img image.Image) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, img); err != nil {
		_ = f.Close()
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
}

func TestPngcmpSameDifferAndErrors(t *testing.T) {
	tmp := t.TempDir()
	imgA := image.NewNRGBA(image.Rect(0, 0, 10, 10))
	imgB := image.NewNRGBA(image.Rect(0, 0, 10, 10))
	white := color.NRGBA{R: 255, G: 255, B: 255, A: 255}
	blue := color.NRGBA{R: 37, G: 99, B: 235, A: 255}
	red := color.NRGBA{R: 220, G: 38, B: 38, A: 128}
	for y := range 10 {
		for x := range 10 {
			imgA.SetNRGBA(x, y, white)
			imgB.SetNRGBA(x, y, white)
		}
	}
	// Put 3 non-white pixels inside region (2, 2, 4, 4).
	imgA.SetNRGBA(2, 2, blue)
	imgA.SetNRGBA(3, 3, blue)
	imgA.SetNRGBA(4, 4, red)
	imgB.SetNRGBA(2, 2, blue)
	imgB.SetNRGBA(3, 3, blue)
	imgB.SetNRGBA(4, 4, red)
	// Put a different pixel outside the region, and another translucent pixel with same RGB but different alpha.
	imgB.SetNRGBA(0, 0, red)
	imgB.SetNRGBA(4, 4, color.NRGBA{R: 220, G: 38, B: 38, A: 64})

	pathA := filepath.Join(tmp, "a.png")
	pathB := filepath.Join(tmp, "b.png")
	writeTestPNG(t, pathA, imgA)
	writeTestPNG(t, pathB, imgB)

	var stdout, stderr bytes.Buffer
	code := run([]string{pathA, pathB, "2", "2", "4", "4"}, &stdout, &stderr)
	if code != 0 {
		t.Fatalf("same region: code=%d stdout=%q stderr=%q", code, stdout.String(), stderr.String())
	}
	if stdout.String() != "same\ninked 3\n" {
		t.Fatalf("unexpected stdout: %q", stdout.String())
	}

	// Compare full image where (0,0) differs -> 1 px diff.
	stdout.Reset()
	stderr.Reset()
	code = run([]string{pathA, pathB, "0", "0", "10", "10"}, &stdout, &stderr)
	if code != 1 {
		t.Fatalf("differ region: code=%d stdout=%q stderr=%q", code, stdout.String(), stderr.String())
	}
	if stdout.String() != "differ (1 px)\ninked 3\n" {
		t.Fatalf("unexpected stdout: %q", stdout.String())
	}

	// Out of bounds -> exit 2.
	stdout.Reset()
	stderr.Reset()
	code = run([]string{pathA, pathB, "8", "8", "5", "5"}, &stdout, &stderr)
	if code != 2 {
		t.Fatalf("out of bounds: expected exit 2, got %d", code)
	}
	if !strings.Contains(stderr.String(), "outside image bounds") {
		t.Fatalf("unexpected stderr: %q", stderr.String())
	}

	// Bad argument count -> exit 2.
	stdout.Reset()
	stderr.Reset()
	code = run([]string{pathA, pathB}, &stdout, &stderr)
	if code != 2 {
		t.Fatalf("bad argc: expected exit 2, got %d", code)
	}
}
