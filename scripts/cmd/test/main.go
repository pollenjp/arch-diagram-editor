// Command test runs the headless Chromium/Edge DOM, security NetLog/CDP, and CLI
// end-to-end test suite for pJPD.
//
//	go tool test [--browser <path>] [--keep]
//	PJPD_KEEP=1 go tool test
package main

import (
	"context"
	"os"

	"github.com/pollenjp/pjpd/scripts/internal/e2etest"
)

func main() {
	if code, handled := e2etest.MaybeRunFakeBrowser(); handled {
		os.Exit(code)
	}
	os.Exit(e2etest.Run(context.Background(), os.Args[1:], "", os.Stdout, os.Stderr))
}
