//go:build unix

package detailclicks

import (
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
)

// PipeSupported reports whether --remote-debugging-pipe (fd 3/4) is available on this OS.
const PipeSupported = true

func startChromiumPipe(ctx context.Context, exe, userDataDir string, log io.Writer) (*exec.Cmd, *os.File, *os.File, error) {
	cmdR, cmdW, err := os.Pipe()
	if err != nil {
		return nil, nil, nil, fmt.Errorf("create command pipe: %w", err)
	}
	resR, resW, err := os.Pipe()
	if err != nil {
		_ = cmdR.Close()
		_ = cmdW.Close()
		return nil, nil, nil, fmt.Errorf("create response pipe: %w", err)
	}

	args := []string{
		"--headless=new",
		"--no-sandbox",
		"--disable-gpu",
		"--no-first-run",
		"--no-default-browser-check",
		"--user-data-dir=" + userDataDir,
		"--window-size=1400,900",
		"--remote-debugging-pipe",
		"about:blank",
	}
	cmd := exec.CommandContext(ctx, exe, args...) //nolint:gosec // G702: browser executable path is provided by CLI caller
	if runtime.GOOS == "linux" {
		cmd.Env = append(os.Environ(), "DBUS_SESSION_BUS_ADDRESS=disabled:")
	}
	cmd.Stdin = nil
	cmd.Stdout = log
	cmd.Stderr = log
	// ExtraFiles[0] becomes fd 3 (commands in), ExtraFiles[1] becomes fd 4 (replies/events out).
	cmd.ExtraFiles = []*os.File{cmdR, resW}

	if err := cmd.Start(); err != nil {
		_ = cmdR.Close()
		_ = cmdW.Close()
		_ = resR.Close()
		_ = resW.Close()
		return nil, nil, nil, fmt.Errorf("start chromium: %w", err)
	}
	_ = cmdR.Close()
	_ = resW.Close()
	return cmd, cmdW, resR, nil
}
