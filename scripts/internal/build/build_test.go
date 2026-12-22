package build

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func setupSyntheticRepo(t *testing.T, tpl string, examples map[string]string) string {
	t.Helper()
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "go.mod"), []byte("module example.com/test\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "index.html"), []byte(tpl), 0o600); err != nil {
		t.Fatal(err)
	}
	if examples != nil {
		exDir := filepath.Join(root, "examples")
		if err := os.MkdirAll(exDir, 0o750); err != nil {
			t.Fatal(err)
		}
		for name, content := range examples {
			if err := os.WriteFile(filepath.Join(exDir, name), []byte(content), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	return root
}

func TestBuildStripsBOMAndCRLFAndEscapesAngles(t *testing.T) {
	tpl := "<!doctype html>\n<script id=\"diagram-data\">__PJPD_DIAGRAM_JSON__</script>\n<script id=\"sample-data\">__PJPD_SAMPLES_JSON__</script>\n</html>\r\n"
	examples := map[string]string{
		"webapp.json":       `{"id":"w","note":"</script>"}` + "\n",
		"webapp.ja.json":    `{"id":"w-ja"}` + "\n",
		"webapp-after.json": "\xef\xbb\xbf" + `{"id":"wa","note":"<!--"}` + "\r\n",
		"empty.json":        "   \r\n",
		"bad name.json":     `{"id":"skip"}`,
	}
	root := setupSyntheticRepo(t, tpl, examples)

	crlfPath := filepath.Join(root, "crlf.json")
	bomPath := filepath.Join(root, "bom.json")
	if err := os.WriteFile(crlfPath, []byte(`{"id":"d","html":"<script>x</script>"}`+"\r\n\r\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(bomPath, []byte("\xef\xbb\xbf"+`{"id":"d","html":"<script>x</script>"}`+"\r\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	out1 := filepath.Join(root, "crlf.html")
	out2 := filepath.Join(root, "bom.html")
	var stdout, stderr bytes.Buffer
	if code := Run([]string{crlfPath, out1}, root, &stdout, &stderr); code != 0 {
		t.Fatalf("Run crlf failed (%d): %s", code, stderr.String())
	}
	if strings.TrimSpace(stdout.String()) != out1 {
		t.Fatalf("stdout = %q, want %q", stdout.String(), out1)
	}
	stdout.Reset()
	if code := Run([]string{bomPath}, root, &stdout, &stderr); code != 0 {
		t.Fatalf("Run bom default out failed (%d): %s", code, stderr.String())
	}
	if strings.TrimSpace(stdout.String()) != out2 {
		t.Fatalf("default outPath = %q, want %q", stdout.String(), out2)
	}

	b1, err := os.ReadFile(out1)
	if err != nil {
		t.Fatal(err)
	}
	b2, err := os.ReadFile(out2)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(b1, b2) {
		t.Fatalf("BOM and CRLF outputs differ:\n%s\nvs\n%s", b1, b2)
	}

	// Note byte order: "webapp-after.json" ('-' = 0x2d) < "webapp.ja.json" (".ja") < "webapp.json" (".js").
	want := "<!doctype html>\n" +
		`<script id="diagram-data">{"id":"d","html":"\u003cscript>x\u003c/script>"}</script>` + "\n" +
		`<script id="sample-data">{"webapp-after":{"id":"wa","note":"\u003c!--"},"webapp.ja":{"id":"w-ja"},"webapp":{"id":"w","note":"\u003c/script>"}}</script>` + "\n" +
		"</html>\n"
	if string(b1) != want {
		t.Fatalf("unexpected built HTML:\ngot:\n%s\nwant:\n%s", b1, want)
	}
}

func TestBuildValidationAndErrors(t *testing.T) {
	goodTpl := "<script>__PJPD_DIAGRAM_JSON__</script><script>__PJPD_SAMPLES_JSON__</script>"
	root := setupSyntheticRepo(t, goodTpl, nil)

	var stdout, stderr bytes.Buffer
	// Usage errors -> exit 2
	for _, args := range [][]string{{}, {"-h"}, {"--help"}, {"a.json", "b.html", "extra"}} {
		stderr.Reset()
		if code := Run(args, root, &stdout, &stderr); code != 2 {
			t.Fatalf("args %v: got code %d, want 2", args, code)
		}
	}

	// Missing JSON -> exit 1
	stderr.Reset()
	if code := Run([]string{filepath.Join(root, "missing.json")}, root, &stdout, &stderr); code != 1 {
		t.Fatalf("missing JSON: got code %d, want 1", code)
	}

	// Empty JSON -> exit 1
	emptyJSON := filepath.Join(root, "empty.json")
	if err := os.WriteFile(emptyJSON, []byte("\xef\xbb\xbf  \r\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	stderr.Reset()
	if code := Run([]string{emptyJSON}, root, &stdout, &stderr); code != 1 {
		t.Fatalf("empty JSON: got code %d, want 1", code)
	}

	// Bad templates -> exit 1
	validJSON := filepath.Join(root, "ok.json")
	if err := os.WriteFile(validJSON, []byte(`{"id":"ok"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	badTpls := []string{
		"no placeholders",
		"__PJPD_DIAGRAM_JSON__ and __PJPD_DIAGRAM_JSON__ and __PJPD_SAMPLES_JSON__",
		"__PJPD_SAMPLES_JSON__ before __PJPD_DIAGRAM_JSON__",
		"__PJPD_DIAGRAM_JSON__ and two __PJPD_SAMPLES_JSON__ __PJPD_SAMPLES_JSON__",
	}
	for _, bt := range badTpls {
		badRoot := setupSyntheticRepo(t, bt, nil)
		if _, err := Build(badRoot, validJSON, filepath.Join(badRoot, "out.html")); err == nil {
			t.Fatalf("expected error for template %q", bt)
		}
	}
}
