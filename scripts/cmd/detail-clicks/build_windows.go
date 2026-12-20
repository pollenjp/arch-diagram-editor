//go:build windows

package main

import (
	"context"
	"os/exec"
	"path/filepath"
)

func buildHTML(ctx context.Context, repoRoot, srcJSON, outHTML string) error {
	shell := "pwsh"
	if _, err := exec.LookPath(shell); err != nil {
		shell = "powershell"
	}
	cmd := exec.CommandContext(ctx, shell, "-NoProfile", "-NonInteractive", "-File", //nolint:gosec // G702: invokes repo build script
		filepath.Join(repoRoot, "scripts", "build.ps1"), srcJSON, outHTML)
	return cmd.Run()
}

func fileURL(absPath string) string {
	return "file:///" + filepath.ToSlash(absPath)
}
