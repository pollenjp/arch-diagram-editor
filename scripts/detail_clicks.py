#!/usr/bin/env python3
"""Real clicks in the description panel of arch-diagram-editor (scripts/test.sh, section 9c).

Drives headless Chromium over the DevTools protocol on a pipe (--remote-debugging-pipe; standard library only), in real
time and with Chromium's default process model, and prints TAP lines ("ok - …" / "not ok - …", then "# done"):

- a click on an http(s) link in an HTML description opens a new tab that is a normal page (its own origin, its scripts
  run) with no opener and no referrer, and the description frame stays where it was;
- a click on a javascript:, relative or #anchor link opens nothing and the frame stays (those targets were removed);
- Run scripts ignores a double-click and a press right after it appeared; a single press later rebuilds the frame with
  its scripts running; then a button's onclick runs inside the frame, a javascript: link still opens nothing (Chromium
  does not run them in a sandboxed frame), and an http(s) link still opens a new tab without an opener;
- when a running script moves the frame to another address, the page there is not shown unless it agrees to the frame's
  CSP (Allow-CSP-From), and when it agrees, that CSP holds it (no fetch, image, external script or eval gets out).

    python3 scripts/detail_clicks.py <chromium> <work dir>
"""

import fcntl
import http.server
import json
import os
import subprocess
import sys
import threading
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = []


def ok(name, cond, detail=""):
    OUT.append(("ok - " if cond else "not ok - ") + name + ("" if cond else " :: " + str(detail)))


class Browser:
    """Chromium with --remote-debugging-pipe: commands go to its fd 3, replies and events come from its fd 4."""

    def __init__(self, exe, user_data_dir, log):
        cmd_r, self.cmd_w = os.pipe()
        self.res_r, res_w = os.pipe()

        def child_fds():
            # Copy both ends above 10 first, so that neither dup2 below can close the other before it is copied.
            a = fcntl.fcntl(cmd_r, fcntl.F_DUPFD, 10)
            b = fcntl.fcntl(res_w, fcntl.F_DUPFD, 10)
            os.dup2(a, 3)
            os.dup2(b, 4)

        args = [exe, "--headless=new", "--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                f"--user-data-dir={user_data_dir}", "--window-size=1400,900", "--remote-debugging-pipe", "about:blank"]
        self.proc = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=log, stderr=log, preexec_fn=child_fds,
                                     close_fds=False)
        os.close(cmd_r)
        os.close(res_w)
        self.cv = threading.Condition()
        self.replies, self.events, self.next_id, self.closed = {}, [], 0, False
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        buf = b""
        while True:
            try:
                chunk = os.read(self.res_r, 1 << 16)
            except OSError:
                chunk = b""
            with self.cv:
                if not chunk:
                    self.closed = True
                    self.cv.notify_all()
                    return
                buf += chunk
                *msgs, buf = buf.split(b"\0")
                for raw in msgs:
                    m = json.loads(raw)
                    if "id" in m:
                        self.replies[m["id"]] = m
                    else:
                        self.events.append(m)
                self.cv.notify_all()

    def send(self, method, params=None, session=None, timeout=15):
        with self.cv:
            self.next_id += 1
            mid = self.next_id
        msg = {"id": mid, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        data = json.dumps(msg).encode() + b"\0"
        while data:
            data = data[os.write(self.cmd_w, data):]
        end = time.monotonic() + timeout
        with self.cv:
            while mid not in self.replies:
                left = end - time.monotonic()
                if left <= 0 or self.closed:
                    raise RuntimeError(f"{method}: no reply")
                self.cv.wait(left)
            m = self.replies.pop(mid)
        if "error" in m:
            raise RuntimeError(f"{method}: {m['error'].get('message')}")
        return m.get("result", {})

    def mark(self):
        with self.cv:
            return len(self.events)

    def wait_event(self, pred, timeout, since=0):
        end = time.monotonic() + timeout
        with self.cv:
            while True:
                for m in self.events[since:]:
                    if pred(m):
                        return m
                left = end - time.monotonic()
                if left <= 0 or self.closed:
                    return None
                self.cv.wait(left)

    def close(self):
        try:
            self.send("Browser.close", timeout=5)
        except RuntimeError:
            pass
        try:
            self.proc.wait(10)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()


def serve():
    """A page to open from a link: it says whether its own script ran; every request is kept with its Referer header."""
    hits = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            hits.append({"path": self.path, "referer": self.headers.get("Referer"),
                         "required_csp": self.headers.get("Sec-Required-CSP")})
            body = b"<!doctype html><title>opened</title><script>window.__ran = 1</script><p>opened</p>"
            if self.path.startswith("/moved-"):
                tag = self.path[len("/moved-"):]
                body = (f"<!doctype html><p>moved {tag}</p><script>parent.postMessage('moved-{tag}-ran','*');"
                        f"fetch('/leak-{tag}').catch(()=>{{}});new Image().src='/leakimg-{tag}';"
                        f"try{{eval(\"fetch('/leakeval-{tag}')\")}}catch(e){{}}</script>"
                        f"<script src=\"/leakext-{tag}.js\"></script>").encode()
            self.send_response(200)
            if self.path.startswith("/moved-ok"):
                self.send_header("Allow-CSP-From", "*")
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, hits


def diagram(port):
    big = 'style="font-size:20px;line-height:2.6"'
    opened = f"http://127.0.0.1:{port}/opened"
    links = (f'<p {big}><a id="l-http" href="{opened}?from=link">open</a><br>'
             "<a id=\"l-js\" href=\"javascript:parent.postMessage('clicks-js-stopped','*')\">javascript</a><br>"
             '<a id="l-rel" href="opened?from=relative">relative</a><br><a id="l-hash" href="#top">anchor</a></p>')
    run = (f"<p {big}><script>parent.postMessage('clicks-ran','*')</script>"
           "<button id=\"r-btn\" style=\"font-size:20px\" onclick=\"parent.postMessage('clicks-onclick','*')\">button</button><br>"
           "<a id=\"r-js\" href=\"javascript:parent.postMessage('clicks-js','*')\">javascript</a><br>"
           f'<a id="r-http" href="{opened}?from=run">open</a></p>')
    move = "<p>moves</p><script>setTimeout(() => {{ location.href = 'http://127.0.0.1:%d/moved-%s' }}, 300)</script>"
    node = lambda i, html: {"id": i, "label": i, "kind": "service", "group": "g", "detailFormat": "html", "detail": html}
    return {"id": "detail-clicks", "title": "Clicks in descriptions", "groups": [{"id": "g", "label": "g"}],
            "nodes": [node("links", links), node("run", run), node("move-ok", move.replace("{{", "{").replace("}}", "}") % (port, "ok")),
                      node("move-no", move.replace("{{", "{").replace("}}", "}") % (port, "no"))],
            "edges": [["links", "run"]]}


def main():
    exe, work = sys.argv[1], sys.argv[2]
    os.makedirs(work, exist_ok=True)
    srv, hits = serve()
    src = os.path.join(work, "clicks.json")
    page_html = os.path.join(work, "clicks.html")
    with open(src, "w", encoding="utf-8") as f:
        json.dump(diagram(srv.server_address[1]), f, ensure_ascii=False)
    subprocess.run([os.path.join(REPO, "scripts", "build.sh"), src, page_html], check=True, stdout=subprocess.DEVNULL)
    with open(os.path.join(work, "chromium.log"), "w", encoding="utf-8") as log:
        b = Browser(exe, os.path.join(work, "profile"), log)
        try:
            run(b, page_html, hits)
        except Exception as e:  # noqa: BLE001 - report any failure as a TAP line
            ok("detail-clicks ran to the end", False, repr(e))
        finally:
            b.close()
            srv.shutdown()
    print("\n".join(OUT))
    print("# done")


def run(b, page_html, hits):
    b.send("Target.setDiscoverTargets", {"discover": True})
    page_target = b.send("Target.createTarget", {"url": "about:blank"})["targetId"]
    page = b.send("Target.attachToTarget", {"targetId": page_target, "flatten": True})["sessionId"]
    for m in ("Page.enable", "Runtime.enable"):
        b.send(m, session=page)
    b.send("Target.setAutoAttach", {"autoAttach": True, "waitForDebuggerOnStart": False, "flatten": True}, session=page)
    since = b.mark()
    b.send("Page.navigate", {"url": "file://" + page_html + "?lang=en"}, session=page)
    b.wait_event(lambda m: m.get("method") == "Page.loadEventFired" and m.get("sessionId") == page, 20, since)

    def ev(expr, session=page):
        r = b.send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, session=session)
        if "exceptionDetails" in r:
            raise RuntimeError("evaluate: " + json.dumps(r["exceptionDetails"])[:300])
        return r["result"].get("value")

    def click(x, y):
        for kind, extra in (("mouseMoved", {}), ("mousePressed", {"button": "left", "buttons": 1, "clickCount": 1}),
                            ("mouseReleased", {"button": "left", "buttons": 0, "clickCount": 1})):
            b.send("Input.dispatchMouseEvent", {"type": kind, "x": x, "y": y, **extra}, session=page)

    def open_frame(do_click):
        """Clicks something that (re)builds the description frame; returns the new frame's session."""
        since = b.mark()
        do_click()
        m = b.wait_event(lambda m: m.get("method") == "Target.attachedToTarget" and m.get("sessionId") == page
                         and m["params"]["targetInfo"]["type"] == "iframe", 10, since)
        if not m:
            raise RuntimeError("the description frame did not show up as its own target")
        return m["params"]["sessionId"]

    def click_node(nid):
        x, y = ev(f"(() => {{ const n = nodeById({json.dumps(nid)}), r = cv.getBoundingClientRect();"
                  " return [(n.x + n.w / 2 - view.x) * view.k + r.left, (n.y + n.h / 2 - view.y) * view.k + r.top]; })()")
        return open_frame(lambda: click(x, y))

    def click_in_frame(frame, sel):
        """Clicks the element `sel` in the frame (coordinates: the frame's own box plus the frame's place in the page).

        Presses only once the mouse at that point hovers `sel` inside the frame, so that a click is known to reach the
        frame (a new frame takes a moment before it gets input) and a test that expects nothing to happen is meaningful.
        """
        end = time.monotonic() + 10
        while True:
            root = b.send("DOM.getDocument", {"depth": 0}, session=frame)["root"]["nodeId"]
            node = b.send("DOM.querySelector", {"nodeId": root, "selector": sel}, session=frame)["nodeId"]
            if node:
                q = b.send("DOM.getBoxModel", {"nodeId": node}, session=frame)["model"]["border"]
                fx, fy = ev("(() => { const r = document.getElementById('detailFrame').getBoundingClientRect(); return [r.left, r.top]; })()")
                x, y = fx + (q[0] + q[4]) / 2, fy + (q[1] + q[5]) / 2
                b.send("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y}, session=page)
                hovered = b.send("Runtime.evaluate", {"expression": f"document.querySelector({json.dumps(sel)}).matches(':hover')",
                                                      "returnByValue": True}, session=frame)["result"].get("value")
                if hovered:
                    break
            if time.monotonic() > end:
                raise RuntimeError(f"the mouse never reached {sel} in the frame")
            time.sleep(0.2)
        click(x, y)

    def frame_url(frame):
        return b.send("Runtime.evaluate", {"expression": "location.href", "returnByValue": True}, session=frame)["result"].get("value")

    def new_tab_after(action, wait=6):
        since = b.mark()
        action()
        m = b.wait_event(lambda m: m.get("method") == "Target.targetCreated" and m["params"]["targetInfo"]["type"] == "page"
                         and m["params"]["targetInfo"]["targetId"] != page_target, wait, since)
        return m and m["params"]["targetInfo"]

    def opened_page(info, want_from):
        tab = b.send("Target.attachToTarget", {"targetId": info["targetId"], "flatten": True})["sessionId"]
        end, seen = time.monotonic() + 10, None
        while time.monotonic() < end:
            seen = ev("JSON.stringify({url: location.href, ready: document.readyState, ran: window.__ran === 1,"
                      " origin: self.origin, noOpener: window.opener === null, referrer: document.referrer})", session=tab)
            seen = json.loads(seen)
            if want_from in seen["url"] and seen["ready"] == "complete":
                break
            time.sleep(0.2)
        b.send("Target.closeTarget", {"targetId": info["targetId"]})
        return seen

    ev("window.__m = []; addEventListener('message', e => window.__m.push(String(e.data))); true")

    # Scripts stopped (the default): links
    frame = click_node("links")
    ok("A click on a node opens its HTML description in a frame (its own process)", bool(frame))
    ok("The frame has no allow-scripts", ev("document.getElementById('detailFrame').getAttribute('sandbox')")
       == "allow-popups allow-popups-to-escape-sandbox", ev("document.getElementById('detailFrame').getAttribute('sandbox')"))
    info = new_tab_after(lambda: click_in_frame(frame, "#l-http"))
    ok("A click on an http(s) link opens a new tab", bool(info), "no new tab")
    if info:
        ok("The new tab gets no access to the frame that opened it (noopener)", info.get("canAccessOpener") is False, info)
        seen = opened_page(info, "from=link")
        ok("The new tab is a normal page: its own origin, and its scripts run (allow-popups-to-escape-sandbox)",
           seen and seen["ran"] and seen["origin"].startswith("http://127.0.0.1:"), seen)
        ok("The new tab has no opener and no referrer", seen and seen["noOpener"] and seen["referrer"] == "", seen)
    req = [h for h in hits if h["path"].startswith("/opened?from=link")]
    ok("The request for the new tab carries no Referer header", len(req) == 1 and req[0]["referer"] is None, req)
    ok("The frame stays on its description after the click", frame_url(frame) == "about:srcdoc", frame_url(frame))
    for sel, what in (("#l-js", "javascript:"), ("#l-rel", "relative"), ("#l-hash", "#anchor")):
        info = new_tab_after(lambda: click_in_frame(frame, sel), 2)
        ok(f"A click on a {what} link opens nothing and the frame stays", not info and frame_url(frame) == "about:srcdoc",
           (info, frame_url(frame)))
    ok("No script ran in the frame (the javascript: link lost its target)", ev("window.__m.length") == 0, ev("window.__m"))

    # Run scripts
    def run_button():
        return ev("(() => { const r = document.getElementById('detailRun').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")

    def sandbox():
        return ev("document.getElementById('detailFrame').getAttribute('sandbox')")

    click_node("run")
    ok("Before Run scripts, the description's script has not run", ev("window.__m.includes('clicks-ran')") is False, ev("window.__m"))
    bx, by = run_button()
    for count in (1, 2):  # a double-click, right after the button appeared
        b.send("Input.dispatchMouseEvent", {"type": "mousePressed", "x": bx, "y": by, "button": "left", "buttons": 1, "clickCount": count}, session=page)
        b.send("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": bx, "y": by, "button": "left", "buttons": 0, "clickCount": count}, session=page)
    time.sleep(1.0)
    ok("A double-click on Run scripts right after it appeared does not allow the scripts",
       sandbox() == "allow-popups allow-popups-to-escape-sandbox" and not ev("window.__m.includes('clicks-ran')"), (sandbox(), ev("window.__m")))
    frame = open_frame(lambda: click(bx, by))
    ok("A click on Run scripts rebuilds the frame with allow-scripts (and no allow-same-origin)",
       ev("document.getElementById('detailFrame').getAttribute('sandbox')") == "allow-popups allow-popups-to-escape-sandbox allow-scripts",
       ev("document.getElementById('detailFrame').getAttribute('sandbox')"))
    end = time.monotonic() + 5
    while time.monotonic() < end and not ev("window.__m.includes('clicks-ran')"):
        time.sleep(0.1)
    ok("After Run scripts, the description's script runs", ev("window.__m.includes('clicks-ran')"), ev("window.__m"))
    info = new_tab_after(lambda: click_in_frame(frame, "#r-btn"), 2)
    end = time.monotonic() + 3
    while time.monotonic() < end and not ev("window.__m.includes('clicks-onclick')"):
        time.sleep(0.1)
    ok("With scripts allowed, a click on a button runs its onclick inside the frame and opens no tab",
       ev("window.__m.includes('clicks-onclick')") and not info and frame_url(frame) == "about:srcdoc", (ev("window.__m"), info))
    info = new_tab_after(lambda: click_in_frame(frame, "#r-js"), 2)
    ok("With scripts allowed, a javascript: link still opens nothing and runs nothing (its target was removed)",
       not info and not ev("window.__m.includes('clicks-js')") and frame_url(frame) == "about:srcdoc", (ev("window.__m"), info))
    info = new_tab_after(lambda: click_in_frame(frame, "#r-http"))
    ok("With scripts allowed, an http(s) link still opens a new tab without an opener",
       bool(info) and info.get("canAccessOpener") is False, info)
    if info:
        seen = opened_page(info, "from=run")
        ok("That tab is a normal page with no opener and no referrer",
           seen and seen["ran"] and seen["noOpener"] and seen["referrer"] == "", seen)

    # A running script moves the frame to another address: the frame's csp attribute decides what happens there.
    for tag, agrees in (("ok", True), ("no", False)):
        click_node(f"move-{tag}")
        time.sleep(1.0)
        bx, by = run_button()
        open_frame(lambda: click(bx, by))
        end = time.monotonic() + 6
        while time.monotonic() < end and not any(h["path"] == f"/moved-{tag}" for h in hits):
            time.sleep(0.1)
        time.sleep(1.5)
        moved = [h for h in hits if h["path"] == f"/moved-{tag}"]
        leaks = [h["path"] for h in hits if h["path"].startswith(("/leak-", "/leakimg-", "/leakeval-", "/leakext-")) and tag in h["path"]]
        ok(f"A running script can move the frame away (the request for the {tag!r} page goes out, asking for the frame's CSP)",
           len(moved) == 1 and moved[0]["required_csp"] == ev("DETAIL_CSP_SCRIPTS"), moved)
        if agrees:
            ok("A page that agrees to the frame's CSP is shown, and the CSP holds it: no fetch, image, external script or eval gets out",
               ev(f"window.__m.includes('moved-{tag}-ran')") and not leaks, (ev("window.__m"), leaks))
        else:
            ok("A page that does not agree to the frame's CSP is not shown (Chromium blocks it)",
               not ev(f"window.__m.includes('moved-{tag}-ran')") and not leaks, (ev("window.__m"), leaks))


if __name__ == "__main__":
    main()
