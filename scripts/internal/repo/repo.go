// Package repo provides repository root discovery and cross-platform file URL formatting
// for pJPD CLI and test tools.
package repo

import (
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// FindRoot walks up from the current working directory until it locates the
// repository root containing both go.mod and index.html.
func FindRoot() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	return FindRootFrom(dir)
}

// FindRootFrom walks up from startDir until it locates a directory containing
// both go.mod and index.html.
func FindRootFrom(startDir string) (string, error) {
	dir, err := filepath.Abs(startDir)
	if err != nil {
		return "", err
	}
	for {
		if isRegularFile(filepath.Join(dir, "go.mod")) && isRegularFile(filepath.Join(dir, "index.html")) {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", errors.New("could not locate repository root (go.mod and index.html not found)")
		}
		dir = parent
	}
}

func isRegularFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

// FileURL converts an absolute local file path into a properly escaped file:// URL
// suitable for Chromium/Edge on the current OS.
func FileURL(absPath string) string {
	return FileURLForOS(absPath, runtime.GOOS)
}

// FileURLForOS formats an absolute file path for the specified GOOS ("windows" or Unix).
func FileURLForOS(absPath, goos string) string {
	if goos == "windows" {
		slashed := strings.ReplaceAll(absPath, `\`, "/")
		if strings.HasPrefix(slashed, "//") {
			rest := strings.TrimPrefix(slashed, "//")
			host, pathPart, found := strings.Cut(rest, "/")
			if found {
				return (&url.URL{Scheme: "file", Host: host, Path: "/" + pathPart}).String()
			}
			return (&url.URL{Scheme: "file", Host: host, Path: "/"}).String()
		}
		if !strings.HasPrefix(slashed, "/") {
			slashed = "/" + slashed
		}
		return (&url.URL{Scheme: "file", Path: slashed}).String()
	}
	return (&url.URL{Scheme: "file", Path: absPath}).String()
}
