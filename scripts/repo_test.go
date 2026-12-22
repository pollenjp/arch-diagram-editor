// Package scripts_test verifies PowerShell script encoding (UTF-8 BOM),
// examples/*.json validity and "editor" header metadata, index.html placeholders,
// GitHub Pages workflow stamping, GitHub link attributes, and theme switcher markup.
package scripts_test

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"
)

func repoRoot(t *testing.T) string {
	t.Helper()
	// go test runs with cwd = package directory (scripts/).
	root, err := filepath.Abs("..")
	if err != nil {
		t.Fatalf("resolve repo root: %v", err)
	}
	return root
}

func parseEditorFromIndex(t *testing.T, root string) (map[string]string, []string) {
	t.Helper()
	htmlBytes, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		t.Fatalf("read index.html: %v", err)
	}
	editorRe := regexp.MustCompile(`(?m)^const EDITOR=Object\.freeze\(\{(.*)\}\);$`)
	m := editorRe.FindSubmatch(htmlBytes)
	if m == nil {
		t.Fatal("index.html must define const EDITOR=Object.freeze({...}); on one line")
	}
	fieldRe := regexp.MustCompile(`(\w+):'([^']*)'`)
	matches := fieldRe.FindAllSubmatch(m[1], -1)
	editor := make(map[string]string, len(matches))
	keys := make([]string, 0, len(matches))
	for _, fm := range matches {
		k := string(fm[1])
		v := string(fm[2])
		editor[k] = v
		keys = append(keys, k)
	}
	return editor, keys
}

func TestPS1FilesHaveUTF8BOM(t *testing.T) {
	root := repoRoot(t)
	files, err := filepath.Glob(filepath.Join(root, "scripts", "*.ps1"))
	if err != nil {
		t.Fatalf("glob scripts/*.ps1: %v", err)
	}
	slices.Sort(files)
	if len(files) == 0 {
		t.Fatal("No scripts/*.ps1 files found")
	}
	bom := []byte{0xef, 0xbb, 0xbf}
	for _, f := range files {
		name := filepath.Base(f)
		t.Run(name, func(t *testing.T) {
			data, err := os.ReadFile(f)
			if err != nil {
				t.Fatalf("read %s: %v", name, err)
			}
			if !bytes.HasPrefix(data, bom) {
				t.Fatalf("%s is missing UTF-8 BOM (EF BB BF)", name)
			}
			if !utf8.Valid(data[3:]) {
				t.Fatalf("%s contains invalid UTF-8 after BOM", name)
			}
		})
	}
}

func TestExamplesAreValidJSON(t *testing.T) {
	root := repoRoot(t)
	files, err := filepath.Glob(filepath.Join(root, "examples", "*.json"))
	if err != nil {
		t.Fatalf("glob examples/*.json: %v", err)
	}
	slices.Sort(files)
	if len(files) < 5 {
		t.Fatalf("Expected at least 5 example JSON files, got %d", len(files))
	}
	stemRe := regexp.MustCompile(`^[A-Za-z0-9._-]+$`)
	for _, f := range files {
		name := filepath.Base(f)
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatalf("read %s: %v", name, err)
			}
			var data map[string]any
			if err := json.Unmarshal(raw, &data); err != nil {
				t.Fatalf("invalid JSON in %s: %v", name, err)
			}
			nodes, ok := data["nodes"].([]any)
			if !ok || len(nodes) == 0 {
				t.Fatalf("%s must have a non-empty nodes list", name)
			}
			stem := strings.TrimSuffix(name, ".json")
			if !stemRe.MatchString(stem) {
				t.Fatalf("%s stem %q does not match ^[A-Za-z0-9._-]+$", name, stem)
			}
		})
	}
}

func firstJSONObjectKey(raw []byte) (string, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	tok, err := dec.Token()
	if err != nil {
		return "", err
	}
	if d, ok := tok.(json.Delim); !ok || d != '{' {
		return "", os.ErrInvalid
	}
	if !dec.More() {
		return "", nil
	}
	keyTok, err := dec.Token()
	if err != nil {
		return "", err
	}
	key, _ := keyTok.(string)
	return key, nil
}

func TestExamplesStartWithEditor(t *testing.T) {
	root := repoRoot(t)
	editor, keys := parseEditorFromIndex(t, root)
	wantKeys := []string{"name", "url", "license"}
	if !slices.Equal(keys, wantKeys) {
		t.Fatalf("EDITOR keys = %v, want %v", keys, wantKeys)
	}
	licBytes, err := os.ReadFile(filepath.Join(root, "LICENSE"))
	if err != nil {
		t.Fatalf("read LICENSE: %v", err)
	}
	licFirstLine := strings.SplitN(strings.ReplaceAll(string(licBytes), "\r\n", "\n"), "\n", 2)[0]
	wantLic := editor["license"] + " License"
	if licFirstLine != wantLic {
		t.Fatalf("LICENSE first line = %q, want %q", licFirstLine, wantLic)
	}

	wantEditor := make(map[string]any, len(editor))
	for k, v := range editor {
		wantEditor[k] = v
	}

	files, err := filepath.Glob(filepath.Join(root, "examples", "*.json"))
	if err != nil {
		t.Fatalf("glob examples/*.json: %v", err)
	}
	slices.Sort(files)
	for _, f := range files {
		name := filepath.Base(f)
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatalf("read %s: %v", name, err)
			}
			firstKey, err := firstJSONObjectKey(raw)
			if err != nil {
				t.Fatalf("parse first key of %s: %v", name, err)
			}
			if firstKey != "editor" {
				t.Fatalf("first key of %s = %q, want \"editor\"", name, firstKey)
			}
			var data map[string]any
			if err := json.Unmarshal(raw, &data); err != nil {
				t.Fatalf("unmarshal %s: %v", name, err)
			}
			if !reflect.DeepEqual(data["editor"], wantEditor) {
				t.Fatalf("%s editor = %#v, want %#v", name, data["editor"], wantEditor)
			}
		})
	}
}

func TestIndexPlaceholders(t *testing.T) {
	root := repoRoot(t)
	htmlBytes, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		t.Fatalf("read index.html: %v", err)
	}
	html := string(htmlBytes)
	for _, mark := range []string{"__PJPD_DIAGRAM_JSON__", "__PJPD_SAMPLES_JSON__", "__PJPD_SAMPLES_SRC__"} {
		t.Run(mark, func(t *testing.T) {
			if got := strings.Count(html, mark); got != 1 {
				t.Fatalf("index.html must hold %s exactly once, got %d", mark, got)
			}
		})
	}
	if strings.Index(html, "__PJPD_DIAGRAM_JSON__") >= strings.Index(html, "__PJPD_SAMPLES_JSON__") {
		t.Fatal("__PJPD_DIAGRAM_JSON__ must precede __PJPD_SAMPLES_JSON__")
	}
}

func TestComparePlaceholder(t *testing.T) {
	root := repoRoot(t)
	htmlBytes, err := os.ReadFile(filepath.Join(root, "assets", "compare.html"))
	if err != nil {
		t.Fatalf("read assets/compare.html: %v", err)
	}
	if got := strings.Count(string(htmlBytes), "__PJPD_COMPARE_IMAGES__"); got != 1 {
		t.Fatalf("assets/compare.html must hold __PJPD_COMPARE_IMAGES__ exactly once, got %d", got)
	}
}

func TestPagesWorkflowWritesSampleSource(t *testing.T) {
	root := repoRoot(t)
	pagesBytes, err := os.ReadFile(filepath.Join(root, ".github", "workflows", "pages.yml"))
	if err != nil {
		t.Fatalf("read pages.yml: %v", err)
	}
	want := `sed -i "s|__PJPD_SAMPLES_SRC__|${GITHUB_REPOSITORY}/${GITHUB_SHA}|" _site/index.html`
	if !strings.Contains(string(pagesBytes), want) {
		t.Fatalf("pages.yml must contain %q", want)
	}
}

func TestGitHubLinkMatchesEditorURL(t *testing.T) {
	root := repoRoot(t)
	editor, _ := parseEditorFromIndex(t, root)
	tagRe := regexp.MustCompile(`<a\s+id="bGitHub"\s+([^>]+)>`)
	for _, rel := range []string{"index.html", filepath.Join("assets", "compare.html")} {
		t.Run(filepath.ToSlash(rel), func(t *testing.T) {
			textBytes, err := os.ReadFile(filepath.Join(root, rel))
			if err != nil {
				t.Fatalf("read %s: %v", rel, err)
			}
			m := tagRe.FindSubmatch(textBytes)
			if m == nil {
				t.Fatalf(`%s is missing <a id="bGitHub">`, rel)
			}
			attrs := string(m[1])
			for _, want := range []string{
				`href="` + editor["url"] + `"`,
				`target="_blank"`,
				`rel="noopener noreferrer"`,
			} {
				if !strings.Contains(attrs, want) {
					t.Fatalf("%s <a id=\"bGitHub\"> missing %s (got %s)", rel, want, attrs)
				}
			}
		})
	}
}

func TestThemeMenuPresentInEditorAndCompare(t *testing.T) {
	root := repoRoot(t)
	for _, rel := range []string{"index.html", filepath.Join("assets", "compare.html")} {
		t.Run(filepath.ToSlash(rel), func(t *testing.T) {
			textBytes, err := os.ReadFile(filepath.Join(root, rel))
			if err != nil {
				t.Fatalf("read %s: %v", rel, err)
			}
			text := string(textBytes)
			wants := []string{
				`id="bThemeMenu"`,
				`id="themeMenu"`,
				"pjpd:theme",
				"arch-diagram-editor:theme",
				`data-theme="system"`,
				`data-theme="light"`,
				`data-theme="dark"`,
				`:root:not([data-theme="light"])`,
				`:root[data-theme="dark"]`,
			}
			for _, want := range wants {
				if !strings.Contains(text, want) {
					t.Fatalf("%s is missing %q", rel, want)
				}
			}
		})
	}
}

func TestExamplesIconKeysAndFallbackIcons(t *testing.T) {
	root := repoRoot(t)
	files, err := filepath.Glob(filepath.Join(root, "examples", "*.json"))
	if err != nil {
		t.Fatalf("glob examples/*.json: %v", err)
	}
	slices.Sort(files)

	bom := []byte{0xef, 0xbb, 0xbf}
	iconKeyRe := regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}/[a-z0-9][a-z0-9._-]{0,95}$`)
	wantIconProvs := map[string]string{
		"gcp-vaultwarden.json": "gcp/",
		"matrix-gcp.json":      "gcp/",
		"k8s-platform.json":    "k8s/",
	}
	seenWanted := make(map[string]bool)

	for _, f := range files {
		name := filepath.Base(f)
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatalf("read %s: %v", name, err)
			}
			if bytes.HasPrefix(raw, bom) {
				t.Fatalf("%s must not start with UTF-8 BOM", name)
			}

			var data map[string]any
			if err := json.Unmarshal(raw, &data); err != nil {
				t.Fatalf("unmarshal %s: %v", name, err)
			}

			checkIconKey := func(where string, obj map[string]any) (string, bool) {
				v, exists := obj["iconKey"]
				if !exists {
					return "", false
				}
				s, ok := v.(string)
				if !ok || !iconKeyRe.MatchString(s) {
					t.Fatalf("%s %s has invalid iconKey %#v", name, where, v)
				}
				return s, true
			}

			kindIcons := make(map[string]bool)
			iconKeyCount := 0
			wantPrefix := wantIconProvs[name]

			if kinds, ok := data["kinds"].(map[string]any); ok {
				for k, kv := range kinds {
					km, _ := kv.(map[string]any)
					if km == nil {
						continue
					}
					if ic, ok := km["icon"].(string); ok && strings.TrimSpace(ic) != "" {
						kindIcons[k] = true
					}
					if ik, has := checkIconKey("kinds."+k, km); has {
						iconKeyCount++
						if wantPrefix != "" && !strings.HasPrefix(ik, wantPrefix) {
							t.Fatalf("%s kinds.%s iconKey %q does not start with %q", name, k, ik, wantPrefix)
						}
					}
				}
			}

			if gks, ok := data["groupKinds"].(map[string]any); ok {
				for k, gkv := range gks {
					gkm, _ := gkv.(map[string]any)
					if gkm == nil {
						continue
					}
					if ik, has := checkIconKey("groupKinds."+k, gkm); has {
						iconKeyCount++
						if wantPrefix != "" && !strings.HasPrefix(ik, wantPrefix) {
							t.Fatalf("%s groupKinds.%s iconKey %q does not start with %q", name, k, ik, wantPrefix)
						}
					}
				}
			}

			nodes, _ := data["nodes"].([]any)
			for i, nv := range nodes {
				nm, _ := nv.(map[string]any)
				if nm == nil {
					t.Fatalf("%s nodes[%d] is not an object", name, i)
				}
				nid, _ := nm["id"].(string)
				if ik, has := checkIconKey("nodes["+nid+"]", nm); has {
					iconKeyCount++
					if wantPrefix != "" && !strings.HasPrefix(ik, wantPrefix) {
						t.Fatalf("%s node %q iconKey %q does not start with %q", name, nid, ik, wantPrefix)
					}
					nIcon, _ := nm["icon"].(string)
					nKind, _ := nm["kind"].(string)
					if strings.TrimSpace(nIcon) == "" && !kindIcons[nKind] {
						t.Fatalf("%s node %q has iconKey %q without fallback icon on node or kind %q", name, nid, ik, nKind)
					}
				}
			}

			if wantPrefix != "" {
				seenWanted[name] = true
				if iconKeyCount < 10 {
					t.Fatalf("%s expected at least 10 iconKey entries, got %d", name, iconKeyCount)
				}
			}
		})
	}

	for wantName := range wantIconProvs {
		if !seenWanted[wantName] {
			t.Fatalf("missing required example file examples/%s", wantName)
		}
	}
}
