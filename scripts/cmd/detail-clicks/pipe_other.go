//go:build !unix

package main

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
)

func startChromiumPipe(_ context.Context, _, _ string, _ io.Writer) (*exec.Cmd, *os.File, *os.File, error) {
	return nil, nil, nil, errors.New("--remote-debugging-pipe (fd 3/4) is only supported on Unix systems")
}
