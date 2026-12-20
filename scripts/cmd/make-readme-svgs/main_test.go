package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCheckMatchesRepoSVGs(t *testing.T) {
	var stdout, stderr bytes.Buffer
	code := run([]string{"--check"}, &stdout, &stderr)
	if code != 0 {
		t.Fatalf("expected exit 0, got %d\nstdout:\n%s\nstderr:\n%s", code, stdout.String(), stderr.String())
	}
	if !strings.Contains(stdout.String(), "ok: README SVGs and alt texts match make-readme-svgs") {
		t.Fatalf("unexpected stdout: %q", stdout.String())
	}
}

func TestGenerateAndCheckInTempDir(t *testing.T) {
	tmp := t.TempDir()
	for _, info := range languages {
		readme := "![" + info.desc + "](docs/images/" + info.file + ")\n"
		if err := os.WriteFile(filepath.Join(tmp, info.readme), []byte(readme), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	var stdout, stderr bytes.Buffer
	if code := run([]string{"--root", tmp}, &stdout, &stderr); code != 0 {
		t.Fatalf("generate failed: code=%d stderr=%s", code, stderr.String())
	}
	if !strings.Contains(stdout.String(), "wrote docs/images/readme-hero.en.svg") ||
		!strings.Contains(stdout.String(), "wrote docs/images/readme-hero.ja.svg") {
		t.Fatalf("unexpected generate stdout: %q", stdout.String())
	}

	stdout.Reset()
	stderr.Reset()
	if code := run([]string{"--check", "--root", tmp}, &stdout, &stderr); code != 0 {
		t.Fatalf("check after generate failed: code=%d stderr=%s", code, stderr.String())
	}

	// Corrupt one SVG and verify --check fails.
	enPath := filepath.Join(tmp, "docs", "images", "readme-hero.en.svg")
	if err := os.WriteFile(enPath, []byte("<svg/>"), 0o600); err != nil {
		t.Fatal(err)
	}
	stdout.Reset()
	stderr.Reset()
	if code := run([]string{"--check", "--root", tmp}, &stdout, &stderr); code != 1 {
		t.Fatalf("expected exit 1 on out-of-date SVG, got %d", code)
	}
	if !strings.Contains(stderr.String(), "Out of date: docs/images/readme-hero.en.svg") {
		t.Fatalf("unexpected stderr: %q", stderr.String())
	}

	// Corrupt README alt text and verify --check fails.
	if err := os.WriteFile(filepath.Join(tmp, "README.md"), []byte("![wrong](docs/images/readme-hero.en.svg)\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	stdout.Reset()
	stderr.Reset()
	if code := run([]string{"--check", "--root", tmp}, &stdout, &stderr); code != 1 {
		t.Fatalf("expected exit 1 on mismatched alt text, got %d", code)
	}
	if !strings.Contains(stderr.String(), "README.md alt text differs") {
		t.Fatalf("unexpected stderr: %q", stderr.String())
	}
}
