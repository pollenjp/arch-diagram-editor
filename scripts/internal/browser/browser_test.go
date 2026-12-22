package browser

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

func runFakeBrowserMode(mode string) int {
	switch mode {
	case "child-late":
		time.Sleep(400 * time.Millisecond)
		_, _ = fmt.Fprintln(os.Stdout, `<html><body><pre id="pjp-export">done</pre></body></html>`)
	case "late":
		// Spawn a detached child that writes </html> after this parent exits 0.
		exe, err := os.Executable()
		if err != nil {
			return 2
		}
		child := exec.Command(exe)
		child.Env = append(os.Environ(), "PJPD_FAKE_BROWSER_MODE=child-late")
		child.Stdout = os.Stdout
		child.Stderr = os.Stderr
		if err := child.Start(); err != nil {
			return 2
		}
	case "child-sleep":
		time.Sleep(15 * time.Second)
	case "linger":
		// Print complete HTML, keep a background child holding stdout open, then exit 0.
		_, _ = fmt.Fprintln(os.Stdout, `<html><body><pre id="pjp-export">done</pre></body></html>`)
		exe, err := os.Executable()
		if err != nil {
			return 2
		}
		child := exec.Command(exe)
		child.Env = append(os.Environ(), "PJPD_FAKE_BROWSER_MODE=child-sleep")
		child.Stdout = os.Stdout
		child.Stderr = os.Stderr
		if err := child.Start(); err != nil {
			return 2
		}
	case "silent":
		_, _ = fmt.Fprintln(os.Stderr, "fake-browser: stuck before html")
		time.Sleep(15 * time.Second)
	}
	return 0
}

func TestMain(m *testing.M) {
	if mode := os.Getenv("PJPD_FAKE_BROWSER_MODE"); mode != "" {
		os.Exit(runFakeBrowserMode(mode))
	}
	os.Exit(m.Run())
}

func runFakeMode(t *testing.T, mode string, timeout time.Duration) (string, string, error) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("PJPD_FAKE_BROWSER_MODE", mode)
	return DumpDOM(context.Background(), DumpOptions{
		Browser:    exe,
		URL:        "about:blank",
		ProfileDir: t.TempDir(),
		Timeout:    timeout,
	})
}

func TestDumpDOMDetachedLateLingerAndTimeout(t *testing.T) {
	// 1. Detached child writes </html> after immediate parent exits.
	dom, _, err := runFakeMode(t, "late", 5*time.Second)
	if err != nil {
		t.Fatalf("late mode failed: %v", err)
	}
	if !strings.Contains(dom, `<pre id="pjp-export">done</pre>`) {
		t.Fatalf("late mode unexpected DOM: %q", dom)
	}

	// 2. Lingering child holds stdout open after </html>; DumpDOM returns promptly (< 3s instead of 15s).
	start := time.Now()
	dom, _, err = runFakeMode(t, "linger", 5*time.Second)
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("linger mode failed: %v", err)
	}
	if !strings.Contains(dom, `<pre id="pjp-export">done</pre>`) {
		t.Fatalf("linger mode unexpected DOM: %q", dom)
	}
	if elapsed > 4*time.Second {
		t.Fatalf("linger mode took %v, expected early completion once </html> arrived", elapsed)
	}

	// 3. Silent child hits timeout cleanly.
	start = time.Now()
	_, tail, err := runFakeMode(t, "silent", 1*time.Second)
	elapsed = time.Since(start)
	var te *TimeoutError
	if !errors.As(err, &te) {
		t.Fatalf("expected TimeoutError, got %v", err)
	}
	if elapsed > 5*time.Second {
		t.Fatalf("silent timeout took too long: %v", elapsed)
	}
	if !strings.Contains(tail, "stuck before html") {
		t.Fatalf("expected stderr tail to contain fake browser message, got %q", tail)
	}
}

func TestResolveExplicitAndEnvErrors(t *testing.T) {
	if _, err := Resolve("/nonexistent/browser/path/xyz"); err == nil {
		t.Fatal("expected error for nonexistent explicit browser")
	}
	t.Setenv("PJPD_BROWSER", "/nonexistent/env/browser/xyz")
	if _, err := Resolve(""); err == nil {
		t.Fatal("expected error for nonexistent PJPD_BROWSER")
	}
}
