// Command detail-clicks tests real clicks in the HTML description panel of pJPD
// over Chromium's DevTools protocol pipe (--remote-debugging-pipe).
//
//	go tool detail-clicks <chromium> <work dir>
package main

import (
	"os"

	"github.com/pollenjp/pjpd/scripts/internal/detailclicks"
)

func main() {
	os.Exit(detailclicks.Run(os.Args[1:], "", os.Stdout, os.Stderr))
}
