// Package export exports pJPD diagram JSON files to SVG, PNG, before/after compare.html,
// and animated GIFs via headless Chromium/Edge/Chrome, with optional auto-routing and JSON write-back.
package export

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/pollenjp/pjpd/scripts/internal/browser"
	"github.com/pollenjp/pjpd/scripts/internal/build"
	"github.com/pollenjp/pjpd/scripts/internal/repo"
)

const compareMark = "__PJPD_COMPARE_IMAGES__"

var exportPreRe = regexp.MustCompile(`(?s)<pre id="pjp-export">(.*?)</pre>`)

// Options holds parsed CLI flags for `go tool export`.
type Options struct {
	OutDir     string
	Scale      int
	Align      bool
	Compare    bool
	GIF        bool
	LayersSet  bool
	Layers     string
	NoBase     bool
	Hidden     string
	Route      bool
	WriteJSON  bool
	Lang       string
	LegendMode string // "", "--legend", or "--no-legend"
	Browser    string
	TimeoutSec int
	JSONs      []string
}

func usageText() string {
	return "Usage: go tool export [--out <dir>] [--scale <n>] [--align] [--compare] [--gif] " +
		"[--layers <id,...>] [--no-base] [--hidden dim|hide] [--route [--write-json]] " +
		"[--lang ja|en] [--legend | --no-legend] [--browser <path>] [--timeout <sec>] <diagram>.json..."
}

type usageError struct {
	msg string
}

func (e *usageError) Error() string {
	return e.msg
}

// ParseArgs parses command-line arguments for `go tool export`.
func ParseArgs(args []string) (Options, error) {
	opts := Options{
		Scale:      2,
		TimeoutSec: 120,
	}
	scaleStr := "2"
	timeoutStr := "120"

	nextVal := func(i *int, inline string, hasInline bool) (string, error) {
		if hasInline {
			return inline, nil
		}
		if *i+1 >= len(args) {
			return "", &usageError{msg: usageText()}
		}
		*i++
		return args[*i], nil
	}

	for i := 0; i < len(args); i++ {
		arg := args[i]
		if arg == "--" {
			opts.JSONs = append(opts.JSONs, args[i+1:]...)
			break
		}
		if arg == "-h" || arg == "--help" {
			return opts, &usageError{msg: usageText()}
		}
		if !strings.HasPrefix(arg, "-") || arg == "-" {
			opts.JSONs = append(opts.JSONs, arg)
			continue
		}

		name, inline, hasInline := strings.Cut(arg, "=")
		switch name {
		case "--out":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			opts.OutDir = v
		case "--scale":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			scaleStr = v
		case "--align":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.Align = true
		case "--compare":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.Compare = true
		case "--gif":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.GIF = true
		case "--layers":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			opts.LayersSet = true
			opts.Layers = v
		case "--no-base":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.NoBase = true
		case "--hidden":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			opts.Hidden = v
		case "--route":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.Route = true
		case "--write-json":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			opts.WriteJSON = true
		case "--lang":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			opts.Lang = v
		case "--legend", "--no-legend":
			if hasInline {
				return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
			}
			if opts.LegendMode != "" && opts.LegendMode != name {
				return opts, &usageError{msg: "--legend and --no-legend cannot be used together"}
			}
			opts.LegendMode = name
		case "--browser":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			opts.Browser = v
		case "--timeout":
			v, err := nextVal(&i, inline, hasInline)
			if err != nil {
				return opts, err
			}
			timeoutStr = v
		default:
			return opts, &usageError{msg: "Unknown argument: " + arg + "\n" + usageText()}
		}
	}

	if len(opts.JSONs) == 0 {
		return opts, &usageError{msg: usageText()}
	}
	scaleVal, err := strconv.Atoi(scaleStr)
	if err != nil || len(scaleStr) != 1 || scaleVal < 1 || scaleVal > 8 {
		return opts, &usageError{msg: "--scale must be an integer between 1 and 8: " + scaleStr}
	}
	opts.Scale = scaleVal

	timeoutVal, err := strconv.Atoi(timeoutStr)
	if err != nil || timeoutVal < 1 || timeoutVal > 3600 {
		return opts, &usageError{msg: "--timeout must be an integer between 1 and 3600: " + timeoutStr}
	}
	opts.TimeoutSec = timeoutVal

	if opts.Hidden != "" && opts.Hidden != "dim" && opts.Hidden != "hide" {
		return opts, &usageError{msg: "--hidden must be dim or hide: " + opts.Hidden}
	}
	if opts.Lang != "" && opts.Lang != "ja" && opts.Lang != "en" {
		return opts, &usageError{msg: "--lang must be ja or en: " + opts.Lang}
	}
	if (opts.Compare || opts.GIF) && len(opts.JSONs) < 2 {
		return opts, &usageError{msg: "--compare and --gif require at least 2 diagrams"}
	}
	if opts.WriteJSON && !opts.Route {
		return opts, &usageError{msg: "--write-json requires --route"}
	}

	return opts, nil
}

func diagramStem(path string) string {
	base := filepath.Base(path)
	if len(base) >= 5 && strings.EqualFold(base[len(base)-5:], ".json") {
		return base[:len(base)-5]
	}
	return base
}

func parseExportFields(dom string) map[string]string {
	fields := make(map[string]string)
	m := exportPreRe.FindStringSubmatch(dom)
	if m == nil {
		return fields
	}
	for _, rawLine := range strings.Split(m[1], "\n") {
		line := strings.TrimRight(rawLine, "\r")
		if line == "" {
			continue
		}
		k, v, found := strings.Cut(line, " ")
		if !found {
			if _, exists := fields[line]; !exists {
				fields[line] = ""
			}
		} else if _, exists := fields[k]; !exists {
			fields[k] = v
		}
	}
	return fields
}

func parseFourInts(s string) ([4]int, error) {
	var out [4]int
	parts := strings.Fields(s)
	if len(parts) != 4 {
		return out, fmt.Errorf("invalid bounding box %q", s)
	}
	for i, p := range parts {
		v, err := strconv.Atoi(p)
		if err != nil {
			return out, fmt.Errorf("invalid bounding box %q: %w", s, err)
		}
		out[i] = v
	}
	return out, nil
}

func marshalStringNoEscape(s string) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(s)
	return strings.TrimSuffix(buf.String(), "\n")
}

// Run executes `go tool export` and returns the process exit code (0, 1, or 2).
func Run(ctx context.Context, args []string, repoRoot string, allowNixReexec bool, stdout, stderr io.Writer) int {
	opts, err := ParseArgs(args)
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 2
	}

	if repoRoot == "" {
		repoRoot, err = repo.FindRoot()
		if err != nil {
			_, _ = fmt.Fprintln(stderr, err)
			return 1
		}
	}

	browserBin, err := browser.Resolve(opts.Browser)
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 1
	}
	magickBin := ""
	if opts.GIF {
		magickBin = browser.ResolveMagick()
	}

	needBrowser := browserBin == ""
	needMagick := opts.GIF && magickBin == ""
	if (needBrowser && opts.Browser == "") || needMagick {
		if allowNixReexec {
			if code, reexeced := browser.MaybeReexecNix(ctx, repoRoot, "PJPD_EXPORT_REEXEC", args, os.Stdin, stdout, stderr); reexeced {
				return code
			}
		}
	}
	if browserBin == "" {
		_, _ = fmt.Fprintln(stderr, "Chromium/Edge/Chrome (and ImageMagick 'magick' for --gif) not found. Pass --browser <path> or set PJPD_BROWSER.")
		return 1
	}
	if opts.GIF && magickBin == "" {
		_, _ = fmt.Fprintln(stderr, "ImageMagick 'magick' not found (required for --gif).")
		return 1
	}

	stems := make([]string, 0, len(opts.JSONs))
	seenStems := make(map[string]bool, len(opts.JSONs))
	for _, j := range opts.JSONs {
		info, statErr := os.Stat(j)
		if statErr != nil || info.IsDir() {
			_, _ = fmt.Fprintf(stderr, "Diagram JSON not found: %s\n", j)
			return 1
		}
		stem := diagramStem(j)
		if opts.OutDir != "" && seenStems[stem] {
			_, _ = fmt.Fprintf(stderr, "Duplicate diagram stem with --out would overwrite output: %s\n", stem)
			return 1
		}
		seenStems[stem] = true
		stems = append(stems, stem)
	}
	if opts.OutDir != "" {
		if mkErr := os.MkdirAll(opts.OutDir, 0o750); mkErr != nil {
			_, _ = fmt.Fprintf(stderr, "failed to create output directory %s: %v\n", opts.OutDir, mkErr)
			return 1
		}
	}

	work, err := os.MkdirTemp("", "pjpd-export.*")
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "failed to create temp directory: %v\n", err)
		return 1
	}
	defer func() { _ = os.RemoveAll(work) }()

	runs := 0
	runPage := func(jsonPath, hash string) (map[string]string, error) {
		runs++
		htmlPath := filepath.Join(work, fmt.Sprintf("page-%d.html", runs))
		profileDir := filepath.Join(work, fmt.Sprintf("profile-%d", runs))
		if _, bErr := build.Build(repoRoot, jsonPath, htmlPath); bErr != nil {
			return nil, bErr
		}
		pageURL := repo.FileURL(htmlPath) + "#" + hash
		dom, errTail, dErr := browser.DumpDOM(ctx, browser.DumpOptions{
			Browser:    browserBin,
			URL:        pageURL,
			ProfileDir: profileDir,
			Timeout:    time.Duration(opts.TimeoutSec) * time.Second,
		})
		if dErr != nil {
			var te *browser.TimeoutError
			if errors.As(dErr, &te) {
				return nil, fmt.Errorf(
					"%s: Browser timed out after %d seconds (%s; adjust with --timeout. %s stderr: %s)",
					jsonPath, opts.TimeoutSec, te.GotSummary(), browserBin, errTail,
				)
			}
			return nil, fmt.Errorf("%s: failed to run browser (%s: %w; stderr: %s)", jsonPath, browserBin, dErr, errTail)
		}
		fields := parseExportFields(dom)
		if _, ok := fields["done"]; !ok {
			return nil, fmt.Errorf("%s: failed to read export result (%s: %s)", jsonPath, browserBin, errTail)
		}
		if errB64, hasErr := fields["error"]; hasErr && errB64 != "" {
			decoded, decErr := base64.StdEncoding.DecodeString(errB64)
			if decErr != nil {
				return nil, fmt.Errorf("%s: %s", jsonPath, errB64)
			}
			return nil, fmt.Errorf("%s: %s", jsonPath, string(decoded))
		}
		return fields, nil
	}

	var extraHash strings.Builder
	if opts.LayersSet {
		extraHash.WriteString(";layers=")
		extraHash.WriteString(opts.Layers)
	}
	if opts.NoBase {
		extraHash.WriteString(";base=0")
	}
	if opts.Hidden != "" {
		extraHash.WriteString(";hidden=")
		extraHash.WriteString(opts.Hidden)
	}
	if opts.Lang != "" {
		extraHash.WriteString(";lang=")
		extraHash.WriteString(opts.Lang)
	}
	legendMode := opts.LegendMode
	if legendMode == "" && (opts.Align || opts.Compare || opts.GIF) {
		legendMode = "--no-legend"
	}
	switch legendMode {
	case "--legend":
		extraHash.WriteString(";legend=1")
	case "--no-legend":
		extraHash.WriteString(";legend=0")
	}
	if opts.Route {
		extraHash.WriteString(";route")
	}

	frameArg := ""
	if opts.Align {
		var x0, y0, x1, y1 int
		for idx, j := range opts.JSONs {
			fields, pErr := runPage(j, "pjp-export;measure"+extraHash.String())
			if pErr != nil {
				_, _ = fmt.Fprintln(stderr, pErr)
				return 1
			}
			box, bErr := parseFourInts(fields["box"])
			if bErr != nil {
				_, _ = fmt.Fprintf(stderr, "%s: %v\n", j, bErr)
				return 1
			}
			bx, by, bw, bh := box[0], box[1], box[2], box[3]
			if idx == 0 {
				x0, y0, x1, y1 = bx, by, bx+bw, by+bh
			} else {
				x0 = min(x0, bx)
				y0 = min(y0, by)
				x1 = max(x1, bx+bw)
				y1 = max(y1, by+bh)
			}
		}
		frameArg = fmt.Sprintf("%d,%d,%d,%d", x0, y0, x1-x0, y1-y0)
		_, _ = fmt.Fprintf(stdout, "# aligned frame: x %d, y %d, w %d, h %d\n", x0, y0, x1-x0, y1-y0)
	}

	if opts.WriteJSON {
		extraHash.WriteString(";write")
	}

	pngs := make([]string, 0, len(opts.JSONs))
	pngRaw := make([][]byte, 0, len(opts.JSONs))
	sizes := make([]string, 0, len(opts.JSONs))

	for i, j := range opts.JSONs {
		stem := stems[i]
		dir := opts.OutDir
		if dir == "" {
			dir = filepath.Dir(j)
		}
		var hash string
		if frameArg != "" {
			hash = fmt.Sprintf("pjp-export;scale=%d;frame=%s%s", opts.Scale, frameArg, extraHash.String())
		} else {
			hash = fmt.Sprintf("pjp-export;scale=%d%s", opts.Scale, extraHash.String())
		}
		fields, pErr := runPage(j, hash)
		if pErr != nil {
			_, _ = fmt.Fprintln(stderr, pErr)
			return 1
		}

		if (frameArg != "" || opts.WriteJSON) && fields["json"] != "" && fields["json"] != "-" {
			jsonBytes, decErr := base64.StdEncoding.DecodeString(fields["json"])
			if decErr != nil {
				_, _ = fmt.Fprintf(stderr, "%s: decode updated JSON: %v\n", j, decErr)
				return 1
			}
			//nolint:gosec // G306: diagram JSON written back in place preserves standard readable permissions
			if wErr := os.WriteFile(j, jsonBytes, 0o644); wErr != nil {
				_, _ = fmt.Fprintf(stderr, "%s: write updated JSON: %v\n", j, wErr)
				return 1
			}
			_, _ = fmt.Fprintf(stdout, "%s (updated %s)\n", j, fields["changed"])
			htmlPath := build.DefaultOutPath(j)
			if fi, stErr := os.Stat(htmlPath); stErr == nil && !fi.IsDir() {
				if _, rbErr := build.Build(repoRoot, j, htmlPath); rbErr != nil {
					_, _ = fmt.Fprintf(stderr, "%s: rebuild HTML: %v\n", htmlPath, rbErr)
					return 1
				}
				_, _ = fmt.Fprintf(stdout, "%s (rebuilt)\n", htmlPath)
			}
		}

		svgBytes, decErr := base64.StdEncoding.DecodeString(fields["svg"])
		if decErr != nil {
			_, _ = fmt.Fprintf(stderr, "%s: decode SVG: %v\n", j, decErr)
			return 1
		}
		pngBytes, decErr := base64.StdEncoding.DecodeString(fields["png"])
		if decErr != nil {
			_, _ = fmt.Fprintf(stderr, "%s: decode PNG: %v\n", j, decErr)
			return 1
		}

		svgPath := filepath.Join(dir, stem+".svg")
		pngPath := filepath.Join(dir, stem+".png")
		//nolint:gosec // G306: exported SVG is a user-facing image artifact
		if wErr := os.WriteFile(svgPath, svgBytes, 0o644); wErr != nil {
			_, _ = fmt.Fprintf(stderr, "write %s: %v\n", svgPath, wErr)
			return 1
		}
		//nolint:gosec // G306: exported PNG is a user-facing image artifact
		if wErr := os.WriteFile(pngPath, pngBytes, 0o644); wErr != nil {
			_, _ = fmt.Fprintf(stderr, "write %s: %v\n", pngPath, wErr)
			return 1
		}

		pngs = append(pngs, pngPath)
		pngRaw = append(pngRaw, pngBytes)
		sizes = append(sizes, fields["size"])
		_, _ = fmt.Fprintln(stdout, svgPath)
		_, _ = fmt.Fprintf(stdout, "%s (%s px, frame %s)\n", pngPath, strings.ReplaceAll(fields["size"], " ", "x"), fields["frame"])
	}

	outBaseDir := opts.OutDir
	if outBaseDir == "" {
		outBaseDir = filepath.Dir(opts.JSONs[0])
	}

	if opts.Compare {
		for _, s := range sizes[1:] {
			if s != sizes[0] {
				_, _ = fmt.Fprintf(stderr, "# Note: image sizes differ (%s). Use --align or a shared frame in JSON to align them.\n", strings.Join(sizes, ", "))
				break
			}
		}
		items := make([]string, 0, len(pngs))
		for i, raw := range pngRaw {
			item := `{"name":` + marshalStringNoEscape(stems[i]) + `,"png":"data:image/png;base64,` + base64.StdEncoding.EncodeToString(raw) + `"}`
			items = append(items, item)
		}
		tplPath := filepath.Join(repoRoot, "assets", "compare.html")
		tplRaw, rErr := os.ReadFile(tplPath)
		if rErr != nil {
			_, _ = fmt.Fprintf(stderr, "read %s: %v\n", tplPath, rErr)
			return 1
		}
		tpl := strings.TrimRight(strings.TrimPrefix(string(tplRaw), "\xef\xbb\xbf"), "\r\n")
		before, after, found := strings.Cut(tpl, compareMark)
		if !found {
			_, _ = fmt.Fprintf(stderr, "Template missing placeholder %s: %s\n", compareMark, tplPath)
			return 1
		}
		cmpPath := filepath.Join(outBaseDir, "compare.html")
		cmpHTML := before + "[" + strings.Join(items, ",") + "]" + after + "\n"
		//nolint:gosec // G306: compare.html is a user-facing standalone viewer
		if wErr := os.WriteFile(cmpPath, []byte(cmpHTML), 0o644); wErr != nil {
			_, _ = fmt.Fprintf(stderr, "write %s: %v\n", cmpPath, wErr)
			return 1
		}
		_, _ = fmt.Fprintln(stdout, cmpPath)
	}

	if opts.GIF {
		gifPath := filepath.Join(outBaseDir, "compare.gif")
		magickArgs := make([]string, 0, 5+len(pngs))
		magickArgs = append(magickArgs, "-delay", "120", "-loop", "0")
		magickArgs = append(magickArgs, pngs...)
		magickArgs = append(magickArgs, gifPath)
		cmd := exec.CommandContext(ctx, magickBin, magickArgs...)
		cmd.Stderr = stderr
		if mErr := cmd.Run(); mErr != nil {
			_, _ = fmt.Fprintf(stderr, "magick failed: %v\n", mErr)
			return 1
		}
		_, _ = fmt.Fprintln(stdout, gifPath)
	}

	return 0
}
