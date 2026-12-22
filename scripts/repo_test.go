// Package scripts_test verifies that no legacy shell/PowerShell scripts remain under scripts/,
// and checks examples/*.json validity, bilingual EN/JA pair parity, "editor" header metadata,
// index.html placeholders and SAMPLES sync, GitHub Pages workflow stamping,
// GitHub link attributes, and theme switcher markup.
package scripts_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"
	"unicode"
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

func TestNoShellOrPowerShellScriptsRemain(t *testing.T) {
	root := repoRoot(t)
	scriptsDir := filepath.Join(root, "scripts")
	var found []string
	err := filepath.WalkDir(scriptsDir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(d.Name()))
		if ext == ".sh" || ext == ".ps1" {
			rel, relErr := filepath.Rel(root, path)
			if relErr != nil {
				rel = path
			}
			found = append(found, filepath.ToSlash(rel))
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk scripts/: %v", err)
	}
	if len(found) > 0 {
		slices.Sort(found)
		t.Fatalf("legacy .sh/.ps1 scripts found under scripts/ (all CLI/test tooling under scripts/ must be pure Go): %v", found)
	}
}

func TestExamplesAreValidJSON(t *testing.T) {
	root := repoRoot(t)
	files, err := filepath.Glob(filepath.Join(root, "examples", "*.json"))
	if err != nil {
		t.Fatalf("glob examples/*.json: %v", err)
	}
	slices.Sort(files)
	if len(files) != 24 {
		t.Fatalf("Expected 24 example JSON files (12 EN + 12 JA), got %d", len(files))
	}
	bom := []byte{0xef, 0xbb, 0xbf}
	stemRe := regexp.MustCompile(`^[A-Za-z0-9._-]+$`)
	for _, f := range files {
		name := filepath.Base(f)
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(f)
			if err != nil {
				t.Fatalf("read %s: %v", name, err)
			}
			if bytes.HasPrefix(raw, bom) {
				t.Fatalf("%s must not have a UTF-8 BOM", name)
			}
			if bytes.Contains(raw, []byte{'\r'}) {
				t.Fatalf("%s must use LF line endings (found CR)", name)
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

func containsJapanese(s string) bool {
	for _, r := range s {
		if unicode.In(r, unicode.Hiragana, unicode.Katakana, unicode.Han) {
			return true
		}
	}
	return false
}

func sortedMapKeys(m map[string]any) []string {
	if len(m) == 0 {
		return nil
	}
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

func stringSliceField(obj map[string]any, key string) []string {
	arr, ok := obj[key].([]any)
	if !ok || len(arr) == 0 {
		return nil
	}
	out := make([]string, 0, len(arr))
	for _, v := range arr {
		out = append(out, fmt.Sprint(v))
	}
	return out
}

func extractBalancedBraces(s string, openIdx int) (string, error) {
	if openIdx < 0 || openIdx >= len(s) || s[openIdx] != '{' {
		return "", fmt.Errorf("expected '{' at %d", openIdx)
	}
	depth := 0
	inSingle := false
	inDouble := false
	escaped := false
	for i := openIdx; i < len(s); i++ {
		ch := s[i]
		if escaped {
			escaped = false
			continue
		}
		if (inSingle || inDouble) && ch == '\\' {
			escaped = true
			continue
		}
		if !inDouble && ch == '\'' {
			inSingle = !inSingle
			continue
		}
		if !inSingle && ch == '"' {
			inDouble = !inDouble
			continue
		}
		if inSingle || inDouble {
			continue
		}
		switch ch {
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return s[openIdx : i+1], nil
			}
		}
	}
	return "", fmt.Errorf("unclosed '{' starting at %d", openIdx)
}

func jsObjectLiteralToMap(t *testing.T, jsLit string, editorJSON string) map[string]any {
	t.Helper()
	s := strings.ReplaceAll(jsLit, "editor:EDITOR", `"editor":`+editorJSON)
	singleStrRe := regexp.MustCompile(`'([^'\\]*)'`)
	s = singleStrRe.ReplaceAllString(s, `"$1"`)
	unquotedKeyRe := regexp.MustCompile(`([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:`)
	s = unquotedKeyRe.ReplaceAllString(s, `$1"$2":`)
	var out map[string]any
	if err := json.Unmarshal([]byte(s), &out); err != nil {
		t.Fatalf("parse inline sample JS literal as JSON: %v\nconverted:\n%s", err, s)
	}
	return out
}

func TestExamplesBilingualPairsAndIndexSamples(t *testing.T) {
	root := repoRoot(t)
	htmlBytes, err := os.ReadFile(filepath.Join(root, "index.html"))
	if err != nil {
		t.Fatalf("read index.html: %v", err)
	}
	html := string(htmlBytes)

	samplesBlockRe := regexp.MustCompile(`(?ms)^const SAMPLES=\[\n(.*?)\n\];$`)
	bm := samplesBlockRe.FindStringSubmatch(html)
	if bm == nil {
		t.Fatal("index.html must define const SAMPLES=[ ... ];")
	}
	samplesBlock := bm[1]

	itemIDRe := regexp.MustCompile(`(?m)^  \{\s*id:'([a-z0-9-]+)'`)
	idMatches := itemIDRe.FindAllStringSubmatch(samplesBlock, -1)
	if len(idMatches) != 12 {
		t.Fatalf("SAMPLES top-level entries = %d, want 12", len(idMatches))
	}
	sampleIDs := make([]string, 0, len(idMatches))
	for _, m := range idMatches {
		sampleIDs = append(sampleIDs, m[1])
	}
	if sampleIDs[0] != "webapp" {
		t.Fatalf("SAMPLES[0].id = %q, want \"webapp\"", sampleIDs[0])
	}

	// Verify I18N.ja.samples and I18N.en.samples list the exact 12 sample IDs.
	i18nSamplesRe := regexp.MustCompile(`(?ms)samples:\{\n(.*?)\n    \},`)
	i18nBlocks := i18nSamplesRe.FindAllStringSubmatch(html, -1)
	if len(i18nBlocks) != 2 {
		t.Fatalf("expected 2 I18N.*.samples blocks in index.html, got %d", len(i18nBlocks))
	}
	wantSortedIDs := slices.Clone(sampleIDs)
	slices.Sort(wantSortedIDs)
	i18nKeyRe := regexp.MustCompile(`'([a-z0-9-]+)':`)
	for idx, ib := range i18nBlocks {
		km := i18nKeyRe.FindAllStringSubmatch(ib[1], -1)
		gotKeys := make([]string, 0, len(km))
		for _, m := range km {
			gotKeys = append(gotKeys, m[1])
		}
		slices.Sort(gotKeys)
		if !slices.Equal(gotKeys, wantSortedIDs) {
			t.Fatalf("I18N block #%d samples keys = %v, want %v", idx+1, gotKeys, wantSortedIDs)
		}
	}

	// Verify examples/*.json contains the exact 24 expected files (<id>.json and <id>.ja.json).
	files, err := filepath.Glob(filepath.Join(root, "examples", "*.json"))
	if err != nil {
		t.Fatalf("glob examples/*.json: %v", err)
	}
	gotNames := make([]string, 0, len(files))
	for _, f := range files {
		gotNames = append(gotNames, filepath.Base(f))
	}
	slices.Sort(gotNames)

	wantNames := make([]string, 0, len(sampleIDs)*2)
	for _, id := range sampleIDs {
		wantNames = append(wantNames, id+".json", id+".ja.json")
	}
	slices.Sort(wantNames)
	if !slices.Equal(gotNames, wantNames) {
		t.Fatalf("examples/*.json files = %v, want %v", gotNames, wantNames)
	}

	// Verify SAMPLES[0].data.en and SAMPLES[0].data.ja match examples/webapp.json and examples/webapp.ja.json.
	editorMap, _ := parseEditorFromIndex(t, root)
	editorJSONBytes, err := json.Marshal(editorMap)
	if err != nil {
		t.Fatalf("marshal EDITOR: %v", err)
	}
	for _, lang := range []string{"en", "ja"} {
		marker := "      " + lang + ":{"
		idx := strings.Index(samplesBlock, marker)
		if idx < 0 {
			t.Fatalf("SAMPLES[0].data is missing %s:{...}", lang)
		}
		braceIdx := idx + len(marker) - 1
		lit, err := extractBalancedBraces(samplesBlock, braceIdx)
		if err != nil {
			t.Fatalf("extract SAMPLES[0].data.%s: %v", lang, err)
		}
		inlineMap := jsObjectLiteralToMap(t, lit, string(editorJSONBytes))

		fileName := "webapp.json"
		if lang == "ja" {
			fileName = "webapp.ja.json"
		}
		fileBytes, err := os.ReadFile(filepath.Join(root, "examples", fileName))
		if err != nil {
			t.Fatalf("read examples/%s: %v", fileName, err)
		}
		var fileMap map[string]any
		if err := json.Unmarshal(fileBytes, &fileMap); err != nil {
			t.Fatalf("unmarshal examples/%s: %v", fileName, err)
		}
		if !reflect.DeepEqual(inlineMap, fileMap) {
			t.Fatalf("SAMPLES[0].data.%s does not match examples/%s", lang, fileName)
		}
	}

	// Verify structural parity across every EN (<id>.json) and JA (<id>.ja.json) pair.
	readExample := func(name string) (map[string]any, string) {
		raw, err := os.ReadFile(filepath.Join(root, "examples", name))
		if err != nil {
			t.Fatalf("read examples/%s: %v", name, err)
		}
		var d map[string]any
		if err := json.Unmarshal(raw, &d); err != nil {
			t.Fatalf("unmarshal examples/%s: %v", name, err)
		}
		return d, string(raw)
	}

	type edgeSig struct {
		ID           string
		From         string
		To           string
		Kind         string
		Dashed       bool
		Status       string
		Layers       []string
		LayerPosKeys []string
		DetailFormat string
		HasDetail    bool
		HasLabel     bool
	}
	edgesOf := func(d map[string]any) []edgeSig {
		rawEdges, _ := d["edges"].([]any)
		sigs := make([]edgeSig, 0, len(rawEdges))
		for i, ev := range rawEdges {
			var sig edgeSig
			sig.ID = fmt.Sprintf("e%d", i)
			sig.Status = "keep"
			switch e := ev.(type) {
			case []any:
				if len(e) > 0 {
					sig.From = fmt.Sprint(e[0])
				}
				if len(e) > 1 {
					sig.To = fmt.Sprint(e[1])
				}
				if len(e) > 2 && e[2] != nil {
					sig.HasLabel = strings.TrimSpace(fmt.Sprint(e[2])) != ""
				}
				if len(e) > 3 {
					sig.Dashed, _ = e[3].(bool)
				}
			case map[string]any:
				if id, ok := e["id"].(string); ok && id != "" {
					sig.ID = id
				}
				sig.From, _ = e["from"].(string)
				sig.To, _ = e["to"].(string)
				sig.Kind, _ = e["kind"].(string)
				sig.Dashed, _ = e["dashed"].(bool)
				if st, ok := e["status"].(string); ok && st != "" {
					sig.Status = st
				}
				sig.Layers = stringSliceField(e, "layers")
				if lp, ok := e["layerPos"].(map[string]any); ok {
					sig.LayerPosKeys = sortedMapKeys(lp)
				}
				if df, ok := e["detailFormat"].(string); ok && df != "text" {
					sig.DetailFormat = df
				}
				if det, ok := e["detail"].(string); ok {
					sig.HasDetail = strings.TrimSpace(det) != ""
				}
				if lbl, ok := e["label"].(string); ok {
					sig.HasLabel = strings.TrimSpace(lbl) != ""
				}
			}
			sigs = append(sigs, sig)
		}
		return sigs
	}

	for _, id := range sampleIDs {
		t.Run(id, func(t *testing.T) {
			en, enRaw := readExample(id + ".json")
			ja, jaRaw := readExample(id + ".ja.json")

			wantDiagID := "example-" + id
			if en["id"] != wantDiagID || ja["id"] != wantDiagID {
				t.Fatalf("id mismatch: en=%v ja=%v, want %q", en["id"], ja["id"], wantDiagID)
			}
			enTitle, _ := en["title"].(string)
			jaTitle, _ := ja["title"].(string)
			if strings.TrimSpace(enTitle) == "" || strings.TrimSpace(jaTitle) == "" {
				t.Fatalf("empty title: en=%q ja=%q", enTitle, jaTitle)
			}
			if containsJapanese(enRaw) {
				t.Fatalf("English example %s.json still contains Japanese characters", id)
			}
			if !containsJapanese(jaRaw) {
				t.Fatalf("Japanese example %s.ja.json contains no Japanese characters", id)
			}

			for _, topKey := range []string{"layout", "direction", "roots", "legend", "frame"} {
				if !reflect.DeepEqual(en[topKey], ja[topKey]) {
					t.Fatalf("%s mismatch: en=%#v ja=%#v", topKey, en[topKey], ja[topKey])
				}
			}

			// kinds, groupKinds, edgeKinds
			for _, mapKey := range []string{"kinds", "groupKinds", "edgeKinds"} {
				enM, _ := en[mapKey].(map[string]any)
				jaM, _ := ja[mapKey].(map[string]any)
				enKeys := sortedMapKeys(enM)
				jaKeys := sortedMapKeys(jaM)
				if !slices.Equal(enKeys, jaKeys) {
					t.Fatalf("%s keys mismatch: en=%v ja=%v", mapKey, enKeys, jaKeys)
				}
				for _, k := range enKeys {
					enItem, _ := enM[k].(map[string]any)
					jaItem, _ := jaM[k].(map[string]any)
					for _, prop := range []string{"color", "dark", "fill", "fillDark", "line", "width", "start", "end", "round", "iconKey", "icon"} {
						if !reflect.DeepEqual(enItem[prop], jaItem[prop]) {
							t.Fatalf("%s.%s.%s mismatch: en=%#v ja=%#v", mapKey, k, prop, enItem[prop], jaItem[prop])
						}
					}
				}
			}

			// layers
			enLayers, _ := en["layers"].([]any)
			jaLayers, _ := ja["layers"].([]any)
			if len(enLayers) != len(jaLayers) {
				t.Fatalf("layers len mismatch: en=%d ja=%d", len(enLayers), len(jaLayers))
			}
			for i := range enLayers {
				el, _ := enLayers[i].(map[string]any)
				jl, _ := jaLayers[i].(map[string]any)
				if el["id"] != jl["id"] || el["color"] != jl["color"] {
					t.Fatalf("layers[%d] mismatch: en=%#v ja=%#v", i, el, jl)
				}
			}

			// groups
			enGroups, _ := en["groups"].([]any)
			jaGroups, _ := ja["groups"].([]any)
			if len(enGroups) != len(jaGroups) {
				t.Fatalf("groups len mismatch: en=%d ja=%d", len(enGroups), len(jaGroups))
			}
			for i := range enGroups {
				eg, _ := enGroups[i].(map[string]any)
				jg, _ := jaGroups[i].(map[string]any)
				for _, prop := range []string{"id", "kind", "parent"} {
					if eg[prop] != jg[prop] {
						t.Fatalf("groups[%d].%s mismatch: en=%#v ja=%#v", i, prop, eg[prop], jg[prop])
					}
				}
				elp, _ := eg["layerPos"].(map[string]any)
				jlp, _ := jg["layerPos"].(map[string]any)
				if !slices.Equal(sortedMapKeys(elp), sortedMapKeys(jlp)) {
					t.Fatalf("groups[%d] layerPos keys mismatch: en=%v ja=%v", i, sortedMapKeys(elp), sortedMapKeys(jlp))
				}
			}

			// nodes
			enNodes, _ := en["nodes"].([]any)
			jaNodes, _ := ja["nodes"].([]any)
			if len(enNodes) != len(jaNodes) {
				t.Fatalf("nodes len mismatch: en=%d ja=%d", len(enNodes), len(jaNodes))
			}
			for i := range enNodes {
				enN, _ := enNodes[i].(map[string]any)
				jaN, _ := jaNodes[i].(map[string]any)
				for _, prop := range []string{"id", "kind", "group", "status", "iconKey", "icon", "detailFormat"} {
					if enN[prop] != jaN[prop] {
						t.Fatalf("nodes[%d] (%v) %s mismatch: en=%#v ja=%#v", i, enN["id"], prop, enN[prop], jaN[prop])
					}
				}
				if !slices.Equal(stringSliceField(enN, "layers"), stringSliceField(jaN, "layers")) {
					t.Fatalf("nodes[%d] (%v) layers mismatch", i, enN["id"])
				}
				elp, _ := enN["layerPos"].(map[string]any)
				jlp, _ := jaN["layerPos"].(map[string]any)
				if !slices.Equal(sortedMapKeys(elp), sortedMapKeys(jlp)) {
					t.Fatalf("nodes[%d] (%v) layerPos keys mismatch", i, enN["id"])
				}
				eb, _ := enN["badges"].([]any)
				jb, _ := jaN["badges"].([]any)
				if len(eb) != len(jb) {
					t.Fatalf("nodes[%d] (%v) badges count mismatch: en=%d ja=%d", i, enN["id"], len(eb), len(jb))
				}
				ed, _ := enN["detail"].(string)
				jd, _ := jaN["detail"].(string)
				if (strings.TrimSpace(ed) != "") != (strings.TrimSpace(jd) != "") {
					t.Fatalf("nodes[%d] (%v) detail presence mismatch", i, enN["id"])
				}
				if enN["detailFormat"] == "html" {
					for _, tag := range []string{"<table", "<tr", "<script", "<a "} {
						if strings.Count(ed, tag) != strings.Count(jd, tag) {
							t.Fatalf("nodes[%d] (%v) HTML detail %s count mismatch: en=%d ja=%d",
								i, enN["id"], tag, strings.Count(ed, tag), strings.Count(jd, tag))
						}
					}
				}
			}

			// edges
			enEdges := edgesOf(en)
			jaEdges := edgesOf(ja)
			if !reflect.DeepEqual(enEdges, jaEdges) {
				t.Fatalf("edges structural mismatch:\nen=%+v\nja=%+v", enEdges, jaEdges)
			}

			// steps
			enSteps, _ := en["steps"].([]any)
			jaSteps, _ := ja["steps"].([]any)
			if len(enSteps) != len(jaSteps) {
				t.Fatalf("steps len mismatch: en=%d ja=%d", len(enSteps), len(jaSteps))
			}
			for i := range enSteps {
				es, _ := enSteps[i].(map[string]any)
				js, _ := jaSteps[i].(map[string]any)
				if es["id"] != js["id"] {
					t.Fatalf("steps[%d].id mismatch: en=%v ja=%v", i, es["id"], js["id"])
				}
				if !slices.Equal(stringSliceField(es, "nodes"), stringSliceField(js, "nodes")) {
					t.Fatalf("steps[%d] (%v) nodes mismatch", i, es["id"])
				}
				if !slices.Equal(stringSliceField(es, "edges"), stringSliceField(js, "edges")) {
					t.Fatalf("steps[%d] (%v) edges mismatch", i, es["id"])
				}
				et, _ := es["text"].(string)
				jt, _ := js["text"].(string)
				if (strings.TrimSpace(et) != "") != (strings.TrimSpace(jt) != "") {
					t.Fatalf("steps[%d] (%v) text presence mismatch", i, es["id"])
				}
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
		"gcp-vaultwarden.json":    "gcp/",
		"gcp-vaultwarden.ja.json": "gcp/",
		"matrix-gcp.json":         "gcp/",
		"matrix-gcp.ja.json":      "gcp/",
		"k8s-platform.json":       "k8s/",
		"k8s-platform.ja.json":    "k8s/",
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
