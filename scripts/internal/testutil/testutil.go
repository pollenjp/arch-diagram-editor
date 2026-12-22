// Package testutil provides ordered JSON manipulation, URL #load= encoding,
// and verification helpers used by the pJPD end-to-end test suite.
package testutil

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
)

type kv struct {
	Key string
	Val json.RawMessage
}

func parseOrderedObject(data []byte) ([]kv, error) {
	dec := json.NewDecoder(bytes.NewReader(data))
	tok, err := dec.Token()
	if err != nil {
		return nil, err
	}
	if delim, ok := tok.(json.Delim); !ok || delim != '{' {
		return nil, errors.New("expected JSON object")
	}
	var pairs []kv
	for dec.More() {
		keyTok, err := dec.Token()
		if err != nil {
			return nil, err
		}
		key, ok := keyTok.(string)
		if !ok {
			return nil, errors.New("expected string key")
		}
		var val json.RawMessage
		if err := dec.Decode(&val); err != nil {
			return nil, err
		}
		pairs = append(pairs, kv{Key: key, Val: val})
	}
	if _, err := dec.Token(); err != nil {
		return nil, err
	}
	return pairs, nil
}

func marshalOrderedObject(pairs []kv) ([]byte, error) {
	var buf bytes.Buffer
	buf.WriteByte('{')
	for i, p := range pairs {
		if i > 0 {
			buf.WriteByte(',')
		}
		kb, err := json.Marshal(p.Key)
		if err != nil {
			return nil, err
		}
		buf.Write(kb)
		buf.WriteByte(':')
		buf.Write(bytes.TrimSpace(p.Val))
	}
	buf.WriteByte('}')
	return buf.Bytes(), nil
}

func marshalNoEscape(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(buf.Bytes(), []byte("\n")), nil
}

// EncodePayload encodes raw diagram JSON as raw URL-safe base64 (optionally gzipped) for #load=.
func EncodePayload(data []byte, compress bool) (string, error) {
	if compress {
		var buf bytes.Buffer
		gw := gzip.NewWriter(&buf)
		if _, err := gw.Write(data); err != nil {
			return "", err
		}
		if err := gw.Close(); err != nil {
			return "", err
		}
		data = buf.Bytes()
	}
	return base64.RawURLEncoding.EncodeToString(data), nil
}

// StripLayerPos removes layerPos from every edge object in inPath and writes the result to outPath.
func StripLayerPos(inPath, outPath string) error {
	raw, err := os.ReadFile(inPath)
	if err != nil {
		return err
	}
	pairs, err := parseOrderedObject(raw)
	if err != nil {
		return err
	}
	for i, p := range pairs {
		if p.Key != "edges" {
			continue
		}
		var edges []json.RawMessage
		if err := json.Unmarshal(p.Val, &edges); err != nil {
			return err
		}
		for j, eRaw := range edges {
			ep, err := parseOrderedObject(eRaw)
			if err != nil {
				continue
			}
			filtered := make([]kv, 0, len(ep))
			for _, field := range ep {
				if field.Key != "layerPos" {
					filtered = append(filtered, field)
				}
			}
			encoded, err := marshalOrderedObject(filtered)
			if err != nil {
				return err
			}
			edges[j] = encoded
		}
		encodedEdges, err := marshalNoEscape(edges)
		if err != nil {
			return err
		}
		pairs[i].Val = encodedEdges
	}
	out, err := marshalOrderedObject(pairs)
	if err != nil {
		return err
	}
	return os.WriteFile(outPath, out, 0o600)
}

func hasPositions(d map[string]any) error {
	for _, section := range []string{"nodes", "groups"} {
		items, ok := d[section].([]any)
		if !ok {
			return fmt.Errorf("missing %s list", section)
		}
		for _, item := range items {
			m, ok := item.(map[string]any)
			if !ok {
				return fmt.Errorf("non-object in %s", section)
			}
			if _, hasX := m["x"]; !hasX {
				return errors.New("positions")
			}
			if _, hasY := m["y"]; !hasY {
				return errors.New("positions")
			}
		}
	}
	return nil
}

func hasNonEmptyPts(m map[string]any) bool {
	pts, ok := m["pts"].([]any)
	return ok && len(pts) > 0
}

// CheckLRRouted verifies that all nodes/groups have x/y coordinates and at least one edge has pts.
func CheckLRRouted(path string) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var d map[string]any
	if err := json.Unmarshal(raw, &d); err != nil {
		return err
	}
	if err := hasPositions(d); err != nil {
		return err
	}
	edges, ok := d["edges"].([]any)
	if !ok {
		return errors.New("missing edges list")
	}
	for _, e := range edges {
		if m, ok := e.(map[string]any); ok && hasNonEmptyPts(m) {
			return nil
		}
	}
	return errors.New("pts")
}

// CheckLayerPtsOnly verifies that routing the "jobs" layer only populated layerPos on "jobs" edges
// without altering shared pts, nodes, or groups.
func CheckLayerPtsOnly(beforePath, afterPath string) error {
	readObj := func(path string) (map[string]any, error) {
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		var m map[string]any
		if err := json.Unmarshal(raw, &m); err != nil {
			return nil, err
		}
		return m, nil
	}
	before, err := readObj(beforePath)
	if err != nil {
		return err
	}
	after, err := readObj(afterPath)
	if err != nil {
		return err
	}
	bEdges, ok := before["edges"].([]any)
	if !ok {
		return errors.New("before missing edges")
	}
	aEdges, ok := after["edges"].([]any)
	if !ok {
		return errors.New("after missing edges")
	}
	if len(bEdges) != len(aEdges) {
		return fmt.Errorf("edge count mismatch: %d vs %d", len(bEdges), len(aEdges))
	}
	for i := range bEdges {
		bm, okB := bEdges[i].(map[string]any)
		am, okA := aEdges[i].(map[string]any)
		if !okB || !okA {
			return fmt.Errorf("edge %d is not an object", i)
		}
		id, _ := am["id"].(string)
		if !reflect.DeepEqual(am["pts"], bm["pts"]) {
			return fmt.Errorf("shared pts changed: %s", id)
		}
		jobs := false
		if layers, ok := am["layers"].([]any); ok {
			for _, l := range layers {
				if s, ok := l.(string); ok && s == "jobs" {
					jobs = true
					break
				}
			}
		}
		_, hasLP := am["layerPos"]
		if hasLP != jobs {
			return fmt.Errorf("layerPos on %s", id)
		}
	}
	if !reflect.DeepEqual(before["nodes"], after["nodes"]) || !reflect.DeepEqual(before["groups"], after["groups"]) {
		return errors.New("positions changed")
	}
	return nil
}

// CheckTreeKept verifies that routing a tree diagram preserved direction "tb" right after layout "keep",
// its roots, positions, and edge bends.
func CheckTreeKept(path string) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	pairs, err := parseOrderedObject(raw)
	if err != nil {
		return err
	}
	keys := make([]string, len(pairs))
	for i, p := range pairs {
		keys[i] = p.Key
	}
	var d map[string]any
	if err := json.Unmarshal(raw, &d); err != nil {
		return err
	}
	layoutIdx := slices.Index(keys, "layout")
	dirIdx := slices.Index(keys, "direction")
	if d["layout"] != "keep" || d["direction"] != "tb" || layoutIdx < 0 || dirIdx != layoutIdx+1 {
		return fmt.Errorf("unexpected layout/direction order: %v", keys)
	}
	rootsAny, ok := d["roots"].([]any)
	if !ok || len(rootsAny) != 2 || rootsAny[0] != "inet" || rootsAny[1] != "remote" {
		return fmt.Errorf("unexpected roots: %v", d["roots"])
	}
	if err := hasPositions(d); err != nil {
		return err
	}
	edges, ok := d["edges"].([]any)
	if !ok {
		return errors.New("missing edges")
	}
	for _, e := range edges {
		m, ok := e.(map[string]any)
		if !ok {
			return errors.New("edge is not an object")
		}
		if hasNonEmptyPts(m) {
			return nil
		}
	}
	return errors.New("pts")
}

// SetEditor rewrites fromPath to toPath removing "editor" (when editorArg == "-")
// or placing editorArg at the end of the JSON object.
func SetEditor(fromPath, toPath, editorArg string) error {
	raw, err := os.ReadFile(fromPath)
	if err != nil {
		return err
	}
	pairs, err := parseOrderedObject(raw)
	if err != nil {
		return err
	}
	filtered := make([]kv, 0, len(pairs)+1)
	for _, p := range pairs {
		if p.Key != "editor" {
			filtered = append(filtered, p)
		}
	}
	if editorArg != "-" {
		var check any
		if err := json.Unmarshal([]byte(editorArg), &check); err != nil {
			return fmt.Errorf("invalid editor JSON: %w", err)
		}
		filtered = append(filtered, kv{Key: "editor", Val: json.RawMessage(editorArg)})
	}
	out, err := marshalOrderedObject(filtered)
	if err != nil {
		return err
	}
	return os.WriteFile(toPath, out, 0o600)
}

var sampleDataRe = regexp.MustCompile(`(?s)<script type="application/json" id="sample-data">(.*?)</script>`)

// CheckCarriesSamples verifies that builtHTML embeds every examplesDir/*.json in byte order of file names.
func CheckCarriesSamples(htmlPath, examplesDir string) error {
	htmlBytes, err := os.ReadFile(htmlPath)
	if err != nil {
		return err
	}
	m := sampleDataRe.FindSubmatch(htmlBytes)
	if m == nil {
		return errors.New("missing #sample-data script tag")
	}
	bundlePairs, err := parseOrderedObject(m[1])
	if err != nil {
		return fmt.Errorf("parse #sample-data: %w", err)
	}
	entries, err := os.ReadDir(examplesDir)
	if err != nil {
		return err
	}
	names := make([]string, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			names = append(names, e.Name())
		}
	}
	slices.Sort(names)

	wantKeys := make([]string, len(names))
	for i, n := range names {
		wantKeys[i] = strings.TrimSuffix(n, ".json")
	}
	gotKeys := make([]string, len(bundlePairs))
	for i, p := range bundlePairs {
		gotKeys[i] = p.Key
	}
	if !slices.Equal(gotKeys, wantKeys) {
		return fmt.Errorf("sample keys mismatch: got %v, want %v", gotKeys, wantKeys)
	}

	for i, name := range names {
		fileRaw, err := os.ReadFile(filepath.Join(examplesDir, name))
		if err != nil {
			return err
		}
		var gotVal, wantVal any
		if err := json.Unmarshal(bundlePairs[i].Val, &gotVal); err != nil {
			return fmt.Errorf("unmarshal bundle %s: %w", name, err)
		}
		if err := json.Unmarshal(fileRaw, &wantVal); err != nil {
			return fmt.Errorf("unmarshal file %s: %w", name, err)
		}
		if !reflect.DeepEqual(gotVal, wantVal) {
			return fmt.Errorf("sample content mismatch for %s", name)
		}
	}
	return nil
}
