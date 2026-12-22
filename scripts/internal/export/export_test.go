package export

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseArgsValidation(t *testing.T) {
	badCases := []struct {
		name string
		args []string
		want string
	}{
		{"empty", nil, "Usage:"},
		{"help", []string{"--help"}, "Usage:"},
		{"unknown flag", []string{"--nope", "a.json"}, "Unknown argument: --nope"},
		{"scale zero", []string{"--scale", "0", "a.json"}, "--scale must be an integer between 1 and 8"},
		{"scale nine", []string{"--scale=9", "a.json"}, "--scale must be an integer between 1 and 8"},
		{"scale non-int", []string{"--scale", "2x", "a.json"}, "--scale must be an integer between 1 and 8"},
		{"timeout zero", []string{"--timeout", "0", "a.json"}, "--timeout must be an integer between 1 and 3600"},
		{"hidden bad", []string{"--hidden", "fade", "a.json"}, "--hidden must be dim or hide"},
		{"lang bad", []string{"--lang", "fr", "a.json"}, "--lang must be ja or en"},
		{"compare 1 file", []string{"--compare", "a.json"}, "--compare and --gif require at least 2 diagrams"},
		{"gif 1 file", []string{"--gif", "a.json"}, "--compare and --gif require at least 2 diagrams"},
		{"write without route", []string{"--write-json", "a.json"}, "--write-json requires --route"},
		{"both legends", []string{"--legend", "--no-legend", "a.json"}, "--legend and --no-legend cannot be used together"},
	}

	for _, tc := range badCases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := ParseArgs(tc.args)
			if err == nil {
				t.Fatalf("expected error for %v", tc.args)
			}
			if !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("error = %q, want substring %q", err.Error(), tc.want)
			}
		})
	}

	opts, err := ParseArgs([]string{
		"--out", "dist",
		"--scale", "3",
		"--align",
		"--compare",
		"--layers", "flow,auth",
		"--no-base",
		"--hidden", "hide",
		"--route",
		"--write-json",
		"--lang=en",
		"--legend",
		"--timeout", "45",
		"a.json", "b.json",
	})
	if err != nil {
		t.Fatalf("valid ParseArgs failed: %v", err)
	}
	if opts.OutDir != "dist" || opts.Scale != 3 || !opts.Align || !opts.Compare || !opts.LayersSet ||
		opts.Layers != "flow,auth" || !opts.NoBase || opts.Hidden != "hide" || !opts.Route ||
		!opts.WriteJSON || opts.Lang != "en" || opts.LegendMode != "--legend" || opts.TimeoutSec != 45 ||
		len(opts.JSONs) != 2 {
		t.Fatalf("unexpected parsed Options: %+v", opts)
	}
}

func TestRunMissingFileAndDuplicateStem(t *testing.T) {
	tmp := t.TempDir()
	if err := os.WriteFile(filepath.Join(tmp, "go.mod"), []byte("module example.com/test\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(tmp, "index.html"), []byte("<script>__PJPD_DIAGRAM_JSON__</script><script>__PJPD_SAMPLES_JSON__</script>\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	// Create a dummy file to serve as --browser so browser lookup succeeds without a real browser.
	fakeBrowser := filepath.Join(tmp, "fake-browser")
	if err := os.WriteFile(fakeBrowser, []byte("stub"), 0o600); err != nil {
		t.Fatal(err)
	}

	var stdout, stderr bytes.Buffer
	code := Run(context.Background(), []string{"--browser", fakeBrowser, filepath.Join(tmp, "missing.json")}, tmp, false, &stdout, &stderr)
	if code != 1 || !strings.Contains(stderr.String(), "Diagram JSON not found:") {
		t.Fatalf("missing JSON: code=%d stderr=%q", code, stderr.String())
	}

	dir1 := filepath.Join(tmp, "d1")
	dir2 := filepath.Join(tmp, "d2")
	if err := os.MkdirAll(dir1, 0o750); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dir2, 0o750); err != nil {
		t.Fatal(err)
	}
	p1 := filepath.Join(dir1, "same.json")
	p2 := filepath.Join(dir2, "same.json")
	if err := os.WriteFile(p1, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p2, []byte(`{}`), 0o600); err != nil {
		t.Fatal(err)
	}

	stderr.Reset()
	code = Run(context.Background(), []string{"--browser", fakeBrowser, "--out", filepath.Join(tmp, "out"), p1, p2}, tmp, false, &stdout, &stderr)
	if code != 1 || !strings.Contains(stderr.String(), "Duplicate diagram stem with --out would overwrite output: same") {
		t.Fatalf("duplicate stem: code=%d stderr=%q", code, stderr.String())
	}
}
