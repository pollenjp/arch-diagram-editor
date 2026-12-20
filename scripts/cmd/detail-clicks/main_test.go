package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestMakeDiagramAndServer(t *testing.T) {
	ctx := context.Background()
	srv, port, store, err := startServer(ctx)
	if err != nil {
		t.Fatalf("startServer: %v", err)
	}
	defer func() { _ = srv.Close() }()

	diag := makeDiagram(port)
	raw, err := json.Marshal(diag)
	if err != nil {
		t.Fatalf("marshal diagram: %v", err)
	}
	if !strings.Contains(string(raw), fmt.Sprintf("http://127.0.0.1:%d/opened", port)) {
		t.Fatalf("diagram missing server URL: %s", raw)
	}

	client := &http.Client{}
	// Normal opened page has no Allow-CSP-From header.
	resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/opened?from=link", port))
	if err != nil {
		t.Fatalf("GET /opened: %v", err)
	}
	body, err := io.ReadAll(resp.Body)
	_ = resp.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(body), "window.__ran = 1") {
		t.Fatalf("unexpected /opened body: %s", body)
	}
	if got := resp.Header.Get("Allow-CSP-From"); got != "" {
		t.Fatalf("unexpected Allow-CSP-From on /opened: %q", got)
	}

	// /moved-ok sets Allow-CSP-From: *.
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, fmt.Sprintf("http://127.0.0.1:%d/moved-ok", port), nil)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Sec-Required-CSP", "default-src 'none'")
	resp2, err := client.Do(req)
	if err != nil {
		t.Fatalf("GET /moved-ok: %v", err)
	}
	body2, err := io.ReadAll(resp2.Body)
	_ = resp2.Body.Close()
	if err != nil {
		t.Fatal(err)
	}
	if resp2.Header.Get("Allow-CSP-From") != "*" {
		t.Fatalf("expected Allow-CSP-From: *, got %q", resp2.Header.Get("Allow-CSP-From"))
	}
	if !strings.Contains(string(body2), "moved-ok-ran") {
		t.Fatalf("unexpected /moved-ok body: %s", body2)
	}

	hits := store.snapshot()
	if len(hits) != 2 {
		t.Fatalf("expected 2 hits, got %d", len(hits))
	}
	if hits[0].Path != "/opened?from=link" || hits[0].HasReferer {
		t.Fatalf("unexpected hit[0]: %+v", hits[0])
	}
	if hits[1].Path != "/moved-ok" || hits[1].RequiredCSP != "default-src 'none'" {
		t.Fatalf("unexpected hit[1]: %+v", hits[1])
	}
}
