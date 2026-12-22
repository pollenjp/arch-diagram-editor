package testutil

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

func TestEncodePayload(t *testing.T) {
	input := []byte(`{"id":"url-incoming"}` + "\n")

	plain, err := EncodePayload(input, false)
	if err != nil {
		t.Fatalf("plain failed: %v", err)
	}
	dec, err := base64.RawURLEncoding.DecodeString(plain)
	if err != nil || !bytes.Equal(dec, input) {
		t.Fatalf("plain roundtrip failed: got %q err=%v", string(dec), err)
	}

	gzOut, err := EncodePayload(input, true)
	if err != nil {
		t.Fatalf("gzip failed: %v", err)
	}
	gzBytes, err := base64.RawURLEncoding.DecodeString(gzOut)
	if err != nil {
		t.Fatal(err)
	}
	gr, err := gzip.NewReader(bytes.NewReader(gzBytes))
	if err != nil {
		t.Fatal(err)
	}
	raw, err := io.ReadAll(gr)
	_ = gr.Close()
	if err != nil || !bytes.Equal(raw, input) {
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

	if err := CheckTreeKept(src); err != nil {
		t.Fatalf("CheckTreeKept failed: %v", err)
	}
	if err := CheckLRRouted(src); err != nil {
		t.Fatalf("CheckLRRouted failed: %v", err)
	}
	if err := SetEditor(src, dst, "-"); err != nil {
		t.Fatalf("SetEditor remove failed: %v", err)
	}
	got, err := os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(got), `"editor"`) {
		t.Fatalf("editor was not removed: %s", got)
	}

	if err := SetEditor(src, dst, `{"name":"other"}`); err != nil {
		t.Fatalf("SetEditor replace failed: %v", err)
	}
	got, err = os.ReadFile(dst)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasSuffix(string(got), `,"editor":{"name":"other"}}`) {
		t.Fatalf("editor not placed at end: %s", got)
	}
}
