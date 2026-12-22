// Package e2etest implements the full headless browser and CLI end-to-end test suite for pJPD.
package e2etest

import (
	"bytes"
	"context"
	"fmt"
	stdhtml "html"
	"image/gif"
	"image/png"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/pollenjp/pjpd/scripts/internal/browser"
	"github.com/pollenjp/pjpd/scripts/internal/build"
	"github.com/pollenjp/pjpd/scripts/internal/detailclicks"
	"github.com/pollenjp/pjpd/scripts/internal/export"
	"github.com/pollenjp/pjpd/scripts/internal/pngcmp"
	"github.com/pollenjp/pjpd/scripts/internal/repo"
	"github.com/pollenjp/pjpd/scripts/internal/testutil"
)

const (
	fakeModeEnv    = "PJPD_TEST_FAKE_BROWSER_MODE"
	fakeRealBinEnv = "PJPD_TEST_REAL_BROWSER"
)

var (
	testResultRe   = regexp.MustCompile(`(?s)<pre id="test-result">(.*?)</pre>`)
	probeHostRe    = regexp.MustCompile(`[a-z0-9-]+\.probe\.invalid`)
	residualHostRe = regexp.MustCompile(`[a-z0-9-]+\.residual\.invalid`)
	rootViewBoxRe  = regexp.MustCompile(`viewBox="([^"]*)"`)
)

// MaybeRunFakeBrowser intercepts execution when the test binary is invoked as a fake
// browser wrapper for detached/lingering/timeout process-resilience tests.
func MaybeRunFakeBrowser() (int, bool) {
	mode := os.Getenv(fakeModeEnv)
	if mode == "" {
		return 0, false
	}
	realBin := os.Getenv(fakeRealBinEnv)
	selfExe, err := os.Executable()
	if err != nil {
		return 2, true
	}

	envWithoutMode := func(newMode string) []string {
		out := make([]string, 0, len(os.Environ())+1)
		for _, kv := range os.Environ() {
			if !strings.HasPrefix(kv, fakeModeEnv+"=") {
				out = append(out, kv)
			}
		}
		if newMode != "" {
			out = append(out, fakeModeEnv+"="+newMode)
		}
		return out
	}

	switch mode {
	case "late":
		child := exec.CommandContext(context.Background(), selfExe, os.Args[1:]...) //nolint:gosec // G702: test fake-browser wrapper re-invokes own binary
		child.Env = envWithoutMode("child-late")
		child.Stdout = os.Stdout
		child.Stderr = os.Stderr
		if err := child.Start(); err != nil {
			return 2, true
		}
		return 0, true
	case "child-late":
		time.Sleep(1500 * time.Millisecond)
		cmd := exec.CommandContext(context.Background(), realBin, os.Args[1:]...) //nolint:gosec // G702: test fake-browser wrapper delegates to resolved browser binary
		cmd.Env = envWithoutMode("")
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			return 1, true
		}
		return 0, true
	case "linger":
		cmd := exec.CommandContext(context.Background(), realBin, os.Args[1:]...) //nolint:gosec // G702: test fake-browser wrapper delegates to resolved browser binary
		cmd.Env = envWithoutMode("")
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		_ = cmd.Run()

		sleeper := exec.CommandContext(context.Background(), selfExe)
		sleeper.Env = envWithoutMode("child-sleep")
		sleeper.Stdout = os.Stdout
		sleeper.Stderr = os.Stderr
		_ = sleeper.Start()
		return 0, true
	case "child-sleep", "silent":
		time.Sleep(20 * time.Second)
		return 0, true
	default:
		return 2, true
	}
}

type options struct {
	browser string
	keep    bool
}

type cliUsageError struct {
	msg string
}

func (e *cliUsageError) Error() string {
	return e.msg
}

func parseArgs(args []string) (options, error) {
	const usage = "Usage: go tool test [--browser <path>] [--keep]"
	var opts options
	opts.keep = os.Getenv("PJPD_KEEP") != "" || os.Getenv("ARCH_DIAGRAM_KEEP") != ""

	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "-h", "--help":
			return opts, &cliUsageError{msg: usage}
		case "--keep":
			opts.keep = true
		case "--browser":
			if i+1 >= len(args) {
				return opts, &cliUsageError{msg: usage}
			}
			i++
			opts.browser = args[i]
		default:
			if strings.HasPrefix(args[i], "--browser=") {
				opts.browser = strings.TrimPrefix(args[i], "--browser=")
				continue
			}
			return opts, &cliUsageError{msg: "Unknown argument: " + args[i] + "\n" + usage}
		}
	}
	return opts, nil
}

type runner struct {
	ctx        context.Context
	repoRoot   string
	browserBin string
	work       string
	testJS     string
	stdout     io.Writer
	stderr     io.Writer
	failed     int
}

func escapeAngles(s string) string {
	return strings.ReplaceAll(s, "<", `\u003c`)
}

func copyFile(src, dst string) error {
	data, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	return os.WriteFile(dst, data, 0o600)
}

func filesEqual(a, b string) bool {
	ba, errA := os.ReadFile(a)
	bb, errB := os.ReadFile(b)
	return errA == nil && errB == nil && bytes.Equal(ba, bb)
}

func pngDimensions(path string) (int, int, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = f.Close() }()
	cfg, err := png.DecodeConfig(f)
	if err != nil {
		return 0, 0, err
	}
	return cfg.Width, cfg.Height, nil
}

func (r *runner) check(label string, ok bool) {
	if ok {
		_, _ = fmt.Fprintf(r.stdout, "ok - %s\n", label)
		return
	}
	_, _ = fmt.Fprintf(r.stdout, "not ok - %s\n", label)
	r.failed++
}

func (r *runner) mustBuild(srcJSON, outHTML string) {
	if _, err := build.Build(r.repoRoot, srcJSON, outHTML); err != nil {
		_, _ = fmt.Fprintf(r.stdout, "not ok - build %s: %v\n", filepath.Base(outHTML), err)
		r.failed++
	}
}

func (r *runner) inject(pagePath, suite, pre string) {
	raw, err := os.ReadFile(pagePath)
	if err != nil {
		_, _ = fmt.Fprintf(r.stdout, "not ok - read %s: %v\n", filepath.Base(pagePath), err)
		r.failed++
		return
	}
	htmlStr := strings.TrimRight(string(raw), "\r\n")
	if pre != "" {
		beforeHead, afterHead, ok := strings.Cut(htmlStr, "<head>")
		if !ok {
			_, _ = fmt.Fprintf(r.stdout, "not ok - inject %s: missing <head>\n", suite)
			r.failed++
			return
		}
		htmlStr = beforeHead + "<head><script>" + pre + "</script>" + afterHead
	}
	idx := strings.LastIndex(htmlStr, "</body>")
	if idx < 0 {
		_, _ = fmt.Fprintf(r.stdout, "not ok - inject %s: missing </body>\n", suite)
		r.failed++
		return
	}
	injected := htmlStr[:idx] +
		"<script>window.ARCH_TEST='" + suite + "'</script><script>" + r.testJS + "</script></body>" +
		htmlStr[idx+len("</body>"):] + "\n"
	if err := os.WriteFile(pagePath, []byte(injected), 0o600); err != nil {
		_, _ = fmt.Fprintf(r.stdout, "not ok - write %s: %v\n", filepath.Base(pagePath), err)
		r.failed++
	}
}

func lastNonTrailingLines(s string, maxLines int) []string {
	normalized := strings.TrimRight(strings.ReplaceAll(s, "\r\n", "\n"), "\n")
	if normalized == "" {
		return nil
	}
	lines := strings.Split(normalized, "\n")
	if len(lines) > maxLines {
		lines = lines[len(lines)-maxLines:]
	}
	return lines
}

func (r *runner) dumpPageDiagnostics(suiteName, dumpPath, errPath, dom, rawStderr string, attempts int) {
	_, _ = fmt.Fprintf(r.stdout, "# diag %s: attempts=%d, dump_bytes=%d\n", suiteName, attempts, len(dom))
	if errLines := lastNonTrailingLines(rawStderr, 40); len(errLines) > 0 {
		_, _ = fmt.Fprintf(r.stdout, "# diag %s: last 40 lines of stderr (%s):\n", suiteName, errPath)
		for _, l := range errLines {
			_, _ = fmt.Fprintf(r.stdout, "# stderr: %s\n", l)
		}
	} else {
		_, _ = fmt.Fprintf(r.stdout, "# diag %s: stderr is empty (%s)\n", suiteName, errPath)
	}
	if domLines := lastNonTrailingLines(dom, 20); len(domLines) > 0 {
		_, _ = fmt.Fprintf(r.stdout, "# diag %s: last 20 lines of dom (%s):\n", suiteName, dumpPath)
		for _, l := range domLines {
			_, _ = fmt.Fprintf(r.stdout, "# dom: %s\n", l)
		}
	} else {
		_, _ = fmt.Fprintf(r.stdout, "# diag %s: dom dump is empty (%s)\n", suiteName, dumpPath)
	}
}

func (r *runner) runPage(suiteName, pagePath, query, size string, extraArgs ...string) {
	if size == "" {
		size = "1400,900"
	}
	waitForEOF := false
	for _, a := range extraArgs {
		if strings.HasPrefix(a, "--log-net-log=") {
			waitForEOF = true
			break
		}
	}

	dumpPath := filepath.Join(r.work, suiteName+".dom.html")
	errPath := filepath.Join(r.work, suiteName+".stderr")
	pageURL := repo.FileURL(pagePath) + query

	const maxAttempts = 3
	var (
		dom          string
		rawStderr    string
		attemptsUsed int
		unescaped    string
		hasResult    bool
		sawDone      bool
	)
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		attemptsUsed = attempt
		rawStderr = ""
		var errTail string
		dom, errTail, _ = browser.DumpDOM(r.ctx, browser.DumpOptions{
			Browser:             r.browserBin,
			URL:                 pageURL,
			ProfileDir:          filepath.Join(r.work, fmt.Sprintf("profile-%s-%d", suiteName, attempt)),
			WindowSize:          size,
			VirtualTimeBudgetMs: 60000,
			ExtraArgs:           extraArgs,
			Timeout:             120 * time.Second,
			WaitForEOF:          waitForEOF,
			RawStderr:           &rawStderr,
		})
		if rawStderr == "" && errTail != "" {
			rawStderr = errTail
		}
		hasResult = false
		sawDone = false
		unescaped = ""
		if m := testResultRe.FindStringSubmatch(dom); m != nil && strings.TrimSpace(m[1]) != "" {
			hasResult = true
			unescaped = stdhtml.UnescapeString(m[1])
			for _, rawLine := range strings.Split(unescaped, "\n") {
				if strings.TrimRight(rawLine, "\r") == "# done" {
					sawDone = true
					break
				}
			}
		}
		if hasResult && sawDone {
			break
		}
	}
	_ = os.WriteFile(dumpPath, []byte(dom), 0o600)
	_ = os.WriteFile(errPath, []byte(rawStderr), 0o600)

	_, _ = fmt.Fprintf(r.stdout, "## %s\n", suiteName)
	if !hasResult {
		_, _ = fmt.Fprintf(r.stdout, "not ok - %s: missing #test-result (%s and %s)\n", suiteName, dumpPath, errPath)
		r.dumpPageDiagnostics(suiteName, dumpPath, errPath, dom, rawStderr, attemptsUsed)
		r.failed++
		return
	}
	for _, rawLine := range strings.Split(unescaped, "\n") {
		line := strings.TrimRight(rawLine, "\r")
		if line == "" || line == "# done" {
			continue
		}
		_, _ = fmt.Fprintln(r.stdout, line)
		if strings.HasPrefix(line, "not ok") {
			r.failed++
		}
	}
	if !sawDone {
		_, _ = fmt.Fprintf(r.stdout, "not ok - %s: missing # done marker\n", suiteName)
		r.dumpPageDiagnostics(suiteName, dumpPath, errPath, dom, rawStderr, attemptsUsed)
		r.failed++
	}
}

func sortedExampleFiles(examplesDir string) ([]string, error) {
	entries, err := os.ReadDir(examplesDir)
	if err != nil {
		return nil, err
	}
	paths := make([]string, 0, len(entries))
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".json") {
			paths = append(paths, filepath.Join(examplesDir, e.Name()))
		}
	}
	slices.Sort(paths)
	return paths, nil
}

func uniqueMatches(re *regexp.Regexp, data []byte) []string {
	matches := re.FindAll(data, -1)
	if len(matches) == 0 {
		return nil
	}
	set := make(map[string]bool, len(matches))
	out := make([]string, 0, len(matches))
	for _, m := range matches {
		s := string(m)
		if !set[s] {
			set[s] = true
			out = append(out, s)
		}
	}
	slices.Sort(out)
	return out
}

func (r *runner) runExportArgs(args ...string) (int, string, string) {
	var outBuf, errBuf bytes.Buffer
	fullArgs := make([]string, 0, 2+len(args))
	fullArgs = append(fullArgs, "--browser", r.browserBin)
	fullArgs = append(fullArgs, args...)
	code := export.Run(r.ctx, fullArgs, r.repoRoot, false, &outBuf, &errBuf)
	return code, outBuf.String(), errBuf.String()
}

// Run executes `go tool test` and returns 0 when all suites pass, 1 on failure, or 2 on bad CLI usage.
func Run(ctx context.Context, args []string, repoRoot string, stdout, stderr io.Writer) int {
	opts, err := parseArgs(args)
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

	browserBin, err := browser.Resolve(opts.browser)
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 1
	}
	if browserBin == "" && opts.browser == "" {
		if code, reexeced := browser.MaybeReexecNix(ctx, repoRoot, "PJPD_TEST_REEXEC", args, os.Stdin, stdout, stderr); reexeced {
			return code
		}
	}
	if browserBin == "" {
		_, _ = fmt.Fprintln(stderr, "Chromium/Edge/Chrome not found. Pass --browser <path> or set PJPD_BROWSER.")
		return 1
	}

	testJSRaw, err := os.ReadFile(filepath.Join(repoRoot, "scripts", "editor-test.js"))
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "read scripts/editor-test.js: %v\n", err)
		return 1
	}

	work, err := os.MkdirTemp("", "pjpd-test.*")
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "create temp dir: %v\n", err)
		return 1
	}
	if !opts.keep {
		defer func() { _ = os.RemoveAll(work) }()
	}

	r := &runner{
		ctx:        ctx,
		repoRoot:   repoRoot,
		browserBin: browserBin,
		work:       work,
		testJS:     strings.TrimRight(string(testJSRaw), "\r\n"),
		stdout:     stdout,
		stderr:     stderr,
	}

	examplesDir := filepath.Join(repoRoot, "examples")
	fixturesDir := filepath.Join(repoRoot, "scripts", "fixtures")
	indexHTML := filepath.Join(repoRoot, "index.html")

	exampleFiles, err := sortedExampleFiles(examplesDir)
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "list examples: %v\n", err)
		return 1
	}

	// 1. Core interaction + auto-routing (webapp.ja.json)
	interactHTML := filepath.Join(work, "interact.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp.ja.json"), interactHTML)
	r.inject(interactHTML, "interact", "")
	r.runPage("interact", interactHTML, "?lang=ja", "")

	// 2. Special characters, custom kinds, frame, layout rules (tricky.json)
	trickyHTML := filepath.Join(work, "tricky.html")
	r.mustBuild(filepath.Join(fixturesDir, "tricky.json"), trickyHTML)
	r.inject(trickyHTML, "tricky", "")
	r.runPage("tricky", trickyHTML, "?lang=ja", "")

	// 3. Stale localStorage detection
	staleHTML := filepath.Join(work, "stale.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp.json"), staleHTML)
	r.inject(staleHTML, "stale",
		"localStorage.setItem('pjpd:example-webapp',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'only',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[]}}))")
	r.runPage("stale", staleHTML, "?lang=ja", "")

	// 4. Broken embedded JSON
	brokenHTML := filepath.Join(work, "broken.html")
	r.mustBuild(filepath.Join(fixturesDir, "broken.json"), brokenHTML)
	r.inject(brokenHTML, "broken", "")
	r.runPage("broken", brokenHTML, "?lang=ja", "")

	// 5. Layer management + auto-routing integration (webapp-layers.ja.json)
	layersHTML := filepath.Join(work, "layers.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp-layers.ja.json"), layersHTML)
	r.inject(layersHTML, "layers", "")
	r.runPage("layers", layersHTML, "?lang=ja", "")

	// 6. Edge labels keep off the boxes after auto-routing
	var labelCases strings.Builder
	labelCases.WriteString("window.LABEL_CASES=[")
	labelInputs := append(slices.Clone(exampleFiles), filepath.Join(fixturesDir, "label-column.json"))
	for _, lf := range labelInputs {
		raw, rErr := os.ReadFile(lf)
		if rErr != nil {
			_, _ = fmt.Fprintf(stderr, "read %s: %v\n", lf, rErr)
			return 1
		}
		stem := strings.TrimSuffix(filepath.Base(lf), ".json")
		labelCases.WriteString("{name:'" + stem + "',data:" + escapeAngles(strings.TrimRight(string(raw), "\r\n")) + "},")
	}
	labelCases.WriteString("];")
	labelsHTML := filepath.Join(work, "labels.html")
	_ = copyFile(indexHTML, labelsHTML)
	r.inject(labelsHTML, "labels", labelCases.String())
	r.runPage("labels", labelsHTML, "?lang=ja", "")

	// window.__examples
	var examplesJSBuf strings.Builder
	examplesJSBuf.WriteString("window.__examples={")
	for _, ef := range exampleFiles {
		raw, rErr := os.ReadFile(ef)
		if rErr != nil {
			_, _ = fmt.Fprintf(stderr, "read %s: %v\n", ef, rErr)
			return 1
		}
		stem := strings.TrimSuffix(filepath.Base(ef), ".json")
		examplesJSBuf.WriteString(`"` + stem + `":` + escapeAngles(strings.TrimRight(string(raw), "\r\n")) + ",")
	}
	examplesJSBuf.WriteString("};")
	examplesJS := examplesJSBuf.String()

	// 7. Standalone mode
	standaloneHTML := filepath.Join(work, "standalone.html")
	_ = copyFile(indexHTML, standaloneHTML)
	r.inject(standaloneHTML, "standalone", examplesJS)
	r.runPage("standalone", standaloneHTML, "?lang=en", "")

	// 8. Header on a phone width
	headerHTML := filepath.Join(work, "header.html")
	_ = copyFile(indexHTML, headerHTML)
	r.inject(headerHTML, "header", "localStorage.setItem('pjpd:toolbar','open');localStorage.setItem('pjpd:theme','light')")
	r.runPage("header", headerHTML, "?lang=ja&theme=dark", "500,812")

	// 9. Diagram passed in the URL fragment (#load=, #file=)
	captureAlerts := "window.__alerts=[];window.alert=m=>window.__alerts.push(String(m));"
	incomingJSON := []byte(`{"id":"url-incoming","title":"URL で渡した図","groups":[{"id":"ug","label":"受け取り"}],"nodes":[{"id":"u1","label":"受け口","kind":"service","group":"ug"},{"id":"u2","label":"保存先","kind":"db","group":"ug"}],"edges":[["u1","u2","書く"]]}` + "\n")
	gzPayload, _ := testutil.EncodePayload(incomingJSON, true)
	plainPayload, _ := testutil.EncodePayload(incomingJSON, false)

	hashGzipHTML := filepath.Join(work, "hash-gzip.html")
	_ = copyFile(indexHTML, hashGzipHTML)
	r.inject(hashGzipHTML, "hashGzip", captureAlerts)
	r.runPage("hashGzip", hashGzipHTML, "?lang=ja#load="+gzPayload, "")

	hashSavedHTML := filepath.Join(work, "hash-saved.html")
	_ = copyFile(indexHTML, hashSavedHTML)
	r.inject(hashSavedHTML, "hashSaved", captureAlerts+
		"localStorage.setItem('pjpd:url-incoming',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'old',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}))")
	r.runPage("hashSaved", hashSavedHTML, "#load="+plainPayload, "")

	hashFileHTML := filepath.Join(work, "hash-file.html")
	_ = copyFile(indexHTML, hashFileHTML)
	r.inject(hashFileHTML, "hashFile", captureAlerts)
	r.runPage("hashFile", hashFileHTML, "?lang=ja#file=C%3A%5CUsers%5Cme%5CDiagrams%5Cmy%20diagram%231.json", "")

	hashBuiltHTML := filepath.Join(work, "hash-built.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp.json"), hashBuiltHTML)
	r.inject(hashBuiltHTML, "hashBuilt", captureAlerts)
	r.runPage("hashBuilt", hashBuiltHTML, "?lang=ja#load="+gzPayload, "")

	// 9a. Diagram from a public GitHub repository (#gh=)
	ghStart := "https://raw.githubusercontent.com/example/diagrams/main/docs/system%20map.json"
	ghStepsRaw, _ := os.ReadFile(filepath.Join(fixturesDir, "steps.json"))
	fakeFetch := "window.fetch=(url,opt)=>{url=String(url);window.__fetches.push({url,opt:opt||{}});const f=window.__ghFiles[url];" +
		"if(f==='network')return Promise.reject(new TypeError('Failed to fetch'));" +
		"if(f==null)return Promise.resolve(new Response('404: Not Found',{status:404}));" +
		"if(typeof f==='object')return Promise.resolve(new Response(f.body||'',{status:f.status}));" +
		"return Promise.resolve(new Response(f,{status:200}));};"
	ghFetch := "window.__fetches=[];window.__ghFiles={'" + ghStart + "':JSON.stringify(" +
		escapeAngles(strings.TrimRight(string(ghStepsRaw), "\r\n")) + ")};" + fakeFetch
	hashGhHTML := filepath.Join(work, "hash-gh.html")
	_ = copyFile(indexHTML, hashGhHTML)
	r.inject(hashGhHTML, "hashGh", captureAlerts+ghFetch)
	r.runPage("hashGh", hashGhHTML, "?lang=ja#gh=example/diagrams/main/docs/system%20map.json&step=2", "")

	// 9b. Node descriptions + NetLog
	detailNetlog := filepath.Join(work, "detail.netlog.json")
	detailHTML := filepath.Join(work, "detail.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), detailHTML)
	r.inject(detailHTML, "detail", captureAlerts+examplesJS)
	r.runPage("detail", detailHTML, "?lang=ja", "1400,900", "--log-net-log="+detailNetlog, "--disable-features=IsolateSandboxedIframes")

	_, _ = fmt.Fprintln(stdout, "## detail-netlog")
	detailLogBytes, detailLogErr := os.ReadFile(detailNetlog)
	for _, host := range []string{"page-control.invalid", "frame-control.invalid", "navigate.residual.invalid"} {
		if detailLogErr == nil && bytes.Contains(detailLogBytes, []byte(host)) {
			_, _ = fmt.Fprintf(stdout, "ok - NetLog records the control request to %s\n", host)
		} else {
			_, _ = fmt.Fprintf(stdout, "not ok - NetLog does not record the control request to %s (%s)\n", host, detailNetlog)
			r.failed++
		}
	}
	leaked := uniqueMatches(probeHostRe, detailLogBytes)
	if detailLogErr == nil && len(leaked) == 0 {
		_, _ = fmt.Fprintln(stdout, "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from the description frame")
	} else {
		what := strings.Join(leaked, " ")
		if detailLogErr != nil {
			what = "(no NetLog)"
		}
		_, _ = fmt.Fprintf(stdout, "not ok - The description frame reached: %s\n", what)
		r.failed++
	}
	residual := uniqueMatches(residualHostRe, detailLogBytes)
	resStr := "(nothing)"
	if len(residual) > 0 {
		resStr = strings.Join(residual, " ")
	}
	_, _ = fmt.Fprintf(stdout, "# note - With its scripts allowed, a description can still reach: %s\n", resStr)

	// 9c. Real clicks (CDP over pipe)
	_, _ = fmt.Fprintln(stdout, "## detail-clicks")
	if !detailclicks.PipeSupported {
		_, _ = fmt.Fprintln(stdout, "# detail-clicks skipped (--remote-debugging-pipe requires unix fd 3/4)")
	} else {
		var clicksOut, clicksErr bytes.Buffer
		_ = detailclicks.Run([]string{browserBin, filepath.Join(work, "clicks")}, repoRoot, &clicksOut, &clicksErr)
		_ = os.WriteFile(filepath.Join(work, "detail-clicks.stderr"), clicksErr.Bytes(), 0o600)
		clicksText := strings.TrimRight(clicksOut.String(), "\r\n")
		if clicksText == "" {
			_, _ = fmt.Fprintf(stdout, "not ok - detail-clicks: no output (%s)\n", filepath.Join(work, "detail-clicks.stderr"))
			r.failed++
		} else {
			_, _ = fmt.Fprintln(stdout, clicksText)
			sawClicksDone := false
			for _, line := range strings.Split(clicksText, "\n") {
				if strings.HasPrefix(line, "not ok") {
					r.failed++
				}
				if line == "# done" {
					sawClicksDone = true
				}
			}
			if !sawClicksDone {
				_, _ = fmt.Fprintln(stdout, "not ok - detail-clicks: missing # done marker")
				r.failed++
			}
		}
	}

	detailPhoneHTML := filepath.Join(work, "detail-phone.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), detailPhoneHTML)
	r.inject(detailPhoneHTML, "detailPhone", "")
	r.runPage("detailPhone", detailPhoneHTML, "?lang=ja", "500,812")

	// 9c'. Folding panels
	foldHTML := filepath.Join(work, "fold.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), foldHTML)
	r.inject(foldHTML, "fold", "")
	r.runPage("fold", foldHTML, "?lang=ja", "")

	foldSavedHTML := filepath.Join(work, "fold-saved.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), foldSavedHTML)
	r.inject(foldSavedHTML, "foldSaved", "localStorage.setItem('pjpd/panels',JSON.stringify({detail:{fold:false,lock:true},edit:{fold:true,lock:true}}))")
	r.runPage("foldSaved", foldSavedHTML, "?lang=ja", "")

	foldStepsHTML := filepath.Join(work, "fold-steps.html")
	r.mustBuild(filepath.Join(fixturesDir, "steps.json"), foldStepsHTML)
	r.inject(foldStepsHTML, "foldSteps", "")
	r.runPage("foldSteps", foldStepsHTML, "?lang=ja", "")

	foldPhoneHTML := filepath.Join(work, "fold-phone.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), foldPhoneHTML)
	r.inject(foldPhoneHTML, "foldPhone", "")
	r.runPage("foldPhone", foldPhoneHTML, "?lang=ja", "500,812")

	// 9d. Steps
	stepsHTML := filepath.Join(work, "steps.html")
	r.mustBuild(filepath.Join(fixturesDir, "steps.json"), stepsHTML)
	r.inject(stepsHTML, "steps", "")
	r.runPage("steps", stepsHTML, "?lang=ja", "")

	stepsHashHTML := filepath.Join(work, "steps-hash.html")
	r.mustBuild(filepath.Join(fixturesDir, "steps.json"), stepsHashHTML)
	r.inject(stepsHashHTML, "stepsHash", captureAlerts)
	r.runPage("stepsHash", stepsHashHTML, "?lang=ja#step=2", "")

	stepsStaleHTML := filepath.Join(work, "steps-stale.html")
	r.mustBuild(filepath.Join(fixturesDir, "steps.json"), stepsStaleHTML)
	r.inject(stepsStaleHTML, "stepsStale", captureAlerts+
		"localStorage.setItem('pjpd:steps-test',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'old',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}))")
	r.runPage("stepsStale", stepsStaleHTML, "?lang=ja#step=2", "")

	stepsPhoneHTML := filepath.Join(work, "steps-phone.html")
	r.mustBuild(filepath.Join(fixturesDir, "steps.json"), stepsPhoneHTML)
	r.inject(stepsPhoneHTML, "stepsPhone", "")
	r.runPage("stepsPhone", stepsPhoneHTML, "?lang=ja", "500,812")

	// 9e. Per-layer positions (webapp-layer-pos.ja.json)
	layerPosHTML := filepath.Join(work, "layer-pos.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp-layer-pos.ja.json"), layerPosHTML)
	r.inject(layerPosHTML, "layerPos", "")
	r.runPage("layerPos", layerPosHTML, "?lang=ja", "")

	// 9f. Samples
	samplesFiles := func(base string) string {
		var b strings.Builder
		b.WriteString("window.__fetches=[];window.__ghFiles={")
		for _, ef := range exampleFiles {
			raw, _ := os.ReadFile(ef)
			b.WriteString("'" + base + filepath.Base(ef) + "':JSON.stringify(" + escapeAngles(strings.TrimRight(string(raw), "\r\n")) + "),")
		}
		b.WriteString("};")
		return b.String()
	}
	stamp := "example/fork/0123456789abcdef0123456789abcdef01234567"

	samplesHTML := filepath.Join(work, "samples.html")
	_ = copyFile(indexHTML, samplesHTML)
	r.inject(samplesHTML, "samples", captureAlerts+examplesJS+samplesFiles("https://raw.githubusercontent.com/pollenjp/pjpd/main/examples/")+fakeFetch)
	r.runPage("samples", samplesHTML, "?lang=ja", "")

	indexRaw, _ := os.ReadFile(indexHTML)
	stampedHTML := filepath.Join(work, "samples-stamped.html")
	_ = os.WriteFile(stampedHTML, bytes.ReplaceAll(indexRaw, []byte("__PJPD_SAMPLES_SRC__"), []byte(stamp)), 0o600)
	r.inject(stampedHTML, "samplesStamped", samplesFiles("https://raw.githubusercontent.com/"+stamp+"/examples/")+fakeFetch)
	r.runPage("samplesStamped", stampedHTML, "?lang=ja", "")

	samplesBuiltHTML := filepath.Join(work, "samples-built.html")
	r.mustBuild(filepath.Join(examplesDir, "webapp-layers.json"), samplesBuiltHTML)
	r.inject(samplesBuiltHTML, "samplesBuilt", captureAlerts+examplesJS)
	r.runPage("samplesBuilt", samplesBuiltHTML, "?lang=ja", "")

	// 9g. Layouts tb and tree
	layoutsHTML := filepath.Join(work, "layouts.html")
	r.mustBuild(filepath.Join(examplesDir, "network-site.json"), layoutsHTML)
	r.inject(layoutsHTML, "layouts", "")
	r.runPage("layouts", layoutsHTML, "?lang=ja", "")

	// 9h. Expressive + NetLog
	expressivePath := filepath.Join(fixturesDir, "expressive.json")
	expressiveRaw, _ := os.ReadFile(expressivePath)
	expressiveLog := filepath.Join(work, "expressive.netlog.json")
	expressiveHTML := filepath.Join(work, "expressive.html")
	r.mustBuild(expressivePath, expressiveHTML)
	r.inject(expressiveHTML, "expressive", "window.__expressive="+escapeAngles(strings.TrimRight(string(expressiveRaw), "\r\n"))+";")
	r.runPage("expressive", expressiveHTML, "?lang=ja", "1400,900", "--log-net-log="+expressiveLog)

	_, _ = fmt.Fprintln(stdout, "## expressive-netlog")
	expLogBytes, expLogErr := os.ReadFile(expressiveLog)
	if expLogErr == nil && bytes.Contains(expLogBytes, []byte("expressive-control.invalid")) {
		_, _ = fmt.Fprintln(stdout, "ok - NetLog records the control request to expressive-control.invalid")
	} else {
		_, _ = fmt.Fprintf(stdout, "not ok - NetLog does not record the control request to expressive-control.invalid (%s)\n", expressiveLog)
		r.failed++
	}
	iconLeaks := uniqueMatches(probeHostRe, expLogBytes)
	if expLogErr == nil && len(iconLeaks) == 0 {
		_, _ = fmt.Fprintln(stdout, "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from an icon")
	} else {
		what := strings.Join(iconLeaks, " ")
		if expLogErr != nil {
			what = "(no NetLog)"
		}
		_, _ = fmt.Fprintf(stdout, "not ok - An icon reached: %s\n", what)
		r.failed++
	}

	// 9i. Nested groups
	nestedPath := filepath.Join(fixturesDir, "nested.json")
	nestedRaw, _ := os.ReadFile(nestedPath)
	nestedHTML := filepath.Join(work, "nested.html")
	r.mustBuild(nestedPath, nestedHTML)
	r.inject(nestedHTML, "nested", "window.__nested="+escapeAngles(strings.TrimRight(string(nestedRaw), "\r\n"))+";")
	r.runPage("nested", nestedHTML, "?lang=ja", "")

	// 9j. Legacy localStorage key fallback
	legacyHTML := filepath.Join(work, "legacy-storage.html")
	r.mustBuild(filepath.Join(fixturesDir, "detail.json"), legacyHTML)
	legacyPre := "localStorage.setItem('arch-diagram-editor:theme','dark');" +
		"localStorage.setItem('arch-diagram-editor:lang','ja');" +
		"localStorage.setItem('arch-diagram-editor:toolbar','open');" +
		"localStorage.setItem('arch-diagram-editor/panels',JSON.stringify({detail:{fold:false,lock:true},edit:{fold:true,lock:true}}));" +
		"localStorage.setItem('arch-diagram-editor:detail-test',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'legacy-node',label:'legacy edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}));" +
		"localStorage.setItem('arch-diagram-editor:detail-test:view',JSON.stringify({all:true,active:[],showBase:true,hiddenMode:'hide',barOpen:true,stepMode:'cur',legend:true}));"
	r.inject(legacyHTML, "legacyStorage", legacyPre)
	r.runPage("legacyStorage", legacyHTML, "", "")

	// 9k. Official icon packs + NetLog
	iconpackLog := filepath.Join(work, "iconpack.netlog.json")
	iconpackHTML := filepath.Join(work, "iconpack.html")
	_ = copyFile(indexHTML, iconpackHTML)
	r.inject(iconpackHTML, "iconPack", "")
	r.runPage("iconPack", iconpackHTML, "?lang=ja", "1400,900", "--log-net-log="+iconpackLog)

	_, _ = fmt.Fprintln(stdout, "## iconpack-netlog")
	packLogBytes, packLogErr := os.ReadFile(iconpackLog)
	if packLogErr == nil && bytes.Contains(packLogBytes, []byte("iconpack-control.invalid")) {
		_, _ = fmt.Fprintln(stdout, "ok - NetLog records the control request to iconpack-control.invalid")
	} else {
		_, _ = fmt.Fprintf(stdout, "not ok - NetLog does not record the control request to iconpack-control.invalid (%s)\n", iconpackLog)
		r.failed++
	}
	packLeaks := uniqueMatches(probeHostRe, packLogBytes)
	if packLogErr == nil && len(packLeaks) == 0 {
		_, _ = fmt.Fprintln(stdout, "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from a loaded ZIP icon pack")
	} else {
		what := strings.Join(packLeaks, " ")
		if packLogErr != nil {
			what = "(no NetLog)"
		}
		_, _ = fmt.Fprintf(stdout, "not ok - A ZIP icon pack SVG reached: %s\n", what)
		r.failed++
	}

	// 10. Headless export CLI tests
	r.runExportSuite(examplesDir, fixturesDir)

	// 11. Compare page written by export --compare
	cmpOutPath := filepath.Join(work, "export", "run", "out", "compare.html")
	if info, stErr := os.Stat(cmpOutPath); stErr == nil && !info.IsDir() {
		cmpHTML := filepath.Join(work, "compare.html")
		_ = copyFile(cmpOutPath, cmpHTML)
		r.inject(cmpHTML, "compare", "localStorage.setItem('pjpd:lang','ja');localStorage.setItem('pjpd:theme','dark')")
		r.runPage("compare", cmpHTML, "", "")

		cmpLegacyHTML := filepath.Join(work, "compare-legacy.html")
		_ = copyFile(cmpOutPath, cmpLegacyHTML)
		r.inject(cmpLegacyHTML, "compareLegacy", "localStorage.setItem('arch-diagram-editor:lang','ja');localStorage.setItem('arch-diagram-editor:theme','dark')")
		r.runPage("compareLegacy", cmpLegacyHTML, "", "")

		cmpPhoneHTML := filepath.Join(work, "compare-phone.html")
		_ = copyFile(cmpOutPath, cmpPhoneHTML)
		r.inject(cmpPhoneHTML, "comparePhone", "")
		r.runPage("comparePhone", cmpPhoneHTML, "?lang=ja&theme=light", "500,812")
	} else {
		_, _ = fmt.Fprintln(stdout, "## compare")
		_, _ = fmt.Fprintln(stdout, "not ok - compare: export did not write compare.html")
		r.failed++
	}

	// 12. Build CLI tests
	r.runBuildSuite(examplesDir)

	if opts.keep {
		_, _ = fmt.Fprintf(stdout, "# artifacts kept at: %s\n", work)
	}
	if r.failed > 0 {
		_, _ = fmt.Fprintf(stdout, "# failed: %d\n", r.failed)
		return 1
	}
	_, _ = fmt.Fprintln(stdout, "# all tests passed")
	return 0
}

func hasExactLine(path, target string) bool {
	raw, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	for _, l := range strings.Split(strings.ReplaceAll(string(raw), "\r\n", "\n"), "\n") {
		if l == target {
			return true
		}
	}
	return false
}

func fileContains(path, sub string) bool {
	raw, err := os.ReadFile(path)
	return err == nil && strings.Contains(string(raw), sub)
}

func viewBoxArea(svgPath string) (string, int, bool) {
	raw, err := os.ReadFile(svgPath)
	if err != nil {
		return "", 0, false
	}
	m := rootViewBoxRe.FindSubmatch(raw)
	if m == nil {
		return "", 0, false
	}
	vb := string(m[1])
	parts := strings.Fields(vb)
	if len(parts) != 4 {
		return "", 0, false
	}
	w, errW := strconv.Atoi(parts[2])
	h, errH := strconv.Atoi(parts[3])
	if errW != nil || errH != nil {
		return "", 0, false
	}
	return vb, w * h, true
}

func checkGIFFrames(path string, wantFrames int) bool {
	raw, err := os.ReadFile(path)
	if err != nil || !bytes.HasPrefix(raw, []byte("GIF89a")) {
		return false
	}
	g, err := gif.DecodeAll(bytes.NewReader(raw))
	return err == nil && len(g.Image) == wantFrames
}

func (r *runner) runExportSuite(examplesDir, fixturesDir string) {
	_, _ = fmt.Fprintln(r.stdout, "## export")
	exp := filepath.Join(r.work, "export")
	runDir := filepath.Join(exp, "run")
	_ = os.MkdirAll(runDir, 0o750)

	beforeJSON := filepath.Join(runDir, "webapp-before.json")
	afterJSON := filepath.Join(runDir, "webapp-after.json")
	_ = copyFile(filepath.Join(examplesDir, "webapp-before.json"), beforeJSON)
	_ = copyFile(filepath.Join(examplesDir, "webapp-after.json"), afterJSON)
	r.mustBuild(beforeJSON, "")

	haveMagick := browser.ResolveMagick() != ""
	outDir := filepath.Join(runDir, "out")
	alignArgs := []string{"--align", "--compare", "--out", outDir}
	if haveMagick {
		alignArgs = append(alignArgs, "--gif")
	}
	alignArgs = append(alignArgs, beforeJSON, afterJSON)
	code, _, _ := r.runExportArgs(alignArgs...)
	r.check("go tool export --align --compare runs", code == 0)

	frameLine := `  "frame": {"x":10,"y":-15,"w":1550,"h":430},`
	beforePNG := filepath.Join(outDir, "webapp-before.png")
	afterPNG := filepath.Join(outDir, "webapp-after.png")

	r.check("--align writes union bounding frame to both JSONs",
		hasExactLine(beforeJSON, frameLine) && hasExactLine(afterJSON, frameLine))
	r.check("--align rebuilds adjacent HTML with updated frame",
		fileContains(filepath.Join(runDir, "webapp-before.html"), strings.TrimSuffix(strings.TrimSpace(frameLine), ",")))

	bw, bh, bErr := pngDimensions(beforePNG)
	aw, ah, aErr := pngDimensions(afterPNG)
	r.check("Both PNGs have identical dimensions (3100x860 at 2x)",
		bErr == nil && aErr == nil && bw == 3100 && bh == 860 && aw == 3100 && ah == 860)

	dDB, inkedDB, errDB := pngcmp.CompareRegion(beforePNG, afterPNG, 2166, 196, 328, 108)
	r.check("Unchanged node (database) matches pixel-for-pixel", errDB == nil && dDB == 0)

	dBr, _, errBr := pngcmp.CompareRegion(beforePNG, afterPNG, 66, 356, 328, 76)
	r.check("Unchanged node (browser) matches pixel-for-pixel", errBr == nil && dBr == 0)

	dSrch, _, errSrch := pngcmp.CompareRegion(beforePNG, afterPNG, 2166, 536, 328, 108)
	r.check("Changed node (search) differs in pixels", errSrch == nil && dSrch > 0)

	r.check("Compared region contains non-white pixels", errDB == nil && inkedDB > 0)

	afterSVG := filepath.Join(outDir, "webapp-after.svg")
	r.check("SVG has no CSS var() and uses frame viewBox",
		!fileContains(afterSVG, "var(") && fileContains(afterSVG, `viewBox="10 -15 1550 430"`))

	cmpRaw, _ := os.ReadFile(filepath.Join(outDir, "compare.html"))
	r.check("compare.html embeds 2 PNGs", strings.Count(string(cmpRaw), "data:image/png;base64") == 2)

	if haveMagick {
		r.check("--gif produces 2-frame GIF", checkGIFFrames(filepath.Join(outDir, "compare.gif"), 2))
	} else {
		_, _ = fmt.Fprintln(r.stdout, "# ImageMagick not available; skipping --gif check")
	}

	alignedCopy := filepath.Join(exp, "before.aligned.json")
	_ = copyFile(beforeJSON, alignedCopy)
	code2, log2, _ := r.runExportArgs("--align", "--out", filepath.Join(runDir, "out2"), beforeJSON, afterJSON)
	r.check("Re-running --align does not rewrite already aligned JSON",
		code2 == 0 && !strings.Contains(log2, "updated frame") && filesEqual(beforeJSON, alignedCopy))

	codeLR, _, _ := r.runExportArgs("--out", filepath.Join(exp, "lr"), filepath.Join(examplesDir, "webapp.json"))
	r.check("Diagram without frame exports using auto bounding box", codeLR == 0)

	codeBrk, _, errBrk := r.runExportArgs("--out", filepath.Join(exp, "broken"), filepath.Join(fixturesDir, "broken.json"))
	r.check("Broken JSON stops with validation error", codeBrk != 0 && strings.Contains(errBrk, "nope"))

	// Layers & hidden modes
	layersJSON := filepath.Join(examplesDir, "webapp-layers.ja.json")
	dimDir := filepath.Join(runDir, "layers-dim")
	hideDir := filepath.Join(runDir, "layers-hide")
	enDir := filepath.Join(runDir, "layers-en")

	cDim, _, _ := r.runExportArgs("--layers", "flow", "--no-base", "--hidden", "dim", "--out", dimDir, layersJSON)
	r.check("go tool export --layers flow --no-base --hidden dim runs", cDim == 0)

	cHide, _, _ := r.runExportArgs("--layers", "flow", "--no-base", "--hidden", "hide", "--out", hideDir, layersJSON)
	r.check("go tool export --layers flow --no-base --hidden hide runs", cHide == 0)

	cEn, _, _ := r.runExportArgs("--layers", "flow", "--no-base", "--hidden", "dim", "--lang", "en", "--out", enDir, layersJSON)
	r.check("go tool export --lang en exports English endpoint tag (END)", cEn == 0)

	dimSVG := filepath.Join(dimDir, "webapp-layers.ja.svg")
	enSVG := filepath.Join(enDir, "webapp-layers.ja.svg")
	hideSVG := filepath.Join(hideDir, "webapp-layers.ja.svg")

	r.check("Layer dim SVG includes lv-context, lv-dim, and 端点 tag",
		fileContains(dimSVG, "lv-context") && fileContains(dimSVG, "lv-dim") && fileContains(dimSVG, ">端点</text>"))
	r.check("Layer dim SVG with --lang en includes END tag",
		fileContains(enSVG, "lv-context") && fileContains(enSVG, ">END</text>"))
	r.check("Layer hide SVG omits hidden node (idp)",
		fileContains(hideSVG, "lv-context") && !fileContains(hideSVG, `data-n="idp"`))

	cBadLayer, _, errBadLayer := r.runExportArgs("--layers", "nope", "--out", filepath.Join(exp, "bad-layer"), layersJSON)
	r.check("Unknown --layers stops with error", cBadLayer != 0 && strings.Contains(errBadLayer, "nope"))

	dimVB, dimArea, okDim := viewBoxArea(dimSVG)
	hideVB, hideArea, okHide := viewBoxArea(hideSVG)
	r.check("--hidden hide: the image covers only what it draws (smaller than --hidden dim)",
		okDim && okHide && dimVB != hideVB && hideArea < dimArea)

	// Legend
	expressiveJSON := filepath.Join(fixturesDir, "expressive.json")
	legOnDir := filepath.Join(exp, "legend-on")
	legOffDir := filepath.Join(exp, "legend-off")
	legForcedDir := filepath.Join(exp, "legend-forced")

	cLegOn, _, _ := r.runExportArgs("--out", legOnDir, expressiveJSON)
	r.check("go tool export draws the legend of a diagram with edge kinds by default", cLegOn == 0)

	cLegOff, _, _ := r.runExportArgs("--no-legend", "--out", legOffDir, expressiveJSON)
	r.check("go tool export --no-legend runs", cLegOff == 0)

	cLegForced, _, _ := r.runExportArgs("--legend", "--out", legForcedDir, filepath.Join(examplesDir, "webapp.json"))
	r.check("go tool export --legend runs on a diagram without edge kinds", cLegForced == 0)

	r.check("The image of a diagram with edge kinds has the legend",
		fileContains(filepath.Join(legOnDir, "expressive.svg"), `<g class="legend"`))
	r.check("--no-legend leaves it out",
		!fileContains(filepath.Join(legOffDir, "expressive.svg"), `class="legend"`))

	onW, onH, onErr := pngDimensions(filepath.Join(legOnDir, "expressive.png"))
	offW, offH, offErr := pngDimensions(filepath.Join(legOffDir, "expressive.png"))
	r.check("The legend makes the image taller (and not narrower)",
		onErr == nil && offErr == nil && onW >= offW && onH > offH)

	r.check("--legend puts it under a diagram without edge kinds",
		fileContains(filepath.Join(legForcedDir, "webapp.svg"), `<g class="legend"`))
	r.check("A diagram without edge kinds exports without a legend, as before",
		!fileContains(filepath.Join(exp, "lr", "webapp.svg"), `class="legend"`))

	cLegBoth, _, errLegBoth := r.runExportArgs("--legend", "--no-legend", "--out", filepath.Join(exp, "legend-both"), expressiveJSON)
	r.check("--legend and --no-legend together stop",
		cLegBoth != 0 && strings.Contains(errLegBoth, "--legend and --no-legend cannot be used together"))

	legAlignDir := filepath.Join(exp, "legend-align")
	_ = os.MkdirAll(legAlignDir, 0o750)
	legA := filepath.Join(legAlignDir, "a.json")
	legB := filepath.Join(legAlignDir, "b.json")
	_ = copyFile(expressiveJSON, legA)
	_ = copyFile(expressiveJSON, legB)
	cLegAlign, _, _ := r.runExportArgs("--align", "--out", filepath.Join(legAlignDir, "out"), legA, legB)
	r.check("go tool export --align runs on diagrams with edge kinds", cLegAlign == 0)
	r.check("--align leaves the legend out by default",
		!fileContains(filepath.Join(legAlignDir, "out", "a.svg"), `class="legend"`))

	// --route / --write-json
	routeDir := filepath.Join(exp, "route")
	_ = os.MkdirAll(routeDir, 0o750)
	routeWebapp := filepath.Join(routeDir, "webapp.json")
	routeLayerPos := filepath.Join(routeDir, "layer-pos.json")
	_ = copyFile(filepath.Join(examplesDir, "webapp.json"), routeWebapp)
	_ = testutil.StripLayerPos(filepath.Join(examplesDir, "webapp-layer-pos.json"), routeLayerPos)

	cW1, logW1, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "out1"), routeWebapp)
	r.check("go tool export --route --write-json writes the routed bends (and positions of an lr diagram) into the JSON",
		cW1 == 0 && strings.Contains(logW1, "webapp.json (updated positions (layout keep), pts)"))
	r.check("The written lr diagram has positions and bends", testutil.CheckLRRouted(routeWebapp) == nil)

	webappFirst := filepath.Join(routeDir, "webapp.first.json")
	_ = copyFile(routeWebapp, webappFirst)
	cW2, logW2, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "out2"), routeWebapp)
	r.check("A second --route --write-json writes nothing and draws the same SVG (idempotent)",
		cW2 == 0 && !strings.Contains(logW2, "updated") && filesEqual(routeWebapp, webappFirst) &&
			filesEqual(filepath.Join(routeDir, "out1", "webapp.svg"), filepath.Join(routeDir, "out2", "webapp.svg")))

	cL1, logL1, _ := r.runExportArgs("--layers", "jobs", "--hidden", "hide", "--route", "--write-json", "--out", filepath.Join(routeDir, "jobs1"), routeLayerPos)
	r.check("go tool export --layers jobs --route --write-json writes layerPos.jobs.pts",
		cL1 == 0 && strings.Contains(logL1, "layer-pos.json (updated pts of layer jobs)"))
	r.check("Routing the jobs view leaves the shared pts and all positions as they are",
		testutil.CheckLayerPtsOnly(filepath.Join(examplesDir, "webapp-layer-pos.json"), routeLayerPos) == nil)

	layerFirst := filepath.Join(routeDir, "layer-pos.first.json")
	_ = copyFile(routeLayerPos, layerFirst)
	cL2, logL2, _ := r.runExportArgs("--layers", "jobs", "--hidden", "hide", "--route", "--write-json", "--out", filepath.Join(routeDir, "jobs2"), routeLayerPos)
	r.check("A second --layers jobs --route --write-json writes nothing (idempotent)",
		cL2 == 0 && !strings.Contains(logL2, "updated") && filesEqual(routeLayerPos, layerFirst))

	cNeedRoute, _, errNeedRoute := r.runExportArgs("--write-json", "--out", filepath.Join(routeDir, "x"), routeWebapp)
	r.check("--write-json without --route stops",
		cNeedRoute != 0 && strings.Contains(errNeedRoute, "--write-json requires --route"))

	// Tree (layout tree, roots) laid out top to bottom
	routeTree := filepath.Join(routeDir, "network-site.json")
	_ = copyFile(filepath.Join(examplesDir, "network-site.json"), routeTree)
	cT1, logT1, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "tree1"), routeTree)
	r.check("go tool export --route --write-json writes a tree's positions and bends (layout keep, direction tb)",
		cT1 == 0 && strings.Contains(logT1, "network-site.json (updated positions (layout keep), pts)"))
	r.check("The written tree keeps direction tb right after layout, its roots, positions and bends",
		testutil.CheckTreeKept(routeTree) == nil)

	treeFirst := filepath.Join(routeDir, "network-site.first.json")
	_ = copyFile(routeTree, treeFirst)
	cT2, logT2, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "tree2"), routeTree)
	r.check("A second --route --write-json of the tree writes nothing and draws the same SVG (idempotent)",
		cT2 == 0 && !strings.Contains(logT2, "updated") && filesEqual(routeTree, treeFirst) &&
			filesEqual(filepath.Join(routeDir, "tree1", "network-site.svg"), filepath.Join(routeDir, "tree2", "network-site.svg")))

	// "editor" header normalization
	edElsewhere := filepath.Join(routeDir, "editor-elsewhere.json")
	errSetEd := testutil.SetEditor(webappFirst, edElsewhere, `{"name": "another-editor", "license": "Apache-2.0"}`)
	cEd1, logEd1, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "editor1"), edElsewhere)
	r.check(`--write-json puts this editor's "editor" first, in place of another one elsewhere, and changes nothing else`,
		errSetEd == nil && cEd1 == 0 && strings.Contains(logEd1, "editor-elsewhere.json (updated editor)") && filesEqual(edElsewhere, webappFirst))

	cEd2, logEd2, _ := r.runExportArgs("--route", "--write-json", "--out", filepath.Join(routeDir, "editor2"), edElsewhere)
	r.check("A second --write-json after it writes nothing (idempotent)",
		cEd2 == 0 && !strings.Contains(logEd2, "updated") && filesEqual(edElsewhere, webappFirst))

	noEdDir := filepath.Join(exp, "no-editor")
	_ = os.MkdirAll(noEdDir, 0o750)
	noEdBefore := filepath.Join(noEdDir, "webapp-before.json")
	noEdAfter := filepath.Join(noEdDir, "webapp-after.json")
	_ = testutil.SetEditor(beforeJSON, noEdBefore, "-")
	_ = testutil.SetEditor(afterJSON, noEdAfter, "-")
	cNoEd, logNoEd, _ := r.runExportArgs("--align", "--out", filepath.Join(noEdDir, "img"), noEdBefore, noEdAfter)
	r.check(`--align writes "editor" into aligned JSONs without it, and only that`,
		cNoEd == 0 && strings.Contains(logNoEd, "webapp-before.json (updated editor)") &&
			strings.Contains(logNoEd, "webapp-after.json (updated editor)") &&
			filesEqual(noEdBefore, beforeJSON) && filesEqual(noEdAfter, afterJSON))

	// Process control resilience (detached child, lingering child after </html>, silent timeout)
	if selfExe, exeErr := os.Executable(); exeErr == nil {
		runWithFakeMode := func(mode, subOut string, extra ...string) (int, string) {
			_ = os.Setenv(fakeModeEnv, mode)
			_ = os.Setenv(fakeRealBinEnv, r.browserBin)
			defer func() {
				_ = os.Unsetenv(fakeModeEnv)
				_ = os.Unsetenv(fakeRealBinEnv)
			}()
			var oBuf, eBuf bytes.Buffer
			fArgs := append([]string{"--browser", selfExe, "--out", subOut}, extra...)
			fArgs = append(fArgs, afterJSON)
			rc := export.Run(r.ctx, fArgs, r.repoRoot, false, &oBuf, &eBuf)
			return rc, eBuf.String()
		}

		lateOut := filepath.Join(exp, "late.out")
		rcLate, _ := runWithFakeMode("late", lateOut)
		r.check("go tool export waits for detached child browser output",
			rcLate == 0 && filesEqual(afterPNG, filepath.Join(lateOut, "webapp-after.png")))

		lingerOut := filepath.Join(exp, "linger.out")
		rcLinger, _ := runWithFakeMode("linger", lingerOut)
		r.check("go tool export finishes once </html> arrives even if child lingers",
			rcLinger == 0 && filesEqual(afterPNG, filepath.Join(lingerOut, "webapp-after.png")))

		silentOut := filepath.Join(exp, "silent.out")
		rcSilent, errSilent := runWithFakeMode("silent", silentOut, "--timeout", "3")
		r.check("go tool export reports timeout cleanly",
			rcSilent != 0 && strings.Contains(errSilent, "timed out after 3 seconds"))
	}
}

func (r *runner) runBuildSuite(examplesDir string) {
	_, _ = fmt.Fprintln(r.stdout, "## build")
	var outBuf, errBuf bytes.Buffer
	rcMissing := build.Run([]string{filepath.Join(r.work, "no-such.json"), filepath.Join(r.work, "x.html")}, r.repoRoot, &outBuf, &errBuf)
	r.check("missing JSON fails", rcMissing != 0)

	crlfJSON := filepath.Join(r.work, "crlf.json")
	bomJSON := filepath.Join(r.work, "bom.json")
	crlfHTML := filepath.Join(r.work, "crlf.html")
	bomHTML := filepath.Join(r.work, "bom.html")
	_ = os.WriteFile(crlfJSON, []byte(`{"id":"bom"}`+"\r\n\r\n"), 0o600)
	_ = os.WriteFile(bomJSON, []byte("\xef\xbb\xbf"+`{"id":"bom"}`+"\r\n"), 0o600)
	r.mustBuild(crlfJSON, crlfHTML)
	r.mustBuild(bomJSON, bomHTML)
	r.check("trailing CRLF and leading UTF-8 BOM are stripped identically", filesEqual(crlfHTML, bomHTML))

	r.check("A built HTML carries every examples/*.json as its samples (in byte order of the names)",
		testutil.CheckCarriesSamples(crlfHTML, examplesDir) == nil)
}
