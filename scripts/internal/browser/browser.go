// Package browser locates headless Chromium/Edge/Chrome and ImageMagick across platforms,
// supports re-executing into the Linux nix/ devShell when needed, and streams --dump-dom
// output with timeout and lingering child-process resilience.
package browser

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
)

var browserEnvVars = []string{
	"PJPD_BROWSER",
	"ARCH_DIAGRAM_BROWSER",
	"PJP_ARCH_EDITOR_BROWSER",
}

func resolveBinary(candidate string) (string, bool) {
	if candidate == "" {
		return "", false
	}
	if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
		if abs, absErr := filepath.Abs(candidate); absErr == nil {
			return abs, true
		}
		return candidate, true
	}
	if p, err := exec.LookPath(candidate); err == nil {
		return p, true
	}
	return "", false
}

// Resolve locates a Chromium-based browser executable.
// If explicit (from --browser) or one of the PJPD_BROWSER / ARCH_DIAGRAM_BROWSER /
// PJP_ARCH_EDITOR_BROWSER environment variables is set, that path/name must exist or an
// error is returned. When none is set and no default browser is installed, ("", nil) is returned.
func Resolve(explicit string) (string, error) {
	if explicit != "" {
		if p, ok := resolveBinary(explicit); ok {
			return p, nil
		}
		return "", fmt.Errorf("browser not found: %s", explicit)
	}
	for _, envName := range browserEnvVars {
		if v := os.Getenv(envName); v != "" {
			if p, ok := resolveBinary(v); ok {
				return p, nil
			}
			return "", fmt.Errorf("browser not found (%s): %s", envName, v)
		}
	}
	return discoverDefault(runtime.GOOS), nil
}

func discoverDefault(goos string) string {
	switch goos {
	case "windows":
		roots := []string{
			os.Getenv("ProgramFiles(x86)"),
			os.Getenv("ProgramFiles"),
			os.Getenv("LOCALAPPDATA"),
		}
		for _, r := range roots {
			if r == "" {
				continue
			}
			for _, rel := range []string{
				filepath.Join("Microsoft", "Edge", "Application", "msedge.exe"),
				filepath.Join("Google", "Chrome", "Application", "chrome.exe"),
			} {
				p := filepath.Join(r, rel)
				if info, err := os.Stat(p); err == nil && !info.IsDir() {
					return p
				}
			}
		}
		for _, name := range []string{"msedge", "chrome", "chromium"} {
			if p, err := exec.LookPath(name); err == nil {
				return p
			}
		}
	case "darwin":
		for _, appPath := range []string{
			"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
			"/Applications/Chromium.app/Contents/MacOS/Chromium",
			"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
		} {
			if info, err := os.Stat(appPath); err == nil && !info.IsDir() {
				return appPath
			}
		}
		for _, name := range []string{"chromium", "google-chrome", "Google Chrome", "msedge", "microsoft-edge"} {
			if p, err := exec.LookPath(name); err == nil {
				return p
			}
		}
	default:
		for _, name := range []string{"chromium", "chromium-browser", "google-chrome", "msedge", "microsoft-edge"} {
			if p, err := exec.LookPath(name); err == nil {
				return p
			}
		}
	}
	return ""
}

// ResolveMagick returns the path to ImageMagick's `magick` binary if installed, or "".
func ResolveMagick() string {
	p, err := exec.LookPath("magick")
	if err != nil {
		return ""
	}
	return p
}

// MaybeReexecNix re-executes the current compiled Go binary inside `nix develop path:<repoRoot>/nix`
// on non-Windows systems when envGuard is not set and nix + <repoRoot>/nix are available.
func MaybeReexecNix(ctx context.Context, repoRoot, envGuard string, args []string, stdin io.Reader, stdout, stderr io.Writer) (int, bool) {
	if runtime.GOOS == "windows" || os.Getenv(envGuard) != "" {
		return 0, false
	}
	nixBin, err := exec.LookPath("nix")
	if err != nil {
		return 0, false
	}
	flakeDir := filepath.Join(repoRoot, "nix")
	info, err := os.Stat(flakeDir)
	if err != nil || !info.IsDir() {
		return 0, false
	}
	selfExe, err := os.Executable()
	if err != nil {
		return 0, false
	}
	cmdArgs := make([]string, 0, 4+len(args))
	cmdArgs = append(cmdArgs, "develop", "path:"+flakeDir, "--command", selfExe)
	cmdArgs = append(cmdArgs, args...)

	cmd := exec.CommandContext(ctx, nixBin, cmdArgs...)
	cmd.Env = append(os.Environ(), envGuard+"=1")
	cmd.Stdin = stdin
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	if runErr := cmd.Run(); runErr != nil {
		var exitErr *exec.ExitError
		if errors.As(runErr, &exitErr) {
			return exitErr.ExitCode(), true
		}
		_, _ = fmt.Fprintln(stderr, runErr)
		return 1, true
	}
	return 0, true
}

// TimeoutError is returned by DumpDOM when the browser does not finish before Timeout.
type TimeoutError struct {
	Timeout    time.Duration
	OutputLen  int
	StderrTail string
}

func (e *TimeoutError) Error() string {
	return fmt.Sprintf("browser timed out after %d seconds (%s)", int(e.Timeout.Seconds()), e.GotSummary())
}

// GotSummary describes whether partial stdout arrived before timeout.
func (e *TimeoutError) GotSummary() string {
	if e.OutputLen > 0 {
		return fmt.Sprintf("partial output (%d bytes)", e.OutputLen)
	}
	return "no output"
}

// DumpOptions configures a headless browser --dump-dom invocation.
type DumpOptions struct {
	Browser             string
	URL                 string
	ProfileDir          string
	WindowSize          string
	VirtualTimeBudgetMs int
	ExtraArgs           []string
	Timeout             time.Duration
	WaitForEOF          bool
	RawStderr           *string
}

type safeBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (s *safeBuffer) write(p []byte) {
	s.mu.Lock()
	_, _ = s.buf.Write(p)
	s.mu.Unlock()
}

func (s *safeBuffer) snapshot() ([]byte, int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]byte, s.buf.Len())
	copy(out, s.buf.Bytes())
	return out, len(out)
}

func hasClosingHTML(data []byte) bool {
	trimmed := bytes.TrimRight(data, " \t\r\n")
	return bytes.HasSuffix(trimmed, []byte("</html>"))
}

func formatStderrTail(raw []byte) string {
	lines := strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n")
	nonEmpty := make([]string, 0, len(lines))
	for _, l := range lines {
		if l != "" {
			nonEmpty = append(nonEmpty, l)
		}
	}
	if len(nonEmpty) > 3 {
		nonEmpty = nonEmpty[len(nonEmpty)-3:]
	}
	return strings.Join(nonEmpty, " ")
}

// DumpDOM runs headless Chromium/Edge with --dump-dom and returns (domHTML, stderrTail, err).
// Once </html> arrives on stdout, if WaitForEOF is false and stdout does not close within a short
// grace window (e.g., a lingering detached child process on Windows), the process tree is terminated
// and the captured DOM is returned cleanly without hanging.
func DumpDOM(ctx context.Context, opts DumpOptions) (string, string, error) {
	timeout := opts.Timeout
	if timeout <= 0 {
		timeout = 120 * time.Second
	}

	args := make([]string, 0, 12+len(opts.ExtraArgs))
	args = append(args, "--headless=new")
	if runtime.GOOS != "windows" {
		args = append(args, "--no-sandbox")
	}
	args = append(args,
		"--disable-gpu",
		"--no-first-run",
		"--no-default-browser-check",
		"--user-data-dir="+opts.ProfileDir,
	)
	if opts.WindowSize != "" {
		args = append(args, "--window-size="+opts.WindowSize)
	}
	budget := opts.VirtualTimeBudgetMs
	if budget <= 0 {
		budget = 20000
	}
	args = append(args, fmt.Sprintf("--virtual-time-budget=%d", budget))
	args = append(args, opts.ExtraArgs...)
	args = append(args, "--dump-dom", opts.URL)

	outR, outW, err := os.Pipe()
	if err != nil {
		return "", "", fmt.Errorf("create stdout pipe: %w", err)
	}
	errR, errW, err := os.Pipe()
	if err != nil {
		_ = outR.Close()
		_ = outW.Close()
		return "", "", fmt.Errorf("create stderr pipe: %w", err)
	}

	cmd := exec.CommandContext(ctx, opts.Browser, args...)
	configureProcessGroup(cmd)
	if runtime.GOOS == "linux" {
		// Prevent headless Chromium from moving itself out of systemd slices via user D-Bus.
		cmd.Env = append(os.Environ(), "DBUS_SESSION_BUS_ADDRESS=disabled:")
	}
	cmd.Stdout = outW
	cmd.Stderr = errW

	if startErr := cmd.Start(); startErr != nil {
		_ = outR.Close()
		_ = outW.Close()
		_ = errR.Close()
		_ = errW.Close()
		return "", "", startErr
	}
	_ = outW.Close()
	_ = errW.Close()

	var outBuf, errBuf safeBuffer
	outEOF := make(chan struct{})
	errEOF := make(chan struct{})
	htmlSeen := make(chan struct{}, 1)
	sentHTML := false

	go func() {
		defer close(outEOF)
		chunk := make([]byte, 32*1024)
		for {
			n, rErr := outR.Read(chunk)
			if n > 0 {
				outBuf.write(chunk[:n])
				if !sentHTML {
					snap, _ := outBuf.snapshot()
					if hasClosingHTML(snap) {
						sentHTML = true
						htmlSeen <- struct{}{}
					}
				}
			}
			if rErr != nil {
				return
			}
		}
	}()

	go func() {
		defer close(errEOF)
		chunk := make([]byte, 16*1024)
		for {
			n, rErr := errR.Read(chunk)
			if n > 0 {
				errBuf.write(chunk[:n])
			}
			if rErr != nil {
				return
			}
		}
	}()

	reapDone := make(chan struct{})
	go func() {
		_ = cmd.Wait()
		close(reapDone)
	}()

	cleanup := func(forceKill bool) {
		if forceKill {
			killProcessTree(cmd)
		}
		_ = outR.Close()
		_ = errR.Close()
		select {
		case <-errEOF:
		case <-time.After(300 * time.Millisecond):
		}
		select {
		case <-reapDone:
		case <-time.After(300 * time.Millisecond):
		}
	}

	recordStderr := func(errBytes []byte) string {
		if opts.RawStderr != nil {
			*opts.RawStderr = string(errBytes)
		}
		return formatStderrTail(errBytes)
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()

	select {
	case <-outEOF:
		cleanup(false)
		domBytes, _ := outBuf.snapshot()
		errBytes, _ := errBuf.snapshot()
		return string(domBytes), recordStderr(errBytes), nil

	case <-htmlSeen:
		if opts.WaitForEOF {
			select {
			case <-outEOF:
				cleanup(false)
				domBytes, _ := outBuf.snapshot()
				errBytes, _ := errBuf.snapshot()
				return string(domBytes), recordStderr(errBytes), nil
			case <-timer.C:
				cleanup(true)
				_, outLen := outBuf.snapshot()
				errBytes, _ := errBuf.snapshot()
				tail := recordStderr(errBytes)
				return "", tail, &TimeoutError{Timeout: timeout, OutputLen: outLen, StderrTail: tail}
			}
		}
		// Give the browser a brief grace period to close stdout naturally before terminating lingering children.
		select {
		case <-outEOF:
			cleanup(false)
		case <-time.After(200 * time.Millisecond):
			cleanup(true)
		}
		domBytes, _ := outBuf.snapshot()
		errBytes, _ := errBuf.snapshot()
		return string(domBytes), recordStderr(errBytes), nil

	case <-timer.C:
		cleanup(true)
		_, outLen := outBuf.snapshot()
		errBytes, _ := errBuf.snapshot()
		tail := recordStderr(errBytes)
		return "", tail, &TimeoutError{Timeout: timeout, OutputLen: outLen, StderrTail: tail}

	case <-ctx.Done():
		cleanup(true)
		errBytes, _ := errBuf.snapshot()
		return "", recordStderr(errBytes), ctx.Err()
	}
}
