// Command export renders pJPD diagram JSON files to SVG, PNG, before/after compare.html,
// and animated GIFs via headless Chromium/Edge/Chrome.
//
//	go tool export [--out <dir>] [--scale <n>] [--align] [--compare] [--gif]
//	               [--layers <id,...>] [--no-base] [--hidden dim|hide]
//	               [--route [--write-json]] [--lang ja|en] [--legend | --no-legend]
//	               [--browser <path>] [--timeout <sec>] <diagram>.json...
package main

import (
	"context"
	"os"

	"github.com/pollenjp/pjpd/scripts/internal/export"
)

func main() {
	os.Exit(export.Run(context.Background(), os.Args[1:], "", true, os.Stdout, os.Stderr))
}
