//go:build !windows

package main

import (
	"context"
	"os/exec"
	"path/filepath"
)

func buildHTML(ctx context.Context, repoRoot, srcJSON, outHTML string) error {
	cmd := exec.CommandContext(ctx, filepath.Join(repoRoot, "scripts", "build.sh"), srcJSON, outHTML) //nolint:gosec // G702: invokes repo build script
	return cmd.Run()
}

func fileURL(absPath string) string {
	return "file://" + absPath
}
