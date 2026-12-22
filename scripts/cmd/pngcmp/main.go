// Command pngcmp compares pixels in a rectangular region of two PNG images.
//
//	go tool pngcmp <a>.png <b>.png <x> <y> <w> <h>
package main

import (
	"os"

	"github.com/pollenjp/pjpd/scripts/internal/pngcmp"
)

func main() {
	os.Exit(pngcmp.Run(os.Args[1:], os.Stdout, os.Stderr))
}
