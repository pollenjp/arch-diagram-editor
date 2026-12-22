// Package pngcmp compares pixels in a rectangular region of two PNG images.
package pngcmp

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"strconv"
)

type rgb struct {
	r, g, b uint8
}

func readPNG(path string) (image.Image, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	img, err := png.Decode(f)
	if err != nil {
		return nil, fmt.Errorf("failed to decode PNG %s: %w", path, err)
	}
	return img, nil
}

func pixelRGB(img image.Image, x, y int) rgb {
	switch p := img.(type) {
	case *image.NRGBA:
		c := p.NRGBAAt(x, y)
		return rgb{c.R, c.G, c.B}
	case *image.RGBA:
		c := p.RGBAAt(x, y)
		return rgb{c.R, c.G, c.B}
	default:
		c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
		return rgb{c.R, c.G, c.B}
	}
}

func extractRegion(img image.Image, x, y, w, h int) ([]rgb, error) {
	bounds := img.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	if x < 0 || y < 0 || w < 0 || h < 0 || x+w > width || y+h > height {
		return nil, fmt.Errorf("region %d,%d,%d,%d is outside image bounds (%dx%d)", x, y, w, h, width, height)
	}
	ox, oy := bounds.Min.X, bounds.Min.Y
	pixels := make([]rgb, 0, w*h)
	for yy := y; yy < y+h; yy++ {
		for xx := x; xx < x+w; xx++ {
			pixels = append(pixels, pixelRGB(img, ox+xx, oy+yy))
		}
	}
	return pixels, nil
}

// CompareRegion compares RGB values of two PNG images inside (x, y, w, h) and returns
// the number of differing pixels and the number of non-white ("inked") pixels in pathA.
func CompareRegion(pathA, pathB string, x, y, w, h int) (int, int, error) {
	imgA, err := readPNG(pathA)
	if err != nil {
		return 0, 0, err
	}
	imgB, err := readPNG(pathB)
	if err != nil {
		return 0, 0, err
	}
	regA, err := extractRegion(imgA, x, y, w, h)
	if err != nil {
		return 0, 0, err
	}
	regB, err := extractRegion(imgB, x, y, w, h)
	if err != nil {
		return 0, 0, err
	}

	white := rgb{255, 255, 255}
	inked := 0
	diffs := 0
	for i := range regA {
		if regA[i] != white {
			inked++
		}
		if regA[i] != regB[i] {
			diffs++
		}
	}
	return diffs, inked, nil
}

// Run executes the CLI entrypoint for `go tool pngcmp`.
func Run(args []string, stdout, stderr io.Writer) int {
	if len(args) != 6 {
		_, _ = fmt.Fprintln(stderr, "Usage: pngcmp <a>.png <b>.png <x> <y> <w> <h>")
		return 2
	}
	vals := make([]int, 4)
	for i, s := range args[2:6] {
		v, err := strconv.Atoi(s)
		if err != nil {
			_, _ = fmt.Fprintln(stderr, err)
			return 2
		}
		vals[i] = v
	}

	diffs, inked, err := CompareRegion(args[0], args[1], vals[0], vals[1], vals[2], vals[3])
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 2
	}
	if diffs == 0 {
		_, _ = fmt.Fprintln(stdout, "same")
	} else {
		_, _ = fmt.Fprintf(stdout, "differ (%d px)\n", diffs)
	}
	_, _ = fmt.Fprintf(stdout, "inked %d\n", inked)
	if diffs == 0 {
		return 0
	}
	return 1
}
