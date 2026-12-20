// Command detail-clicks tests real clicks in the description panel of arch-diagram-editor
// (scripts/test.sh, section 9c).
//
// Drives headless Chromium over the DevTools protocol on a pipe (--remote-debugging-pipe),
// in real time and with Chromium's default process model, and prints TAP lines
// ("ok - …" / "not ok - …", then "# done").
//
//	go tool detail-clicks <chromium> <work dir>
package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type tapLog struct {
	lines []string
}

func (t *tapLog) ok(name string, cond bool, detail any) {
	if cond {
		t.lines = append(t.lines, "ok - "+name)
		return
	}
	t.lines = append(t.lines, fmt.Sprintf("not ok - %s :: %v", name, detail))
}

type cdpError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type cdpMsg struct {
	ID        *int            `json:"id,omitempty"`
	Method    string          `json:"method,omitempty"`
	SessionID string          `json:"sessionId,omitempty"`
	Params    json.RawMessage `json:"params,omitempty"`
	Result    json.RawMessage `json:"result,omitempty"`
	Error     *cdpError       `json:"error,omitempty"`
}

type browser struct {
	cmd  *exec.Cmd
	cmdW *os.File
	resR *os.File

	writeMu sync.Mutex

	mu       sync.Mutex
	nextID   int
	pending  map[int]chan cdpMsg
	events   []cdpMsg
	notifyCh chan struct{}
	closedCh chan struct{}
	closed   bool
}

func newBrowser(ctx context.Context, exe, userDataDir string, log io.Writer) (*browser, error) {
	cmd, cmdW, resR, err := startChromiumPipe(ctx, exe, userDataDir, log)
	if err != nil {
		return nil, err
	}
	b := &browser{
		cmd:      cmd,
		cmdW:     cmdW,
		resR:     resR,
		pending:  make(map[int]chan cdpMsg),
		notifyCh: make(chan struct{}),
		closedCh: make(chan struct{}),
	}
	go b.readLoop()
	return b, nil
}

func (b *browser) readLoop() {
	reader := bufio.NewReaderSize(b.resR, 1<<16)
	for {
		raw, err := reader.ReadBytes(0)
		if len(raw) > 0 && raw[len(raw)-1] == 0 {
			raw = raw[:len(raw)-1]
		}
		if len(raw) > 0 {
			var m cdpMsg
			if uErr := json.Unmarshal(raw, &m); uErr == nil {
				b.mu.Lock()
				if m.ID != nil {
					if ch, ok := b.pending[*m.ID]; ok {
						delete(b.pending, *m.ID)
						ch <- m
					}
				} else {
					b.events = append(b.events, m)
					close(b.notifyCh)
					b.notifyCh = make(chan struct{})
				}
				b.mu.Unlock()
			}
		}
		if err != nil {
			b.mu.Lock()
			if !b.closed {
				b.closed = true
				close(b.closedCh)
				close(b.notifyCh)
			}
			b.mu.Unlock()
			return
		}
	}
}

func (b *browser) send(method string, params map[string]any, session string, timeout time.Duration) (json.RawMessage, error) {
	if params == nil {
		params = map[string]any{}
	}
	replyCh := make(chan cdpMsg, 1)

	b.mu.Lock()
	if b.closed {
		b.mu.Unlock()
		return nil, fmt.Errorf("%s: no reply", method)
	}
	b.nextID++
	mid := b.nextID
	b.pending[mid] = replyCh
	b.mu.Unlock()

	payload := map[string]any{
		"id":     mid,
		"method": method,
		"params": params,
	}
	if session != "" {
		payload["sessionId"] = session
	}
	data, err := json.Marshal(payload)
	if err != nil {
		b.removePending(mid)
		return nil, fmt.Errorf("%s: marshal: %w", method, err)
	}
	data = append(data, 0)

	b.writeMu.Lock()
	_, wErr := b.cmdW.Write(data)
	b.writeMu.Unlock()
	if wErr != nil {
		b.removePending(mid)
		return nil, fmt.Errorf("%s: write: %w", method, wErr)
	}

	timer := time.NewTimer(timeout)
	defer timer.Stop()

	select {
	case m := <-replyCh:
		if m.Error != nil {
			return nil, fmt.Errorf("%s: %s", method, m.Error.Message)
		}
		if len(m.Result) == 0 {
			return json.RawMessage("{}"), nil
		}
		return m.Result, nil
	case <-b.closedCh:
		b.removePending(mid)
		return nil, fmt.Errorf("%s: no reply", method)
	case <-timer.C:
		b.removePending(mid)
		return nil, fmt.Errorf("%s: no reply", method)
	}
}

func (b *browser) removePending(id int) {
	b.mu.Lock()
	delete(b.pending, id)
	b.mu.Unlock()
}

func (b *browser) mark() int {
	b.mu.Lock()
	defer b.mu.Unlock()
	return len(b.events)
}

func (b *browser) waitEvent(pred func(cdpMsg) bool, timeout time.Duration, since int) *cdpMsg {
	timer := time.NewTimer(timeout)
	defer timer.Stop()

	for {
		b.mu.Lock()
		for i := since; i < len(b.events); i++ {
			if pred(b.events[i]) {
				m := b.events[i]
				b.mu.Unlock()
				return &m
			}
		}
		since = len(b.events)
		if b.closed {
			b.mu.Unlock()
			return nil
		}
		ch := b.notifyCh
		b.mu.Unlock()

		select {
		case <-ch:
		case <-timer.C:
			return nil
		}
	}
}

func (b *browser) close() {
	_, _ = b.send("Browser.close", nil, "", 5*time.Second)
	done := make(chan struct{})
	go func() {
		_ = b.cmd.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		if b.cmd.Process != nil {
			_ = b.cmd.Process.Kill()
		}
		<-done
	}
	_ = b.cmdW.Close()
	_ = b.resR.Close()
}

type httpHit struct {
	Path        string
	Referer     string
	HasReferer  bool
	RequiredCSP string
}

type hitStore struct {
	mu   sync.Mutex
	hits []httpHit
}

func (s *hitStore) add(h httpHit) {
	s.mu.Lock()
	s.hits = append(s.hits, h)
	s.mu.Unlock()
}

func (s *hitStore) snapshot() []httpHit {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]httpHit, len(s.hits))
	copy(out, s.hits)
	return out
}

func startServer(ctx context.Context) (*http.Server, int, *hitStore, error) {
	ln, err := (&net.ListenConfig{}).Listen(ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		return nil, 0, nil, err
	}
	store := &hitStore{}
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.RequestURI()
		store.add(httpHit{
			Path:        path,
			Referer:     r.Header.Get("Referer"),
			HasReferer:  len(r.Header.Values("Referer")) > 0,
			RequiredCSP: r.Header.Get("Sec-Required-CSP"),
		})
		body := `<!doctype html><title>opened</title><script>window.__ran = 1</script><p>opened</p>`
		if strings.HasPrefix(path, "/moved-") {
			tag := strings.TrimPrefix(path, "/moved-")
			body = fmt.Sprintf(
				`<!doctype html><p>moved %s</p><script>parent.postMessage('moved-%s-ran','*');`+
					`fetch('/leak-%s').catch(()=>{});new Image().src='/leakimg-%s';`+
					`try{eval("fetch('/leakeval-%s')")}catch(e){}</script>`+
					`<script src="/leakext-%s.js"></script>`,
				tag, tag, tag, tag, tag, tag,
			)
		}
		if strings.HasPrefix(path, "/moved-ok") {
			w.Header().Set("Allow-CSP-From", "*")
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = io.WriteString(w, body) //nolint:gosec // G705: local loopback test fixture intentionally renders HTML for CSP test
	})
	srv := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		_ = srv.Serve(ln)
	}()
	tcpAddr, ok := ln.Addr().(*net.TCPAddr)
	if !ok {
		_ = srv.Close()
		return nil, 0, nil, errors.New("unexpected listener address type")
	}
	return srv, tcpAddr.Port, store, nil
}

func makeDiagram(port int) map[string]any {
	big := `style="font-size:20px;line-height:2.6"`
	opened := fmt.Sprintf("http://127.0.0.1:%d/opened", port)
	links := fmt.Sprintf(
		`<p %s><a id="l-http" href="%s?from=link">open</a><br>`+
			`<a id="l-js" href="javascript:parent.postMessage('clicks-js-stopped','*')">javascript</a><br>`+
			`<a id="l-rel" href="opened?from=relative">relative</a><br>`+
			`<a id="l-hash" href="#top">anchor</a></p>`,
		big, opened,
	)
	runHTML := fmt.Sprintf(
		`<p %s><script>parent.postMessage('clicks-ran','*')</script>`+
			`<button id="r-btn" style="font-size:20px" onclick="parent.postMessage('clicks-onclick','*')">button</button><br>`+
			`<a id="r-js" href="javascript:parent.postMessage('clicks-js','*')">javascript</a><br>`+
			`<a id="r-http" href="%s?from=run">open</a></p>`,
		big, opened,
	)
	moveHTML := func(tag string) string {
		return fmt.Sprintf(
			`<p>moves</p><script>setTimeout(() => { location.href = 'http://127.0.0.1:%d/moved-%s' }, 300)</script>`,
			port, tag,
		)
	}
	node := func(id, html string) map[string]any {
		return map[string]any{
			"id":           id,
			"label":        id,
			"kind":         "service",
			"group":        "g",
			"detailFormat": "html",
			"detail":       html,
		}
	}
	return map[string]any{
		"id":     "detail-clicks",
		"title":  "Clicks in descriptions",
		"groups": []map[string]any{{"id": "g", "label": "g"}},
		"nodes": []map[string]any{
			node("links", links),
			node("run", runHTML),
			node("move-ok", moveHTML("ok")),
			node("move-no", moveHTML("no")),
		},
		"edges": [][]string{{"links", "run"}},
	}
}

type targetInfo struct {
	TargetID        string `json:"targetId"`
	Type            string `json:"type"`
	CanAccessOpener *bool  `json:"canAccessOpener"`
}

type openedPageState struct {
	URL      string `json:"url"`
	Ready    string `json:"ready"`
	Ran      bool   `json:"ran"`
	Origin   string `json:"origin"`
	NoOpener bool   `json:"noOpener"`
	Referrer string `json:"referrer"`
}

func runScenarios(b *browser, pageHTML string, store *hitStore, log *tapLog) error {
	const defaultTimeout = 15 * time.Second

	if _, err := b.send("Target.setDiscoverTargets", map[string]any{"discover": true}, "", defaultTimeout); err != nil {
		return err
	}
	rawTarget, err := b.send("Target.createTarget", map[string]any{"url": "about:blank"}, "", defaultTimeout)
	if err != nil {
		return err
	}
	var created struct {
		TargetID string `json:"targetId"`
	}
	if err := json.Unmarshal(rawTarget, &created); err != nil {
		return err
	}
	pageTarget := created.TargetID

	rawAttach, err := b.send("Target.attachToTarget", map[string]any{
		"targetId": pageTarget,
		"flatten":  true,
	}, "", defaultTimeout)
	if err != nil {
		return err
	}
	var attached struct {
		SessionID string `json:"sessionId"`
	}
	if err := json.Unmarshal(rawAttach, &attached); err != nil {
		return err
	}
	page := attached.SessionID

	for _, m := range []string{"Page.enable", "Runtime.enable"} {
		if _, err := b.send(m, nil, page, defaultTimeout); err != nil {
			return err
		}
	}
	if _, err := b.send("Target.setAutoAttach", map[string]any{
		"autoAttach":             true,
		"waitForDebuggerOnStart": false,
		"flatten":                true,
	}, page, defaultTimeout); err != nil {
		return err
	}

	since := b.mark()
	if _, err := b.send("Page.navigate", map[string]any{
		"url": fileURL(pageHTML) + "?lang=en",
	}, page, defaultTimeout); err != nil {
		return err
	}
	b.waitEvent(func(m cdpMsg) bool {
		return m.Method == "Page.loadEventFired" && m.SessionID == page
	}, 20*time.Second, since)

	ev := func(expr, session string) (json.RawMessage, error) {
		raw, err := b.send("Runtime.evaluate", map[string]any{
			"expression":    expr,
			"returnByValue": true,
			"awaitPromise":  true,
		}, session, defaultTimeout)
		if err != nil {
			return nil, err
		}
		var resp struct {
			Result struct {
				Value json.RawMessage `json:"value"`
			} `json:"result"`
			ExceptionDetails json.RawMessage `json:"exceptionDetails"`
		}
		if err := json.Unmarshal(raw, &resp); err != nil {
			return nil, err
		}
		if len(resp.ExceptionDetails) > 0 && string(resp.ExceptionDetails) != "null" {
			s := string(resp.ExceptionDetails)
			if len(s) > 300 {
				s = s[:300]
			}
			return nil, fmt.Errorf("evaluate: %s", s)
		}
		return resp.Result.Value, nil
	}

	evString := func(expr, session string) (string, error) {
		raw, err := ev(expr, session)
		if err != nil {
			return "", err
		}
		if len(raw) == 0 || string(raw) == "null" {
			return "", nil
		}
		var s string
		if err := json.Unmarshal(raw, &s); err != nil {
			return "", err
		}
		return s, nil
	}

	evBool := func(expr, session string) (bool, error) {
		raw, err := ev(expr, session)
		if err != nil {
			return false, err
		}
		var v bool
		if err := json.Unmarshal(raw, &v); err != nil {
			return false, err
		}
		return v, nil
	}

	evInt := func(expr, session string) (int, error) {
		raw, err := ev(expr, session)
		if err != nil {
			return 0, err
		}
		var v int
		if err := json.Unmarshal(raw, &v); err != nil {
			return 0, err
		}
		return v, nil
	}

	evPair := func(expr, session string) (float64, float64, error) {
		raw, err := ev(expr, session)
		if err != nil {
			return 0, 0, err
		}
		var pair [2]float64
		if err := json.Unmarshal(raw, &pair); err != nil {
			return 0, 0, err
		}
		return pair[0], pair[1], nil
	}

	click := func(x, y float64) error {
		steps := []map[string]any{
			{"type": "mouseMoved", "x": x, "y": y},
			{"type": "mousePressed", "x": x, "y": y, "button": "left", "buttons": 1, "clickCount": 1},
			{"type": "mouseReleased", "x": x, "y": y, "button": "left", "buttons": 0, "clickCount": 1},
		}
		for _, params := range steps {
			if _, err := b.send("Input.dispatchMouseEvent", params, page, defaultTimeout); err != nil {
				return err
			}
		}
		return nil
	}

	openFrame := func(doClick func() error) (string, error) {
		mark := b.mark()
		if err := doClick(); err != nil {
			return "", err
		}
		m := b.waitEvent(func(ev cdpMsg) bool {
			if ev.Method != "Target.attachedToTarget" || ev.SessionID != page {
				return false
			}
			var p struct {
				TargetInfo targetInfo `json:"targetInfo"`
			}
			return json.Unmarshal(ev.Params, &p) == nil && p.TargetInfo.Type == "iframe"
		}, 10*time.Second, mark)
		if m == nil {
			return "", errors.New("the description frame did not show up as its own target")
		}
		var p struct {
			SessionID string `json:"sessionId"`
		}
		if err := json.Unmarshal(m.Params, &p); err != nil {
			return "", err
		}
		return p.SessionID, nil
	}

	clickNode := func(nid string) (string, error) {
		nidJSON, err := json.Marshal(nid)
		if err != nil {
			return "", err
		}
		expr := fmt.Sprintf(
			`(() => { const n = nodeById(%s), r = cv.getBoundingClientRect(); `+
				`return [(n.x + n.w / 2 - view.x) * view.k + r.left, (n.y + n.h / 2 - view.y) * view.k + r.top]; })()`,
			string(nidJSON),
		)
		x, y, err := evPair(expr, page)
		if err != nil {
			return "", err
		}
		return openFrame(func() error { return click(x, y) })
	}

	clickInFrame := func(frame, sel string) error {
		selJSON, err := json.Marshal(sel)
		if err != nil {
			return err
		}
		deadline := time.Now().Add(10 * time.Second)
		var x, y float64
		for {
			rawDoc, err := b.send("DOM.getDocument", map[string]any{"depth": 0}, frame, defaultTimeout)
			if err != nil {
				return err
			}
			var doc struct {
				Root struct {
					NodeID int `json:"nodeId"`
				} `json:"root"`
			}
			if err := json.Unmarshal(rawDoc, &doc); err != nil {
				return err
			}
			rawNode, err := b.send("DOM.querySelector", map[string]any{
				"nodeId":   doc.Root.NodeID,
				"selector": sel,
			}, frame, defaultTimeout)
			if err != nil {
				return err
			}
			var qNode struct {
				NodeID int `json:"nodeId"`
			}
			if err := json.Unmarshal(rawNode, &qNode); err != nil {
				return err
			}
			if qNode.NodeID != 0 {
				rawBox, err := b.send("DOM.getBoxModel", map[string]any{"nodeId": qNode.NodeID}, frame, defaultTimeout)
				if err != nil {
					return err
				}
				var box struct {
					Model struct {
						Border []float64 `json:"border"`
					} `json:"model"`
				}
				if err := json.Unmarshal(rawBox, &box); err != nil {
					return err
				}
				fx, fy, err := evPair(
					`(() => { const r = document.getElementById('detailFrame').getBoundingClientRect(); return [r.left, r.top]; })()`,
					page,
				)
				if err != nil {
					return err
				}
				q := box.Model.Border
				x = fx + (q[0]+q[4])/2
				y = fy + (q[1]+q[5])/2
				if _, err := b.send("Input.dispatchMouseEvent", map[string]any{
					"type": "mouseMoved",
					"x":    x,
					"y":    y,
				}, page, defaultTimeout); err != nil {
					return err
				}
				hovered, err := evBool(fmt.Sprintf(`document.querySelector(%s).matches(':hover')`, string(selJSON)), frame)
				if err != nil {
					return err
				}
				if hovered {
					break
				}
			}
			if time.Now().After(deadline) {
				return fmt.Errorf("the mouse never reached %s in the frame", sel)
			}
			time.Sleep(200 * time.Millisecond)
		}
		return click(x, y)
	}

	frameURL := func(frame string) (string, error) {
		return evString("location.href", frame)
	}

	newTabAfter := func(action func() error, wait time.Duration) (*targetInfo, error) {
		mark := b.mark()
		if err := action(); err != nil {
			return nil, err
		}
		m := b.waitEvent(func(ev cdpMsg) bool {
			if ev.Method != "Target.targetCreated" {
				return false
			}
			var p struct {
				TargetInfo targetInfo `json:"targetInfo"`
			}
			return json.Unmarshal(ev.Params, &p) == nil &&
				p.TargetInfo.Type == "page" &&
				p.TargetInfo.TargetID != pageTarget
		}, wait, mark)
		if m == nil {
			return nil, nil
		}
		var p struct {
			TargetInfo targetInfo `json:"targetInfo"`
		}
		if err := json.Unmarshal(m.Params, &p); err != nil {
			return nil, err
		}
		return &p.TargetInfo, nil
	}

	openedPage := func(info *targetInfo, wantFrom string) (*openedPageState, error) {
		rawTab, err := b.send("Target.attachToTarget", map[string]any{
			"targetId": info.TargetID,
			"flatten":  true,
		}, "", defaultTimeout)
		if err != nil {
			return nil, err
		}
		var tabAttach struct {
			SessionID string `json:"sessionId"`
		}
		if err := json.Unmarshal(rawTab, &tabAttach); err != nil {
			return nil, err
		}
		tab := tabAttach.SessionID
		deadline := time.Now().Add(10 * time.Second)
		var seen *openedPageState
		for time.Now().Before(deadline) {
			s, err := evString(
				`JSON.stringify({url: location.href, ready: document.readyState, ran: window.__ran === 1,`+
					` origin: self.origin, noOpener: window.opener === null, referrer: document.referrer})`,
				tab,
			)
			if err != nil {
				return nil, err
			}
			var st openedPageState
			if err := json.Unmarshal([]byte(s), &st); err != nil {
				return nil, err
			}
			seen = &st
			if strings.Contains(st.URL, wantFrom) && st.Ready == "complete" {
				break
			}
			time.Sleep(200 * time.Millisecond)
		}
		_, _ = b.send("Target.closeTarget", map[string]any{"targetId": info.TargetID}, "", defaultTimeout)
		return seen, nil
	}

	messagesStr := func() (string, error) {
		raw, err := ev("window.__m", page)
		if err != nil {
			return "", err
		}
		return string(raw), nil
	}

	if _, err := ev("window.__m = []; addEventListener('message', e => window.__m.push(String(e.data))); true", page); err != nil {
		return err
	}

	// Scripts stopped (the default): links
	frame, err := clickNode("links")
	if err != nil {
		return err
	}
	log.ok("A click on a node opens its HTML description in a frame (its own process)", frame != "", "")

	sb, err := evString("document.getElementById('detailFrame').getAttribute('sandbox')", page)
	if err != nil {
		return err
	}
	log.ok("The frame has no allow-scripts", sb == "allow-popups allow-popups-to-escape-sandbox", sb)

	info, err := newTabAfter(func() error { return clickInFrame(frame, "#l-http") }, 6*time.Second)
	if err != nil {
		return err
	}
	log.ok("A click on an http(s) link opens a new tab", info != nil, "no new tab")
	if info != nil {
		noAccess := info.CanAccessOpener != nil && !*info.CanAccessOpener
		log.ok("The new tab gets no access to the frame that opened it (noopener)", noAccess, info)
		seen, err := openedPage(info, "from=link")
		if err != nil {
			return err
		}
		log.ok(
			"The new tab is a normal page: its own origin, and its scripts run (allow-popups-to-escape-sandbox)",
			seen != nil && seen.Ran && strings.HasPrefix(seen.Origin, "http://127.0.0.1:"),
			seen,
		)
		log.ok("The new tab has no opener and no referrer", seen != nil && seen.NoOpener && seen.Referrer == "", seen)
	}

	var req []httpHit
	for _, h := range store.snapshot() {
		if strings.HasPrefix(h.Path, "/opened?from=link") {
			req = append(req, h)
		}
	}
	log.ok("The request for the new tab carries no Referer header", len(req) == 1 && !req[0].HasReferer, req)

	fURL, err := frameURL(frame)
	if err != nil {
		return err
	}
	log.ok("The frame stays on its description after the click", fURL == "about:srcdoc", fURL)

	for _, tc := range []struct{ sel, what string }{
		{"#l-js", "javascript:"},
		{"#l-rel", "relative"},
		{"#l-hash", "#anchor"},
	} {
		tabInfo, err := newTabAfter(func() error { return clickInFrame(frame, tc.sel) }, 2*time.Second)
		if err != nil {
			return err
		}
		curURL, err := frameURL(frame)
		if err != nil {
			return err
		}
		log.ok(
			fmt.Sprintf("A click on a %s link opens nothing and the frame stays", tc.what),
			tabInfo == nil && curURL == "about:srcdoc",
			fmt.Sprintf("(%v, %s)", tabInfo, curURL),
		)
	}

	msgLen, err := evInt("window.__m.length", page)
	if err != nil {
		return err
	}
	msgs, err := messagesStr()
	if err != nil {
		return err
	}
	log.ok("No script ran in the frame (the javascript: link lost its target)", msgLen == 0, msgs)

	// Run scripts
	runButton := func() (float64, float64, error) {
		return evPair(
			`(() => { const r = document.getElementById('detailRun').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
			page,
		)
	}
	sandbox := func() (string, error) {
		return evString("document.getElementById('detailFrame').getAttribute('sandbox')", page)
	}

	if _, err := clickNode("run"); err != nil {
		return err
	}
	ranBefore, err := evBool("window.__m.includes('clicks-ran')", page)
	if err != nil {
		return err
	}
	msgs, err = messagesStr()
	if err != nil {
		return err
	}
	log.ok("Before Run scripts, the description's script has not run", !ranBefore, msgs)

	bx, by, err := runButton()
	if err != nil {
		return err
	}
	for _, count := range []int{1, 2} {
		if _, err := b.send("Input.dispatchMouseEvent", map[string]any{
			"type": "mousePressed", "x": bx, "y": by, "button": "left", "buttons": 1, "clickCount": count,
		}, page, defaultTimeout); err != nil {
			return err
		}
		if _, err := b.send("Input.dispatchMouseEvent", map[string]any{
			"type": "mouseReleased", "x": bx, "y": by, "button": "left", "buttons": 0, "clickCount": count,
		}, page, defaultTimeout); err != nil {
			return err
		}
	}
	time.Sleep(1 * time.Second)
	sb, err = sandbox()
	if err != nil {
		return err
	}
	ranAfterDbl, err := evBool("window.__m.includes('clicks-ran')", page)
	if err != nil {
		return err
	}
	msgs, err = messagesStr()
	if err != nil {
		return err
	}
	log.ok(
		"A double-click on Run scripts right after it appeared does not allow the scripts",
		sb == "allow-popups allow-popups-to-escape-sandbox" && !ranAfterDbl,
		fmt.Sprintf("(%s, %s)", sb, msgs),
	)

	frame, err = openFrame(func() error { return click(bx, by) })
	if err != nil {
		return err
	}
	sb, err = sandbox()
	if err != nil {
		return err
	}
	log.ok(
		"A click on Run scripts rebuilds the frame with allow-scripts (and no allow-same-origin)",
		sb == "allow-popups allow-popups-to-escape-sandbox allow-scripts",
		sb,
	)

	waitForMsg := func(msg string, timeout time.Duration) (bool, error) {
		msgJSON, err := json.Marshal(msg)
		if err != nil {
			return false, err
		}
		expr := fmt.Sprintf("window.__m.includes(%s)", string(msgJSON))
		deadline := time.Now().Add(timeout)
		for {
			found, err := evBool(expr, page)
			if err != nil {
				return false, err
			}
			if found || time.Now().After(deadline) {
				return found, nil
			}
			time.Sleep(100 * time.Millisecond)
		}
	}

	ran, err := waitForMsg("clicks-ran", 5*time.Second)
	if err != nil {
		return err
	}
	msgs, err = messagesStr()
	if err != nil {
		return err
	}
	log.ok("After Run scripts, the description's script runs", ran, msgs)

	btnTab, err := newTabAfter(func() error { return clickInFrame(frame, "#r-btn") }, 2*time.Second)
	if err != nil {
		return err
	}
	onclickRan, err := waitForMsg("clicks-onclick", 3*time.Second)
	if err != nil {
		return err
	}
	curURL, err := frameURL(frame)
	if err != nil {
		return err
	}
	msgs, err = messagesStr()
	if err != nil {
		return err
	}
	log.ok(
		"With scripts allowed, a click on a button runs its onclick inside the frame and opens no tab",
		onclickRan && btnTab == nil && curURL == "about:srcdoc",
		fmt.Sprintf("(%s, %v)", msgs, btnTab),
	)

	jsTab, err := newTabAfter(func() error { return clickInFrame(frame, "#r-js") }, 2*time.Second)
	if err != nil {
		return err
	}
	jsRan, err := evBool("window.__m.includes('clicks-js')", page)
	if err != nil {
		return err
	}
	curURL, err = frameURL(frame)
	if err != nil {
		return err
	}
	msgs, err = messagesStr()
	if err != nil {
		return err
	}
	log.ok(
		"With scripts allowed, a javascript: link still opens nothing and runs nothing (its target was removed)",
		jsTab == nil && !jsRan && curURL == "about:srcdoc",
		fmt.Sprintf("(%s, %v)", msgs, jsTab),
	)

	runTab, err := newTabAfter(func() error { return clickInFrame(frame, "#r-http") }, 6*time.Second)
	if err != nil {
		return err
	}
	log.ok(
		"With scripts allowed, an http(s) link still opens a new tab without an opener",
		runTab != nil && runTab.CanAccessOpener != nil && !*runTab.CanAccessOpener,
		runTab,
	)
	if runTab != nil {
		seen, err := openedPage(runTab, "from=run")
		if err != nil {
			return err
		}
		log.ok(
			"That tab is a normal page with no opener and no referrer",
			seen != nil && seen.Ran && seen.NoOpener && seen.Referrer == "",
			seen,
		)
	}

	// A running script moves the frame to another address: the frame's csp attribute decides what happens there.
	for _, tc := range []struct {
		tag    string
		agrees bool
	}{
		{"ok", true},
		{"no", false},
	} {
		if _, err := clickNode("move-" + tc.tag); err != nil {
			return err
		}
		time.Sleep(1 * time.Second)
		bx, by, err := runButton()
		if err != nil {
			return err
		}
		if _, err := openFrame(func() error { return click(bx, by) }); err != nil {
			return err
		}
		wantPath := "/moved-" + tc.tag
		deadline := time.Now().Add(6 * time.Second)
		for time.Now().Before(deadline) {
			found := false
			for _, h := range store.snapshot() {
				if h.Path == wantPath {
					found = true
					break
				}
			}
			if found {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		time.Sleep(1500 * time.Millisecond)

		var moved []httpHit
		var leaks []string
		for _, h := range store.snapshot() {
			if h.Path == wantPath {
				moved = append(moved, h)
			}
			if strings.Contains(h.Path, tc.tag) &&
				(strings.HasPrefix(h.Path, "/leak-") ||
					strings.HasPrefix(h.Path, "/leakimg-") ||
					strings.HasPrefix(h.Path, "/leakeval-") ||
					strings.HasPrefix(h.Path, "/leakext-")) {
				leaks = append(leaks, h.Path)
			}
		}
		detailCSP, err := evString("DETAIL_CSP_SCRIPTS", page)
		if err != nil {
			return err
		}
		log.ok(
			fmt.Sprintf("A running script can move the frame away (the request for the '%s' page goes out, asking for the frame's CSP)", tc.tag),
			len(moved) == 1 && moved[0].RequiredCSP == detailCSP,
			moved,
		)
		movedRan, err := evBool(fmt.Sprintf("window.__m.includes('moved-%s-ran')", tc.tag), page)
		if err != nil {
			return err
		}
		msgs, err = messagesStr()
		if err != nil {
			return err
		}
		if tc.agrees {
			log.ok(
				"A page that agrees to the frame's CSP is shown, and the CSP holds it: no fetch, image, external script or eval gets out",
				movedRan && len(leaks) == 0,
				fmt.Sprintf("(%s, %v)", msgs, leaks),
			)
		} else {
			log.ok(
				"A page that does not agree to the frame's CSP is not shown (Chromium blocks it)",
				!movedRan && len(leaks) == 0,
				fmt.Sprintf("(%s, %v)", msgs, leaks),
			)
		}
	}

	return nil
}

func findRepoRoot() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", errors.New("could not locate repository root (go.mod not found)")
		}
		dir = parent
	}
}

func writeJSONNoEscape(path string, v any) error {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return err
	}
	return os.WriteFile(path, buf.Bytes(), 0o600)
}

func run(args []string, stdout, stderr io.Writer) int {
	if len(args) != 2 {
		_, _ = fmt.Fprintln(stderr, "Usage: detail-clicks <chromium> <work dir>")
		return 2
	}
	exe := args[0]
	work, err := filepath.Abs(args[1])
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "resolve work dir: %v\n", err)
		return 1
	}
	if err := os.MkdirAll(work, 0o750); err != nil {
		_, _ = fmt.Fprintf(stderr, "create work dir: %v\n", err)
		return 1
	}

	repoRoot, err := findRepoRoot()
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "find repo root: %v\n", err)
		return 1
	}

	ctx := context.Background()
	srv, port, store, err := startServer(ctx)
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "start server: %v\n", err)
		return 1
	}
	defer func() {
		shutCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutCtx)
	}()

	srcJSON := filepath.Join(work, "clicks.json")
	pageHTML := filepath.Join(work, "clicks.html")
	if err := writeJSONNoEscape(srcJSON, makeDiagram(port)); err != nil {
		_, _ = fmt.Fprintf(stderr, "write clicks.json: %v\n", err)
		return 1
	}
	if err := buildHTML(ctx, repoRoot, srcJSON, pageHTML); err != nil {
		_, _ = fmt.Fprintf(stderr, "build clicks.html: %v\n", err)
		return 1
	}

	logFile, err := os.Create(filepath.Join(work, "chromium.log"))
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "create chromium.log: %v\n", err)
		return 1
	}
	defer func() { _ = logFile.Close() }()

	log := &tapLog{}
	b, err := newBrowser(ctx, exe, filepath.Join(work, "profile"), logFile)
	if err != nil {
		log.ok("detail-clicks ran to the end", false, err)
	} else {
		defer b.close()
		if err := runScenarios(b, pageHTML, store, log); err != nil {
			log.ok("detail-clicks ran to the end", false, err)
		}
	}

	for _, line := range log.lines {
		_, _ = fmt.Fprintln(stdout, line)
	}
	_, _ = fmt.Fprintln(stdout, "# done")
	return 0
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}
