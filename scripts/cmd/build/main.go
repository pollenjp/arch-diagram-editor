// Command build embeds a diagram JSON and every examples/*.json into index.html
// to create a standalone offline pJPD HTML file.
//
//	go tool build <diagram>.json [<output>.html]
package main

import (
	"os"

	"github.com/pollenjp/pjpd/scripts/internal/build"
)

func main() {
	os.Exit(build.Run(os.Args[1:], "", os.Stdout, os.Stderr))
}
