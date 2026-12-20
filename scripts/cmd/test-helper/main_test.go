package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPayload(t *testing.T) {
	input := `{"id":"url-incoming"}` + "\n"

	var out, errBuf bytes.Buffer
	if code := run([]string{"payload", "plain"}, strings.NewReader(input), &out, &errBuf); code != 0 {
		t.Fatalf("plain failed: %d %s", code, errBuf.String())
	}
	dec, err := base64.RawURLEncoding.DecodeString(out.String())
	if err != nil || string(dec) != input {
		t.Fatalf("plain roundtrip failed: got %q err=%v", string(dec), err)
	}

	out.Reset()
	errBuf.Reset()
	if code := run([]string{"payload", "gzip"}, strings.NewReader(input), &out, &errBuf); code != 0 {
		t.Fatalf("gzip failed: %d %s", code, errBuf.String())
	}
	gzBytes, err := base64.RawURLEncoding.DecodeString(out.String())
	if err != nil {
		t.Fatal(err)
	}
	gr, err := gzip.NewReader(bytes.NewReader(gzBytes))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := io.ReadAll(gr)
	_ = gr.Close()
	if err != nil || string(raw) != input {
		t.Fatalf("gzip roundtrip failed: got %q err=%v", string(raw), err)
	}
}

func TestSetEditorAndTreeKept(t *testing.T) {
	tmp := t.TempDir()
	src := filepath.Join(tmp, "src.json")
	dst := filepath.Join(tmp, "dst.json")
	orig := `{"editor":{"name":"a"},"layout":"keep","direction":"tb","roots":["inet","remote"],"nodes":[{"id":"n","x":1,"y":2}],"groups":[{"id":"g","x":0,"y":0}],"edges":[{"id":"e","pts":[[1,2]]}]}`
	if err := os.WriteFile(src, []byte(orig), 0o600); err != nil {
		t.Fatal(err)
	}

	var out, errBuf bytes.Buffer
	if code := run([]string{"check-tree-kept", src}, nil, &out, &errBuf); code != 0 {
		t.Fatalf("check-tree-kept failed: %s", errBuf.String())
	}
	if code := run([]string{"check-lr-routed", src}, nil, &out, &errBuf); code != 0 {
		t.Fatalf("check-lr-routed failed: %s", errBuf.String())
	}
	if code := run([]string{"set-editor", src, dst, "-"}, nil, &out, &errBuf); code != 0 {
		t.Fatalf("set-editor remove failed: %s", errBuf.String())
	}
	got, err := os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(got), `"editor"`) {
		t.Fatalf("editor was not removed: %s", got)
	}

	if code := run([]string{"set-editor", src, dst, `{"name":"other"}`}, nil, &out, &errBuf); code != 0 {
		t.Fatalf("set-editor replace failed: %s", errBuf.String())
	}
	got, err = os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(string(got), `,"editor":{"name":"other"}}`) {
		t.Fatalf("editor not placed at end: %s", got)
	}
}
