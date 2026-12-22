// Headless Chromium test suite for pJPD (pollenJP Diagram).
// Injected before </body> by go tool test and executed with --dump-dom.
(() => {
  const out = [];
  const ok = (name, cond, detail) => out.push((cond ? 'ok' : 'not ok') + ' - ' + name + (cond ? '' : ' :: ' + (detail ?? '')));
  const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  const uncaught = [];
  window.addEventListener('error', e => uncaught.push(e.message + (e.error && e.error.stack ? ' @ ' + e.error.stack.split('\n')[1] : '')));
  const finish = () => {
    if (window.ARCH_TEST !== 'broken') eq('No uncaught exceptions', uncaught, []);
    const pre = document.createElement('pre');
    pre.id = 'test-result';
    pre.textContent = out.join('\n') + '\n# done\n';
    document.body.appendChild(pre);
  };

  // ---- Interaction helpers ----
  const toClient = (wx, wy) => { const r = cv.getBoundingClientRect(); return { x: (wx - view.x) * view.k + r.left, y: (wy - view.y) * view.k + r.top }; };
  const centerOf = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  function fire(type, p, o = {}) {
    const t = type === 'pointerdown' ? document.elementFromPoint(p.x, p.y) : cv;
    t.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, composed: true, clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      button: type === 'pointermove' ? -1 : (o.button ?? 0), buttons: type === 'pointerup' || o.hover ? 0 : 1,
      shiftKey: !!o.shift, ctrlKey: !!o.ctrl,
    }));
    return t;
  }
  const fresh = () => { lastDown = { t: 0, x: 0, y: 0 }; };
  const press = (p, o) => { fire('pointerdown', p, o); fire('pointerup', p, o); };
  function dragTo(a, b, o) {
    fire('pointerdown', a, o);
    for (let i = 1; i <= 5; i++) fire('pointermove', { x: a.x + (b.x - a.x) * i / 5, y: a.y + (b.y - a.y) * i / 5 }, o);
    fire('pointerup', b, o);
  }
  const key = (k, o = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ctrlKey: !!o.ctrl, shiftKey: !!o.shift }));
  const blur = () => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); };
  const esc = () => { blur(); key('Escape'); fresh(); };
  const nodeAtC = id => { const n = nodeById(id); return toClient(n.x + n.w / 2, n.y + n.h / 2); };
  function emptyPoint() {
    const r = cv.getBoundingClientRect();
    for (let y = r.top + 20; y < r.bottom - 10; y += 15) for (let x = r.left + 20; x < r.right - 10; x += 15) if (document.elementFromPoint(x, y) === cv) return { x, y };
    return null;
  }
  const inside = (n, g) => { const cx = n.x + n.w / 2, cy = n.y + n.h / 2; return cx > g.x && cx < g.x + g.w && cy > g.y && cy < g.y + g.h; };
  const throwsWith = (name, fn, part) => {
    try { fn(); ok(name, false, 'did not throw'); } catch (e) { const msg = [].concat(e).join(' / '); ok(name, msg.includes(part), msg); }
  };
  // ---- Header helpers ----
  const ALL_TOOLS = ['bAdd', 'bGroup', 'bConnect', 'bDup', 'bDel', 'sep', 'bUndo', 'bFit', 'bLR', 'bTB', 'bTree', 'bRoute', 'bAutoRoute', 'sep',
    'bDiff', 'bImg', 'bJson', 'bLoad', 'bReset', 'sep', 'bLayer', 'bLegend', 'bIcons', 'sSample'];
  const hdrEl = () => document.querySelector('header');
  const rectOf = el => el.getBoundingClientRect();
  const tbIds = () => [...document.querySelectorAll('#toolbar > *, #toolbarOverflow > *')].map(el => el.id || el.className);
  const viewW = () => Math.min(document.documentElement.clientWidth, rectOf(document.documentElement).width);
  const shown = el => { const cs = getComputedStyle(el), r = rectOf(el); return cs.visibility === 'visible' && cs.display !== 'none' && r.width > 0 && r.height > 0; };
  const inView = el => { const r = rectOf(el); return r.left >= -0.5 && r.right <= viewW() + 0.5 && r.top >= -0.5; };
  const textOf = el => el.textContent.replace(/\s+/g, ' ').trim();
  const keyOn = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const endsBefore = (els, el) => els.every(x => rectOf(x).right <= rectOf(el).left + 0.5);
  const centerSpread = els => { const c = els.map(x => rectOf(x).top + rectOf(x).height / 2); return c.length ? Math.max(...c) - Math.min(...c) : 0; };
  const checkOrthoAndNoPen = (st) => {
    let nonOrtho = 0, pen = 0;
    st.edges.forEach(e => {
      const a = st.nodes.find(n => n.id === e.from), b = st.nodes.find(n => n.id === e.to);
      const poly = edgePoly(e, a, b, null);
      for (let i = 0; i < poly.length - 1; i++) {
        const p1 = poly[i], p2 = poly[i + 1], dx = Math.abs(p2.x - p1.x), dy = Math.abs(p2.y - p1.y);
        if (dx > 0.5 && dy > 0.5) nonOrtho++;
        const x0 = Math.min(p1.x, p2.x), x1 = Math.max(p1.x, p2.x), y0 = Math.min(p1.y, p2.y), y1 = Math.max(p1.y, p2.y);
        st.nodes.forEach(n => {
          if (dy <= 0.5 && p1.y > n.y + 0.5 && p1.y < n.y + n.h - 0.5 && x1 > n.x + 0.5 && x0 < n.x + n.w - 0.5) pen++;
          if (dx <= 0.5 && p1.x > n.x + 0.5 && p1.x < n.x + n.w - 0.5 && y1 > n.y + 0.5 && y0 < n.y + n.h - 0.5) pen++;
        });
      }
    });
    return { nonOrtho, pen };
  };
  const borderHugs = (st) => {
    const hits = [];
    st.edges.forEach(e => {
      const a = st.nodes.find(n => n.id === e.from), b = st.nodes.find(n => n.id === e.to);
      const poly = edgePoly(e, a, b, null);
      for (let i = 0; i < poly.length - 1; i++) {
        const p1 = poly[i], p2 = poly[i + 1], dx = Math.abs(p2.x - p1.x), dy = Math.abs(p2.y - p1.y);
        const x0 = Math.min(p1.x, p2.x), x1 = Math.max(p1.x, p2.x), y0 = Math.min(p1.y, p2.y), y1 = Math.max(p1.y, p2.y);
        st.nodes.forEach(n => {
          if (dx <= 0.5 && dy > 0.5 && (Math.abs(p1.x - n.x) <= 0.5 || Math.abs(p1.x - (n.x + n.w)) <= 0.5) && y1 > n.y + 0.5 && y0 < n.y + n.h - 0.5) {
            hits.push(`${e.id} hugs ${Math.abs(p1.x - n.x) <= 0.5 ? 'L' : 'R'} of ${n.id} at x=${p1.x} y=${y0}..${y1}`);
          }
          if (dy <= 0.5 && dx > 0.5 && (Math.abs(p1.y - n.y) <= 0.5 || Math.abs(p1.y - (n.y + n.h)) <= 0.5) && x1 > n.x + 0.5 && x0 < n.x + n.w - 0.5) {
            hits.push(`${e.id} hugs ${Math.abs(p1.y - n.y) <= 0.5 ? 'T' : 'B'} of ${n.id} at y=${p1.y} x=${x0}..${x1}`);
          }
        });
      }
    });
    return hits;
  };
  // The run to the arrowhead of edge e as drawn: the last straight piece from a bend into the box. null for a line that
  // has no bend before its end (a straight line, or the slanted line of an edge without bends).
  const headRun = (st, e) => {
    const a = st.nodes.find(n => n.id === e.from), b = st.nodes.find(n => n.id === e.to);
    if (!a || !b) return null;
    const p = edgePoly(e, a, b, null), q = p[p.length - 1], r = p[p.length - 2], o = p[p.length - 3];
    if (!o || Math.abs((r.x - o.x) * (q.y - r.y) - (r.y - o.y) * (q.x - r.x)) < 0.5) return null;
    return { id: e.id, run: Math.hypot(q.x - r.x, q.y - r.y), poly: p };
  };
  const shortHeadRuns = (st, min) => st.edges.map(e => headRun(st, e)).filter(r => r && r.run < min - 0.5)
    .map(r => `${r.id} ${Math.round(r.run)}px ${JSON.stringify(r.poly)}`);
  // Check whether any segment of another edge enters the start/end marker box (arrowBox) of an edge.
  const markerHits = (st) => {
    const nb = new Map(st.nodes.map(n => [n.id, n]));
    const polys = st.edges.map(e => ({ e, poly: edgePoly(e, nb.get(e.from), nb.get(e.to), null) }));
    const boxes = [];
    polys.forEach(({ e, poly }) => {
      if (endMarked(e)) { const b = arrowBox(poly); if (b) boxes.push({ e, end: 'end', box: b }); }
      if (startMarked(e)) { const b = arrowBox([...poly].reverse()); if (b) boxes.push({ e, end: 'start', box: b }); }
    });
    const hits = [];
    boxes.forEach(({ e, end, box }) => {
      const eps = { x0: box.x0 - 0.1, y0: box.y0 - 0.1, x1: box.x1 + 0.1, y1: box.y1 + 0.1 };
      polys.forEach(({ e: o, poly }) => {
        if (o === e) return;
        for (let i = 0; i < poly.length - 1; i++) {
          if (segInBox(poly[i], poly[i + 1], eps)) {
            hits.push(`${o.id}[${i}] hits ${e.id}(${end})`);
            break;
          }
        }
      });
    });
    return hits;
  };
  // ---- Edge label helpers: a label's box is its glyph ink, measured here with its own font, plus the 2px halo of
  //      the paint-order stroke (stroke-width 4) ----
  const inkCtx = document.createElement('canvas').getContext('2d');
  const inkBox = (s, font, x, y) => {
    inkCtx.font = font;
    inkCtx.textAlign = 'center';
    inkCtx.textBaseline = 'alphabetic';
    const m = inkCtx.measureText(s);
    return { x0: x - m.actualBoundingBoxLeft - 2, x1: x + m.actualBoundingBoxRight + 2, y0: y - m.actualBoundingBoxAscent - 2, y1: y + m.actualBoundingBoxDescent + 2 };
  };
  const domLabelBoxes = () => [...document.querySelectorAll('#cv g.edge')].flatMap(g => {
    const t = g.querySelector('text');
    if (!t) return [];
    const cs = getComputedStyle(t);
    return [{ id: g.dataset.e, text: t.textContent, box: inkBox(t.textContent, `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, +t.getAttribute('x'), +t.getAttribute('y')) }];
  });
  const svgLabelBoxes = svg => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml'), fam = doc.querySelector('svg').getAttribute('font-family');
    return [...doc.querySelectorAll('g.edge')].flatMap(g => {
      const t = g.querySelector('text');
      if (!t) return [];
      return [{ id: g.getAttribute('data-e'), text: t.textContent, box: inkBox(t.textContent, `${t.getAttribute('font-size')}px ${fam}`, +t.getAttribute('x'), +t.getAttribute('y')) }];
    });
  };
  const boxesHit = (a, b) => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;
  const nodeRect = n => ({ x0: n.x, y0: n.y, x1: n.x + n.w, y1: n.y + n.h });
  const labelsOnNodes = (labels, nodes) => labels.flatMap(l => nodes.filter(n => boxesHit(l.box, nodeRect(n))).map(n => `${l.id} "${l.text}" × ${n.id}`));
  const labelsOnLabels = labels => labels.flatMap((l, i) => labels.slice(i + 1).filter(m => boxesHit(l.box, m.box)).map(m => `${l.id} × ${m.id}`));
  const crossesBox = (a, b, B) => Array.from({ length: 401 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / 400, y: a.y + (b.y - a.y) * i / 400 }))
    .some(p => p.x > B.x0 && p.x < B.x1 && p.y > B.y0 && p.y < B.y1);
  const routesOf = st => st.edges.map(e => JSON.stringify(e.pts || null));
  const withoutLabels = st => { const c = clone(st); c.edges.forEach(e => { e.label = ''; e.note = ''; }); return c; };

  // ---- Test suites ----
  function interact() {
    setLang('ja');
    eq('見本: 箱の数', document.querySelectorAll('[data-n]').length, INITIAL.nodes.length);
    eq('見本: グループの数', document.querySelectorAll('.grp').length, 3);
    eq('見本: 線の数', document.querySelectorAll('.edge').length, 11);
    eq('保存のキーは図の id から作る', KEY, 'pjpd:example-webapp');
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    ok('保存の形は {v:2, base, state}', saved && saved.v === 2 && saved.base === BASE && saved.state.nodes.length === INITIAL.nodes.length, JSON.stringify(saved)?.slice(0, 120));
    eq('元の図のままなら変更点は無い', diffText(), '元の図から変更はありません。');
    const g = id => S.groups.find(x => x.id === id);
    ok('グループは JSON の順に左→右', g('g-web').x < g('g-async').x && g('g-async').x < g('g-data').x, S.groups.map(x => x.x).join(','));
    ok('箱は group のグループの中', inside(nodeById('api'), g('g-web')) && inside(nodeById('worker'), g('g-async')) && inside(nodeById('search'), g('g-data')));
    ok('グループの中は JSON の順に上→下', nodeById('web').y < nodeById('api').y);
    ok('グループの外の箱はグループより左', nodeById('lb').x + nodeById('lb').w < g('g-web').x);
    eq('手順の無い図では手順のバーを出さず、正規化の形も「JSON を出す」も今までどおり', [document.getElementById('stepBar').hidden, 'steps' in INITIAL, 'steps' in exportData()], [true, false, false]);
    key('ArrowRight');
    eq('手順の無い図では → を押しても何も変わらない', [document.querySelectorAll('#cv .sv-cur, #cv .sv-past, #cv .sv-dim').length, document.getElementById('detailPanel').hidden], [0, true]);

    // Node drag (5px snap) & Ctrl+Z
    fresh();
    const api0 = { ...nodeById('api') }, c = nodeAtC('api');
    dragTo(c, { x: c.x + 57, y: c.y + 23 });
    const api1 = nodeById('api');
    ok('箱をドラッグで動かせる', api1.x !== api0.x && api1.y !== api0.y, `${api0.x},${api0.y} → ${api1.x},${api1.y}`);
    ok('動かした位置は 5px に揃う', api1.x % 5 === 0 && api1.y % 5 === 0, `${api1.x},${api1.y}`);
    key('z', { ctrl: true });
    eq('Ctrl+Z で戻る', [nodeById('api').x, nodeById('api').y], [api0.x, api0.y]);

    // Double click on node focuses label input without adding a node
    esc();
    const n0 = S.nodes.length, cw = nodeAtC('web');
    press(cw); press(cw);
    eq('箱の上の 2 回押しで箱が増えない', S.nodes.length, n0);
    eq('箱の上の 2 回押しで名前の欄に入る', document.activeElement && document.activeElement.dataset.f, 'label');

    // Double click empty canvas adds node; Delete removes it
    esc();
    const pe = emptyPoint();
    ok('空いた所が見つかる', !!pe);
    press(pe); press(pe);
    eq('空いた所の 2 回押しで箱が 1 つ増える', S.nodes.length, n0 + 1);
    eq('足した箱の印は「新しく足す」', S.nodes[S.nodes.length - 1].status, 'new');
    blur(); key('Delete');
    eq('Delete で選んだ箱を消す', S.nodes.length, n0);

    // Selecting node highlights connected edges
    esc();
    press(nodeAtC('api'));
    eq('選んだ箱は sel', document.querySelector('[data-n="api"]').classList.contains('sel'), true);
    eq('つながる線を全部強調する', document.querySelectorAll('.edge.rel').length, S.edges.filter(e => e.from === 'api' || e.to === 'api').length);

    // Edge selection, bend add/remove, endpoint reconnect
    esc();
    const pick = S.edges.map(e => { const poly = edgePoly(e, nodeById(e.from), nodeById(e.to), null); const a = poly[0], b = poly[1]; return { e, p: toClient((a.x + b.x) / 2, (a.y + b.y) / 2) }; })
      .find(({ e, p }) => document.elementFromPoint(p.x, p.y)?.closest('[data-e]')?.dataset.e === e.id);
    ok('押せる線が見つかる', !!pick);
    const E = pick.e;
    press(pick.p);
    eq('線を押すと選べる', sel, { t: 'e', id: E.id });
    eq('選んだ線の両端に丸が出る', document.querySelectorAll('circle.eh').length, 2);
    fresh(); press(pick.p); press(pick.p);
    eq('線の上の 2 回押しで関節ができる', (S.edges.find(e => e.id === E.id).pts || []).length, 1);
    const bh = document.querySelector('rect.bh');
    ok('関節の四角が出る', !!bh);
    const pb = centerOf(bh);
    fresh(); press(pb); press(pb);
    eq('関節の 2 回押しで外れる', S.edges.find(e => e.id === E.id).pts, undefined);

    fresh(); press(pick.p);
    const other = S.nodes.find(n => n.id !== E.from && n.id !== E.to).id, toWas = E.to;
    dragTo(centerOf(document.querySelector('circle.eh[data-end="to"]')), nodeAtC(other));
    eq('線の先を別の箱へ付け替えられる', S.edges.find(e => e.id === E.id).to, other);
    key('z', { ctrl: true });
    eq('付け替えも Ctrl+Z で戻る', S.edges.find(e => e.id === E.id).to, toWas);

    // Connect mode (E)
    esc();
    const e0 = S.edges.length;
    key('e');
    eq('E で線のモードになる', connectMode, true);
    press(nodeAtC('web')); fresh(); press(nodeAtC('search'));
    eq('元 → 先 を押すと線が増える', S.edges.length, e0 + 1);
    const ne = S.edges[S.edges.length - 1];
    eq('足した線の向き', [ne.from, ne.to, ne.status], ['web', 'search', 'new']);
    eq('線を引いたらモードを抜ける', connectMode, false);
    key('z', { ctrl: true });

    // Group creation at cursor (G) and Delete
    esc();
    const g0 = S.groups.length, pm = emptyPoint();
    fire('pointermove', pm, { hover: true });
    key('g');
    eq('G でグループが増える', S.groups.length, g0 + 1);
    const ng = S.groups[S.groups.length - 1], mw = toClient(ng.x + ng.w / 2, ng.y + ng.h / 2);
    ok('G のグループはマウスの所', Math.abs(mw.x - pm.x) < 3 && Math.abs(mw.y - pm.y) < 3, `${mw.x},${mw.y} vs ${pm.x},${pm.y}`);
    key('Delete');
    eq('選んだグループを Delete で消す', S.groups.length, g0);

    // Shift+click multi-select and wrap with G
    esc();
    press(nodeAtC('queue')); fresh(); press(nodeAtC('search'), { shift: true });
    eq('Shift+クリックで足して複数選択', [sel && sel.t, multi.size], ['m', 2]);
    key('g');
    const wg = S.groups[S.groups.length - 1];
    ok('選んだ箱を G で囲む', S.groups.length === g0 + 1 && inside(nodeById('queue'), wg) && inside(nodeById('search'), wg), JSON.stringify(wg));
    blur(); key('z', { ctrl: true });
    eq('囲みも Ctrl+Z で戻る', S.groups.length, g0);

    // Marquee selection & bulk drag
    esc();
    const r = cv.getBoundingClientRect();
    dragTo({ x: r.left + 3, y: r.top + 3 }, { x: r.right - 3, y: r.bottom - 3 });
    eq('空いた所からのドラッグで範囲選択', [sel && sel.t, multi.size], ['m', S.nodes.length]);
    fresh();
    const before = S.nodes.map(n => [n.x, n.y]), cq = nodeAtC('queue');
    dragTo(cq, { x: cq.x + 40, y: cq.y + 20 });
    const d = S.nodes.map((n, i) => [n.x - before[i][0], n.y - before[i][1]]);
    ok('選んだ箱はまとめて動く', d.every(v => v[0] === d[0][0] && v[1] === d[0][1]) && d[0][0] !== 0, JSON.stringify(d));
    key('z', { ctrl: true });

    // Group header drag moves contained nodes
    esc();
    const gd = { ...g('g-data') }, db0 = nodeById('db').x;
    const hd = centerOf(document.querySelector('rect.ghead[data-g="g-data"]'));
    dragTo(hd, { x: hd.x + 40 * view.k, y: hd.y });
    const gdx = g('g-data').x - gd.x;
    ok('グループの帯のドラッグで中の箱も同じだけ動く', gdx !== 0 && nodeById('db').x - db0 === gdx, `group ${gdx}, db ${nodeById('db').x - db0}`);
    key('z', { ctrl: true });

    // Group duplicate (Ctrl+D)
    esc();
    press(centerOf(document.querySelector('rect.ghead[data-g="g-data"]')));
    eq('帯を押すとグループを選ぶ', sel, { t: 'g', id: 'g-data' });
    const gn = S.groups.length, nn = S.nodes.length, inData = S.nodes.filter(n => inside(n, g('g-data'))).length;
    key('d', { ctrl: true });
    eq('Ctrl+D でグループを中の箱ごと複製', [S.groups.length, S.nodes.length], [gn + 1, nn + inData]);
    const dup = S.groups[S.groups.length - 1];
    ok('複製したグループは図の右', dup.x >= Math.max(...S.groups.slice(0, -1).map(o => o.x + o.w)), JSON.stringify(dup));
    key('z', { ctrl: true });
    eq('複製も Ctrl+Z で戻る', [S.groups.length, S.nodes.length], [gn, nn]);

    // Layout L->R
    esc();
    document.getElementById('bLR').click();
    ok('左→右に並べ直す', g('g-web').x < g('g-async').x && g('g-async').x < g('g-data').x);

    // Diff Markdown
    nodeById('api').status = 'change'; nodeById('api').note = 'API を 2 つに分ける';
    const t = diffText();
    ok('変更点の文に元の図の出どころが出る', t.includes('元の図: 架空の Web アプリ (example/webapp @ 0123abc — docs/architecture.md, compose.yaml)'), t.split('\n').slice(0, 3).join(' | '));
    ok('変更点の文に印とメモが出る', t.includes('[変える] **api** — メモ: API を 2 つに分ける'), t);

    // Export JSON round-trip
    const ex = exportData();
    eq('「JSON を出す」は layout keep と id を付ける', [ex.layout, ex.id, ex.title], ['keep', 'example-webapp', '架空の Web アプリ']);
    const st = normalize(JSON.parse(JSON.stringify(ex)), KINDS);
    eq('出した JSON を読み直しても位置が同じ', st.nodes.map(n => [n.id, n.x, n.y]), S.nodes.map(n => [n.id, n.x, n.y]));
    eq('frame の無い図の「JSON を出す」に frame は無い', ex.frame, undefined);

    // Export Image SVG
    esc();
    nodeById('db').status = 'new';
    const be = S.edges.find(e => e.from === 'api' && e.to === 'db');
    be.pts = [{ x: 777, y: 333 }];
    press(nodeAtC('api'));
    const pts = S.edges.flatMap(e => e.pts || []), fr = contentBox(S);
    const xs = [...S.nodes, ...S.groups].flatMap(o => [o.x, o.x + o.w]).concat(pts.map(p => p.x)), ys = [...S.nodes, ...S.groups].flatMap(o => [o.y, o.y + o.h]).concat(pts.map(p => p.y));
    eq('frame が無ければ中身 (箱・グループ・関節) の外接矩形に余白 30', fr, { x: Math.floor(Math.min(...xs) - 30), y: Math.floor(Math.min(...ys) - 30), w: Math.ceil(Math.max(...xs) + 30) - Math.floor(Math.min(...xs) - 30), h: Math.ceil(Math.max(...ys) + 30) - Math.floor(Math.min(...ys) - 30) });
    const svgText = imageSvg(S, fr), doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    eq('画像の SVG は XML として読める', doc.querySelector('parsererror'), null);
    ok('画像の SVG は枠を viewBox と大きさにする', svgText.includes(`viewBox="${fr.x} ${fr.y} ${fr.w} ${fr.h}"`) && svgText.includes(`width="${fr.w}" height="${fr.h}"`), svgText.slice(0, 200));
    ok('画像の SVG は CSS 変数を使わない (ライトの色に固定)', !svgText.includes('var(') && svgText.includes('fill="#e0eaff"'), svgText.match(/var\([^)]*\)/)?.[0]);
    eq('画像の一番下は白の背景', [doc.querySelector('svg > rect')?.getAttribute('fill'), doc.querySelector('svg > rect')?.getAttribute('width')], ['#ffffff', String(fr.w)]);
    eq('画像に箱・グループ・線が全部入る', [doc.querySelectorAll('g.node').length, doc.querySelectorAll('g.grp').length, doc.querySelectorAll('g.edge').length], [S.nodes.length, S.groups.length, S.edges.length]);
    eq('画像に選択の枠・つかみ・関節の四角・強調は入れない', doc.querySelectorAll('.sel,.rel,.eh,.bh,.rz,.marq,.src,circle[r="7"]').length, 0);
    ok('画像に印のバッジが入る', [...doc.querySelectorAll('g.node[data-n="db"] text')].some(t => t.textContent === '新'));
    ok('画像の線は関節を通る', doc.querySelector(`g.edge[data-e="${be.id}"] path`).getAttribute('d').includes('777,333'));
    ok('画像に線のラベルが入る', [...doc.querySelectorAll('g.edge text')].some(t => t.textContent === 'enqueue'));
    document.getElementById('bImg').click();
    eq('「画像を出す」で窓が開く', document.getElementById('imgModal').style.display, 'flex');
    ok('窓に画像の見本が出る', document.getElementById('imgPreview').src.startsWith('data:image/svg+xml'));
    ok('窓に枠の出どころ (中身の外接矩形) が出る', document.getElementById('imgInfo').textContent.includes('中身の外接矩形'), document.getElementById('imgInfo').textContent);
    blur(); key('Escape');
    eq('Esc で窓が閉じる', document.getElementById('imgModal').style.display, 'none');
    eq('PNG の大きさは枠 × 倍率', pngSize({ x: 0, y: 0, w: 100.4, h: 50 }, 2), { w: 201, h: 100 });

    // PCB-style auto-routing
    esc();
    document.getElementById('bLR').click();
    eq('左→右に並べ直すと従来どおり直線リセット (pts なし)', S.edges.every(e => !e.pts || !e.pts.length), true);
    eq('自動配線トグルは既定 OFF', [autoRoute, document.getElementById('bAutoRoute').classList.contains('on')], [false, false]);

    const beforeRoute = JSON.stringify(S.edges.map(e => e.pts || null));
    document.getElementById('bRoute').click();
    ok('「配線を整える」で関節 (pts) が生成される', S.edges.some(e => e.pts && e.pts.length > 0));
    eq('自動配線後の全エッジが直交し、ノード内部を貫通しない', checkOrthoAndNoPen(S), { nonOrtho: 0, pen: 0 });
    const workerOutYs = S.edges.filter(e => e.from === 'worker').map(e => edgePoly(e, nodeById(e.from), nodeById(e.to), null)[0].y);
    eq('同一辺の複数ピンがすべて別の座標に分離される', new Set(workerOutYs).size, workerOutYs.length);
    const routedSvg = imageSvg(S, contentBox(S)), routedDoc = new DOMParser().parseFromString(routedSvg, 'image/svg+xml');
    eq('自動配線後の imageSvg() が有効な XML で全線を含む', [routedDoc.querySelector('parsererror'), routedDoc.querySelectorAll('g.edge').length], [null, S.edges.length]);
    blur(); key('z', { ctrl: true });
    eq('「配線を整える」は Ctrl+Z で 1 回で戻る', JSON.stringify(S.edges.map(e => e.pts || null)), beforeRoute);

    // Multi / bidirectional edges
    const multiSt = {
      groups: [],
      nodes: [
        { id: 'a', label: 'A', sub: '', kind: 'service', x: 60, y: 120, w: 170, h: 60, status: 'keep', note: '' },
        { id: 'b', label: 'B', sub: '', kind: 'service', x: 360, y: 120, w: 170, h: 60, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'm1', from: 'a', to: 'b', label: 'req1', dashed: false, status: 'keep', note: '' },
        { id: 'm2', from: 'a', to: 'b', label: 'req2', dashed: false, status: 'keep', note: '' },
        { id: 'm3', from: 'b', to: 'a', label: 'res', dashed: true, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(multiSt);
    const mPolys = multiSt.edges.map(e => edgePoly(e, multiSt.nodes.find(n => n.id === e.from), multiSt.nodes.find(n => n.id === e.to), null));
    const mYs = mPolys.map(p => p[0].y);
    eq('双方向・多重エッジがすべて直交かつ別レーンに分離される', [checkOrthoAndNoPen(multiSt), new Set(mYs).size], [{ nonOrtho: 0, pen: 0 }, 3]);

    // Overlapping nodes fallback
    const overlapSt = {
      groups: [],
      nodes: [
        { id: 'o1', label: 'O1', sub: '', kind: 'service', x: 100, y: 100, w: 170, h: 60, status: 'keep', note: '' },
        { id: 'o2', label: 'O2', sub: '', kind: 'service', x: 120, y: 110, w: 170, h: 60, status: 'keep', note: '' }
      ],
      edges: [{ id: 'oe1', from: 'o1', to: 'o2', label: '', dashed: false, status: 'keep', note: '' }]
    };
    autoRouteEdges(overlapSt);
    ok('重なったノード配置でも例外なく配線が完走する', overlapSt.edges[0].from === 'o1' && overlapSt.edges[0].to === 'o2');

    // Tightly stacked vertical column (< 2 * BASE_PAD = 24px gap) must not collapse L/R padding to 0 and hug node sides
    const tightVSt = {
      groups: [],
      nodes: [
        { id: 's1', label: 'S1', sub: '', kind: 'service', x: 100, y: 60, w: 160, h: 56, status: 'keep', note: '' },
        { id: 's2', label: 'S2', sub: '', kind: 'service', x: 100, y: 130, w: 160, h: 56, status: 'keep', note: '' },
        { id: 's3', label: 'S3', sub: '', kind: 'service', x: 100, y: 200, w: 160, h: 56, status: 'keep', note: '' },
        { id: 's4', label: 'S4', sub: '', kind: 'service', x: 100, y: 270, w: 160, h: 56, status: 'keep', note: '' },
        { id: 't1', label: 'T1', sub: '', kind: 'service', x: 300, y: 60, w: 150, h: 56, status: 'keep', note: '' },
        { id: 't2', label: 'T2', sub: '', kind: 'service', x: 300, y: 200, w: 150, h: 56, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'tv1', from: 's1', to: 't1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv2', from: 's2', to: 't1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv3', from: 's3', to: 't1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv4', from: 's4', to: 't1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv5', from: 's1', to: 't2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv6', from: 's2', to: 't2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'tv7', from: 's4', to: 't2', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(tightVSt);
    eq('縦間隔 24px 未満の縦積みノード列で左右辺に接触・沿走しない', [checkOrthoAndNoPen(tightVSt), borderHugs(tightVSt)], [{ nonOrtho: 0, pen: 0 }, []]);

    // Symmetric: tightly spaced horizontal row (< 24px gap) must not collapse T/B padding to 0 and hug top/bottom sides
    const tightHSt = {
      groups: [],
      direction: 'tb',
      nodes: [
        { id: 'h1', label: 'H1', sub: '', kind: 'service', x: 60, y: 100, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'h2', label: 'H2', sub: '', kind: 'service', x: 234, y: 100, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'h3', label: 'H3', sub: '', kind: 'service', x: 408, y: 100, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'h4', label: 'H4', sub: '', kind: 'service', x: 582, y: 100, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'bot1', label: 'Bot1', sub: '', kind: 'service', x: 60, y: 196, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'bot2', label: 'Bot2', sub: '', kind: 'service', x: 408, y: 196, w: 160, h: 56, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'th1', from: 'h1', to: 'bot1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th2', from: 'h2', to: 'bot1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th3', from: 'h3', to: 'bot1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th4', from: 'h4', to: 'bot1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th5', from: 'h1', to: 'bot2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th6', from: 'h2', to: 'bot2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'th7', from: 'h4', to: 'bot2', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(tightHSt);
    eq('横間隔 24px 未満の横並びノード列で上下辺に接触・沿走しない', [checkOrthoAndNoPen(tightHSt), borderHugs(tightHSt)], [{ nonOrtho: 0, pen: 0 }, []]);

    // Zero-gap corner-aligned pair (gR === 0 with narrow vertical gap) must not collapse padding to 0 and hug sides
    const cornerTouchSt = {
      groups: [],
      nodes: [
        { id: 'c1', label: 'C1', sub: '', kind: 'service', x: 60, y: 60, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'c2', label: 'C2', sub: '', kind: 'service', x: 220, y: 130, w: 160, h: 56, status: 'keep', note: '' },
        { id: 'ct1', label: 'CT1', sub: '', kind: 'service', x: 480, y: 60, w: 150, h: 56, status: 'keep', note: '' },
        { id: 'ct2', label: 'CT2', sub: '', kind: 'service', x: 480, y: 170, w: 150, h: 56, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'ct_e1', from: 'c1', to: 'ct1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'ct_e2', from: 'c1', to: 'ct2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'ct_e3', from: 'c2', to: 'ct1', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(cornerTouchSt);
    eq('角で X 端が揃い縦近接するペアでもノード辺に接触・沿走しない', [checkOrthoAndNoPen(cornerTouchSt), borderHugs(cornerTouchSt)], [{ nonOrtho: 0, pen: 0 }, []]);

    // Passing edge must not cut through end markers on a vertical column of nodes
    const passEndSt = {
      groups: [],
      nodes: [
        { id: 'l2', label: 'L2', sub: '', kind: 'service', x: 40, y: 160, w: 160, h: 60, status: 'keep', note: '' },
        { id: 'r1', label: 'R1', sub: '', kind: 'service', x: 300, y: 60, w: 160, h: 60, status: 'keep', note: '' },
        { id: 'r2', label: 'R2', sub: '', kind: 'service', x: 300, y: 160, w: 160, h: 60, status: 'keep', note: '' },
        { id: 'r3', label: 'R3', sub: '', kind: 'service', x: 300, y: 260, w: 160, h: 60, status: 'keep', note: '' },
        { id: 'wr1', label: 'WR1', sub: '', kind: 'service', x: 540, y: 120, w: 140, h: 50, status: 'keep', note: '' },
        { id: 'wr2', label: 'WR2', sub: '', kind: 'service', x: 540, y: 210, w: 140, h: 50, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'pe2', from: 'l2', to: 'r2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'pe_w1', from: 'r2', to: 'wr1', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'pe_w2', from: 'r2', to: 'wr2', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'bypass', from: 'r1', to: 'r3', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(passEndSt);
    const bypassE = passEndSt.edges.find(e => e.id === 'bypass');
    const bypassPoly = edgePoly(bypassE, passEndSt.nodes.find(n => n.id === 'r1'), passEndSt.nodes.find(n => n.id === 'r3'), null);
    ok('終点マーカー回避テスト: bypass が実際に r2 の左辺 (マーカー側) を通過する', bypassPoly.every(p => p.x <= 300), JSON.stringify(bypassPoly));
    eq('終点マーカーを持つノード列の脇を通る別エッジが arrowBox に侵入しない',
      [checkOrthoAndNoPen(passEndSt), borderHugs(passEndSt), shortHeadRuns(passEndSt, ARROW_MIN), markerHits(passEndSt)],
      [{ nonOrtho: 0, pen: 0 }, [], [], []]);

    // Parallel bus spreading (separateBus) must not push lines into another edge's marker box
    const busMarkSt = {
      groups: [],
      nodes: [
        { id: 'srcM', label: 'SrcM', sub: '', kind: 'service', x: 20, y: 160, w: 150, h: 60, status: 'keep', note: '' },
        { id: 'mid', label: 'Mid', sub: '', kind: 'service', x: 300, y: 160, w: 160, h: 60, status: 'keep', note: '' },
        { id: 'p1', label: 'P1', sub: '', kind: 'service', x: 20, y: 20, w: 150, h: 50, status: 'keep', note: '' },
        { id: 'p2', label: 'P2', sub: '', kind: 'service', x: 20, y: 85, w: 150, h: 50, status: 'keep', note: '' },
        { id: 'q1', label: 'Q1', sub: '', kind: 'service', x: 20, y: 260, w: 150, h: 50, status: 'keep', note: '' },
        { id: 'q2', label: 'Q2', sub: '', kind: 'service', x: 20, y: 325, w: 150, h: 50, status: 'keep', note: '' },
        { id: 'q3', label: 'Q3', sub: '', kind: 'service', x: 300, y: 260, w: 160, h: 50, status: 'keep', note: '' },
        { id: 'q4', label: 'Q4', sub: '', kind: 'service', x: 300, y: 325, w: 160, h: 50, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'bm_m', from: 'srcM', to: 'mid', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'bm_1', from: 'p1', to: 'q3', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'bm_2', from: 'p2', to: 'q4', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'bm_3', from: 'p1', to: 'q4', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'bm_4', from: 'p2', to: 'q3', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(busMarkSt);
    eq('separateBus の平行エッジ束が別エッジのマーカー領域に侵入しない',
      [checkOrthoAndNoPen(busMarkSt), shortHeadRuns(busMarkSt, ARROW_MIN), markerHits(busMarkSt)],
      [{ nonOrtho: 0, pen: 0 }, [], []]);

    // Overcrowded side auto-spreading: 9 edges into left side of an 82px-tall node spread to T/B,
    // keeping >= 16px pin spacing on every side without altering any node dimensions.
    const sideOfPin = (n, p) => Math.abs(p.x - n.x) < 1 ? 'L' : Math.abs(p.x - (n.x + n.w)) < 1 ? 'R' : Math.abs(p.y - n.y) < 1 ? 'T' : 'B';
    const minPinGapBySide = (st, nid) => {
      const n = st.nodes.find(x => x.id === nid), bySide = { L: [], R: [], T: [], B: [] };
      st.edges.forEach(e => {
        if (e.from !== nid && e.to !== nid) return;
        const a = st.nodes.find(x => x.id === e.from), b = st.nodes.find(x => x.id === e.to);
        const poly = edgePoly(e, a, b, null);
        const p = e.to === nid ? poly[poly.length - 1] : poly[0];
        const s = sideOfPin(n, p);
        bySide[s].push(s === 'L' || s === 'R' ? p.y : p.x);
      });
      const counts = {}, gaps = {};
      Object.entries(bySide).forEach(([s, arr]) => {
        arr.sort((a, b) => a - b);
        counts[s] = arr.length;
        let minG = Infinity;
        for (let i = 1; i < arr.length; i++) minG = Math.min(minG, arr[i] - arr[i - 1]);
        gaps[s] = minG;
      });
      return { counts, gaps };
    };
    const crowdNodes = [{ id: 'hub', label: 'Hub', sub: '', kind: 'service', x: 380, y: 240, w: 236, h: 82, status: 'keep', note: '' }];
    const crowdEdges = [];
    for (let i = 0; i < 9; i++) {
      crowdNodes.push({ id: `in${i}`, label: `In ${i}`, sub: '', kind: 'service', x: 40, y: 20 + i * 68, w: 160, h: 48, status: 'keep', note: '' });
      crowdEdges.push({ id: `ce${i}`, from: `in${i}`, to: 'hub', label: '', dashed: false, status: 'keep', note: '' });
    }
    const crowdSt = { groups: [], nodes: crowdNodes, edges: crowdEdges };
    const dimsBefore = crowdSt.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]);
    autoRouteEdges(crowdSt);
    const crowdInfo = minPinGapBySide(crowdSt, 'hub');
    eq('過密辺自動分散: ノードの座標・寸法は不変', crowdSt.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), dimsBefore);
    ok('過密辺自動分散: 左辺 9 本が上辺・下辺へ分散し左辺は容量 4 本以下になる',
      crowdInfo.counts.L <= 4 && crowdInfo.counts.T > 0 && crowdInfo.counts.B > 0 && crowdInfo.counts.L + crowdInfo.counts.T + crowdInfo.counts.B === 9,
      JSON.stringify(crowdInfo));
    ok('過密辺自動分散: 全辺でピン間隔が 16px 以上確保される',
      Object.values(crowdInfo.gaps).every(g => g >= 16), JSON.stringify(crowdInfo.gaps));
    eq('過密辺自動分散: 直交・非貫通・沿走なし・短矢印なし・マーカー重なりなし',
      [checkOrthoAndNoPen(crowdSt), borderHugs(crowdSt), shortHeadRuns(crowdSt, ARROW_MIN), markerHits(crowdSt)],
      [{ nonOrtho: 0, pen: 0 }, [], [], []]);

    // Overcrowded side avoids T when group title band is within ARROW_MIN above the node
    const grpCrowdSt = {
      groups: [{ id: 'g1', label: 'Cluster', x: 340, y: 200, w: 300, h: 200, note: '' }],
      nodes: [
        { id: 'hub', label: 'Hub', sub: '', kind: 'service', x: 370, y: 240, w: 236, h: 82, status: 'keep', note: '' },
        ...Array.from({ length: 6 }, (_, i) => ({ id: `g_in${i}`, label: `G${i}`, sub: '', kind: 'service', x: 40, y: 80 + i * 68, w: 160, h: 48, status: 'keep', note: '' }))
      ],
      edges: Array.from({ length: 6 }, (_, i) => ({ id: `ge${i}`, from: `g_in${i}`, to: 'hub', label: '', dashed: false, status: 'keep', note: '' }))
    };
    autoRouteEdges(grpCrowdSt);
    const grpInfo = minPinGapBySide(grpCrowdSt, 'hub');
    ok('過密辺自動分散: 所属グループタイトル帯が直上にあるときは上辺を避け下辺へ逃がす',
      grpInfo.counts.T === 0 && grpInfo.counts.B === 2 && grpInfo.counts.L === 4 && Object.values(grpInfo.gaps).every(g => g >= 16),
      JSON.stringify(grpInfo));

    // Overcrowded side avoids T when another node sits within ARROW_MIN above T
    const obsCrowdSt = {
      groups: [],
      nodes: [
        { id: 'blk', label: 'Blocker', sub: '', kind: 'service', x: 370, y: 165, w: 236, h: 60, status: 'keep', note: '' },
        { id: 'hub', label: 'Hub', sub: '', kind: 'service', x: 370, y: 240, w: 236, h: 82, status: 'keep', note: '' },
        ...Array.from({ length: 6 }, (_, i) => ({ id: `o_in${i}`, label: `O${i}`, sub: '', kind: 'service', x: 40, y: 80 + i * 68, w: 160, h: 48, status: 'keep', note: '' }))
      ],
      edges: Array.from({ length: 6 }, (_, i) => ({ id: `oe${i}`, from: `o_in${i}`, to: 'hub', label: '', dashed: false, status: 'keep', note: '' }))
    };
    autoRouteEdges(obsCrowdSt);
    const obsInfo = minPinGapBySide(obsCrowdSt, 'hub');
    ok('過密辺自動分散: 上辺直前に別ノードが迫っているときは上辺を避け下辺へ逃がす',
      obsInfo.counts.T === 0 && obsInfo.counts.B === 2 && obsInfo.counts.L === 4 && Object.values(obsInfo.gaps).every(g => g >= 16),
      JSON.stringify(obsInfo));

    // Extreme crowding spills to opposite side R when T and B are full
    const extremeSt = {
      groups: [],
      nodes: [
        { id: 'hub', label: 'Hub', sub: '', kind: 'service', x: 380, y: 360, w: 100, h: 60, status: 'keep', note: '' },
        ...Array.from({ length: 13 }, (_, i) => ({ id: `x_in${i}`, label: `X${i}`, sub: '', kind: 'service', x: 40, y: 20 + i * 62, w: 150, h: 44, status: 'keep', note: '' }))
      ],
      edges: Array.from({ length: 13 }, (_, i) => ({ id: `xe${i}`, from: `x_in${i}`, to: 'hub', label: '', dashed: false, status: 'keep', note: '' }))
    };
    autoRouteEdges(extremeSt);
    const extInfo = minPinGapBySide(extremeSt, 'hub');
    ok('極端なエッジ集中時は隣接辺 T/B が満杯になった超過分を反対辺 R へフォールバック分散する',
      extInfo.counts.L <= 3 && extInfo.counts.T <= 4 && extInfo.counts.B <= 4 && extInfo.counts.R > 0 && Object.values(extInfo.gaps).every(g => g >= 16),
      JSON.stringify(extInfo));
    eq('極端なエッジ集中時も直交・非貫通でマーカー重なりなし',
      [checkOrthoAndNoPen(extremeSt), markerHits(extremeSt)], [{ nonOrtho: 0, pen: 0 }, []]);

    // Non-crowded side (count <= cap) keeps all pins on original side L
    const normalSt = {
      groups: [],
      nodes: [
        { id: 'hub', label: 'Hub', sub: '', kind: 'service', x: 380, y: 180, w: 236, h: 82, status: 'keep', note: '' },
        ...Array.from({ length: 4 }, (_, i) => ({ id: `n_in${i}`, label: `N${i}`, sub: '', kind: 'service', x: 40, y: 80 + i * 75, w: 160, h: 48, status: 'keep', note: '' }))
      ],
      edges: Array.from({ length: 4 }, (_, i) => ({ id: `ne${i}`, from: `n_in${i}`, to: 'hub', label: '', dashed: false, status: 'keep', note: '' }))
    };
    autoRouteEdges(normalSt);
    eq('通常密度 (容量以下) の辺は分散せず元の辺 L に維持される', minPinGapBySide(normalSt, 'hub').counts, { L: 4, R: 0, T: 0, B: 0 });

    // Auto-route toggle ON
    esc();
    document.getElementById('bAutoRoute').click();
    eq('自動配線トグル ON になる', [autoRoute, document.getElementById('bAutoRoute').classList.contains('on')], [true, true]);
    const apiBefore = { x: nodeById('api').x, y: nodeById('api').y }, edgesBeforeDrag = JSON.stringify(S.edges.map(e => e.pts || null));
    const apiC = nodeAtC('api');
    dragTo(apiC, { x: apiC.x, y: apiC.y + 50 });
    ok('自動配線 ON で箱を動かすと自動で直交配線される', S.edges.some(e => e.pts && e.pts.length > 0) && checkOrthoAndNoPen(S).nonOrtho === 0);
    const targetE = S.edges.find(e => e.from === 'api' && e.to === 'queue');
    const ptsBeforeManual = (targetE.pts || []).length;
    sel = { t: 'e', id: targetE.id }; renderAll();
    const tPoly = edgePoly(targetE, nodeById(targetE.from), nodeById(targetE.to), null);
    const segMid = toClient((tPoly[0].x + tPoly[1].x) / 2, (tPoly[0].y + tPoly[1].y) / 2);
    fresh(); press(segMid); press(segMid);
    eq('自動配線 ON でも手動の関節追加が上書きされない', (targetE.pts || []).length, ptsBeforeManual + 1);
    blur(); key('z', { ctrl: true });
    blur(); key('z', { ctrl: true });
    eq('自動配線 ON の箱移動も Ctrl+Z 1 回で位置と配線が戻る', [nodeById('api').x, nodeById('api').y, JSON.stringify(S.edges.map(e => e.pts || null))], [apiBefore.x, apiBefore.y, edgesBeforeDrag]);
    document.getElementById('bAutoRoute').click();
    eq('自動配線トグル OFF に戻せる', autoRoute, false);
    document.getElementById('bLR').click();
    eq('自動配線後の「左→右に並べ直す」も直線リセットのまま', S.edges.every(e => !e.pts || !e.pts.length), true);
  }

  function tricky() {
    setLang('ja');
    ok('題に <\/script> と & を含んでも組める', document.title.startsWith('題に <\/script> と & を含む図'), document.title);
    const a1 = document.querySelector('[data-n="a1"] text');
    eq('箱の名前に <\/script> と <b> がそのまま出る', a1 && a1.textContent, '<\/script><b>x</b>');
    eq('名前の <b> は要素にならない', document.querySelectorAll('svg b').length, 0);
    eq('保存のキーは図の id から作る', KEY, 'pjpd:tricky-test');
    const legendText = document.querySelector('.legend').textContent;
    ok('種類を差し替えると凡例も変わる', legendText.includes('サービス (差し替え)') && legendText.includes('保管 (差し替え)') && !legendText.includes('利用者'), legendText);
    eq('round の種類は角が丸い', document.querySelector('[data-n="b1"] rect.body').getAttribute('rx'), '18');
    eq('差し替えた種類の色が CSS 変数になる', getComputedStyle(document.documentElement).getPropertyValue('--k-svc').trim(), '#ddeeff');
    const g = id => S.groups.find(x => x.id === id);
    ok('座標の無い箱は group のグループの中に並ぶ', inside(nodeById('a1'), g('ga')) && inside(nodeById('a2'), g('ga')) && inside(nodeById('b1'), g('gb')));
    ok('JSON の順に上→下', nodeById('a1').y < nodeById('a2').y);
    ok('グループの外の箱は左', nodeById('free').x < g('ga').x);
    eq('補足は改行で 2 行', document.querySelectorAll('[data-n="b1"] text.sub').length, 2);
    eq('線のラベルの <!-- もそのまま', S.edges[0].label, '<!-- 注釈 -->');
    ok('出どころが文字列でも見出しに出る', diffText() === '元の図から変更はありません。' && sourceText() === '手で書いた図 (テスト用)', sourceText());
    throwsWith('知らない種類は誤り', () => normalize({ nodes: [{ id: 'x', kind: 'nope' }] }, KINDS), '種類「nope」は kinds にありません');
    throwsWith('重なった id は誤り', () => normalize({ nodes: [{ id: 'x', kind: 'svc' }, { id: 'x', kind: 'svc' }] }, KINDS), '「x」が重なっています');
    throwsWith('無い箱を指す線は誤り', () => normalize({ nodes: [{ id: 'x', kind: 'svc' }], edges: [['x', 'y']] }, KINDS), '「y」は nodes にありません');
    throwsWith('無いグループは誤り', () => normalize({ nodes: [{ id: 'x', kind: 'svc', group: 'zz' }] }, KINDS), 'group「zz」は groups にありません');
    throwsWith('keep なのに座標が無いのは誤り', () => normalize({ layout: 'keep', nodes: [{ id: 'x', kind: 'svc' }] }, KINDS), '「x」に x・y がありません');
    eq('全部に座標があれば layout を省いても keep', normalize({ nodes: [{ id: 'x', kind: 'svc', x: 333, y: 444 }] }, KINDS).nodes[0].x, 333);
    eq('図の JSON の frame を読む', META.frame, { x: -20, y: 0, w: 900, h: 500 });
    eq('「JSON を出す」も frame を持つ', exportData().frame, { x: -20, y: 0, w: 900, h: 500 });
    ok('frame があれば画像はその枠で切る', imageSvg(S, META.frame).includes('viewBox="-20 0 900 500"'));
    document.getElementById('bImg').click();
    ok('窓に枠の出どころ (frame) が出る', document.getElementById('imgInfo').textContent.includes('図の JSON の frame (x -20, y 0, 900 × 500)'), document.getElementById('imgInfo').textContent);
    closeImage();
    throwsWith('frame の幅が 0 以下は誤り', () => normalize({ frame: { x: 0, y: 0, w: 0, h: 10 }, nodes: [{ id: 'x', kind: 'svc' }] }, KINDS), 'frame は');
    throwsWith('frame の欠けは誤り', () => normalize({ frame: { x: 0, y: 0, w: 10 }, nodes: [{ id: 'x', kind: 'svc' }] }, KINDS), 'frame は');
    const wf = withFrame({ id: 'a', title: 't', frame: { x: 1 }, nodes: [{ id: 'n' }], edges: [['n', 'n']] }, { x: 0, y: 0, w: 10, h: 20 });
    eq('frame は id・title の後ろに置き直す', Object.keys(wf), ['id', 'title', 'frame', 'nodes', 'edges']);
    eq('書き戻す JSON は配列を 1 要素 1 行', prettyJson(wf), '{\n  "id": "a",\n  "title": "t",\n  "frame": {"x":0,"y":0,"w":10,"h":20},\n  "nodes": [\n    {"id":"n"}\n  ],\n  "edges": [\n    ["n","n"]\n  ]\n}\n');

    // "editor" (this editor's name, repository and license) goes first in every diagram JSON the editor writes. Reading does
    // not look at it: tricky.json (written without one) and the same diagram with any "editor" read the same.
    eq('editor はこの版のエディタの名前・repo・license', EDITOR, { name: 'pJPD', url: 'https://github.com/pollenjp/pjpd', license: 'MIT' });
    eq('editor の無い図 (前からの JSON) も開け、「JSON を出す」の先頭はこの版の editor', ['editor' in DATA, Object.keys(exportData())[0], exportData().editor], [false, 'editor', EDITOR]);
    const withEd = v => Object.assign({ editor: v }, clone(DATA)), baseOf = d => { try { return fingerprint(JSON.stringify(normalize(d, KINDS))); } catch (e) { return [].concat(e).join(' / '); } };
    const anyEditor = [EDITOR, { name: 'another-editor', url: 'https://example.com/another-editor', license: 'Apache-2.0', version: '9.9' }, 'pJPD', 42, null, [], {}];
    eq('editor の中身が何でも誤りにせず、読んだ図 (変更点の差分の基準) も editor の無いときと同じ', anyEditor.map(v => baseOf(withEd(v)) === BASE), anyEditor.map(() => true));
    eq('…editor が先頭になくても同じ', baseOf(Object.assign(clone(DATA), { editor: 'old' })), BASE);
    const wfE = withFrame({ id: 'a', editor: { name: 'old' }, title: 't', nodes: [{ id: 'n' }] }, { x: 0, y: 0, w: 10, h: 20 });
    eq('frame は editor・id・title の後ろに置く', Object.keys(wfE), ['id', 'editor', 'title', 'frame', 'nodes']);
    const we = withEditor(wfE);
    eq('書き戻す JSON は editor を先頭に移し、中身をこの版の値にする (ほかの並びはそのまま)', [Object.keys(we), we.editor], [['editor', 'id', 'title', 'frame', 'nodes'], EDITOR]);
    eq('…先頭にこの版の値が既にあれば、同じ JSON になる (書き戻すものが無い)', JSON.stringify(withEditor(we)), JSON.stringify(we));
    eq('書き戻す JSON の editor は 1 行', prettyJson(we).split('\n').slice(0, 3),
      ['{', '  "editor": {"name":"pJPD","url":"https://github.com/pollenjp/pjpd","license":"MIT"},', '  "id": "a",']);
    // Opening the diagram again with another editor's "editor": the diff baseline stays, so the saved edits are not called
    // stale and Export Diff shows nothing; Export JSON writes this editor's "editor", not the one read.
    const base0 = BASE;
    loadDocument(withEd({ name: 'another-editor', license: 'Apache-2.0' }), { mode: 'new', restoreSaved: true });
    eq('ほかの editor を足した同じ図を開き直しても、差分の基準は同じで、保存した編集を古いと言わず、変更点も無い',
      [BASE === base0, document.getElementById('notice').hidden, diffText()], [true, true, T('diffNone')]);
    eq('…「JSON を出す」の editor は読んだ値でなく、この版の値', exportData().editor, EDITOR);
  }

  function stale() {
    const noticeEl = document.getElementById('notice');
    eq('組み直した後は知らせの帯が出る', noticeEl.hidden, false);
    eq('保存してある編集はそのまま', S.nodes.map(n => n.id), ['only']);
    eq('選ぶまでは保存の base を書き換えない', JSON.parse(localStorage.getItem(KEY)).base, 'deadbeef');
    document.getElementById('nRestart').click();
    eq('「新しい元の図から始め直す」で元の図になる', S.nodes.length, INITIAL.nodes.length);
    eq('帯が閉じる', noticeEl.hidden, true);
    eq('保存の base が今の元の図になる', JSON.parse(localStorage.getItem(KEY)).base, BASE);
    key('z', { ctrl: true });
    eq('始め直しも Ctrl+Z で戻る', S.nodes.map(n => n.id), ['only']);
  }

  function broken() {
    const box = document.getElementById('load-error');
    ok('誤った JSON は誤りの欄を出す', !!box);
    const t = box ? box.textContent : '';
    ok('誤りの欄に重なった id', t.includes('a') && (t.includes('重なっています') || t.includes('Duplicate')), t);
    ok('誤りの欄に知らない種類', t.includes('nope'), t);
    ok('誤りの欄に無い箱を指す線', t.includes('zz'), t);
    ok('誤りの欄に誤った frame', t.includes('frame'), t);
    eq('エディタは隠れる', document.getElementById('app').hidden, true);
  }

  function layers() {
    setLang('ja');
    throwsWith('layers が配列でないと誤り', () => normalize({ layers: 'bad', nodes: [{ id: 'a' }] }, KINDS), 'layers (レイヤー) は配列');
    throwsWith('レイヤーの id 欠落は誤り', () => normalize({ layers: [{ label: 'X' }], nodes: [{ id: 'a' }] }, KINDS), 'id がありません');
    throwsWith('レイヤーの id 重複は誤り', () => normalize({ layers: [{ id: 'x', label: 'A' }, { id: 'x', label: 'B' }], nodes: [{ id: 'a' }] }, KINDS), '「x」が重なっています');
    throwsWith('レイヤーの不正 color は誤り', () => normalize({ layers: [{ id: 'x', label: 'A', color: 'url(x)' }], nodes: [{ id: 'a' }] }, KINDS), '色として読めません');
    throwsWith('箱の未知レイヤー id は誤り', () => normalize({ layers: [{ id: 'x', label: 'A' }], nodes: [{ id: 'a', layers: ['nope'] }] }, KINDS), '「nope」は layers にありません');
    throwsWith('線の未知レイヤー id は誤り', () => normalize({ layers: [{ id: 'x', label: 'A' }], nodes: [{ id: 'a' }, { id: 'b' }], edges: [{ from: 'a', to: 'b', layers: ['nope'] }] }, KINDS), '「nope」は layers にありません');
    throwsWith('箱の layers が配列でないと誤り', () => normalize({ layers: [{ id: 'x', label: 'A' }], nodes: [{ id: 'a', layers: 'x' }] }, KINDS), 'layers は配列');
    const deduped = normalize({ layers: [{ id: 'x', label: 'A' }], nodes: [{ id: 'a', layers: ['x', 'x'] }, { id: 'b', layers: [] }] }, KINDS);
    eq('重複レイヤーを除去し空配列は省略する', [deduped.nodes[0].layers, deduped.nodes[1].layers], [['x'], undefined]);

    eq('レイヤー付き図ではレイヤーバーが自動表示される', document.getElementById('layerBar').hidden, false);
    eq('レイヤーチップが 3 つ並ぶ', document.querySelectorAll('#layerBar [data-lv-id]').length, 3);
    eq('初期は全表示', layerView.all, true);
    eq('全表示では dim も context も 0 件', [document.querySelectorAll('.lv-dim').length, document.querySelectorAll('.lv-context').length], [0, 0]);
    ok('色付きレイヤーの線にレイヤー色が付く', document.querySelector('[data-e="e-flow-2"] path.ln').getAttribute('style')?.includes('#2563eb'));

    document.querySelector('#layerBar [data-lv-id="flow"]').click();
    eq('flow クリックで flow のみ選択・共通 OFF', [layerView.all, [...layerView.active], layerView.showBase], [false, ['flow'], false]);
    const clsOf = id => document.querySelector(`[data-n="${id}"]`)?.classList;
    ok('flow 所属ノードは通常表示', !clsOf('queue').contains('lv-dim') && !clsOf('queue').contains('lv-context') && !clsOf('worker').contains('lv-dim') && !clsOf('store').contains('lv-dim'));
    ok('flow の線の端点ノード (web/api/db) は自動強調 (lv-context)', clsOf('web').contains('lv-context') && clsOf('api').contains('lv-context') && clsOf('db').contains('lv-context'));
    ok('端点自動強調ノードにハロー枠と「端点」タグが出る', !!document.querySelector('[data-n="web"] rect.ctx-halo') && document.querySelector('[data-n="web"] text.ctx-tag-t')?.textContent === '端点');
    ok('対象外ノード (user/lb/idp/extapi) は薄く表示 (lv-dim)', ['user', 'lb', 'idp', 'extapi'].every(id => clsOf(id).contains('lv-dim')));
    ok('対象外エッジは lv-dim、flow エッジは通常表示', document.querySelector('[data-e="e-auth-1"]').classList.contains('lv-dim') && !document.querySelector('[data-e="e-flow-1"]').classList.contains('lv-dim'));

    document.querySelector('#layerBar [data-lv-id="auth"]').click();
    eq('auth 追加クリックで 2 レイヤー重ね表示', [...layerView.active].sort(), ['auth', 'flow']);
    ok('auth 追加で idp が通常表示、lb が端点自動強調に昇格', !clsOf('idp').contains('lv-dim') && !clsOf('idp').contains('lv-context') && clsOf('lb').contains('lv-context'));

    document.querySelector('#layerBar [data-lv="base"]').click();
    eq('共通チップクリックで共通 ON', layerView.showBase, true);
    ok('共通 ON で user/lb/web/db が通常表示になる', ['user', 'lb', 'web', 'db'].every(id => !clsOf(id).contains('lv-dim') && !clsOf(id).contains('lv-context')));

    document.querySelector('#layerBar [data-lv-id="api"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    eq('ダブルクリックで api を単独表示 (ソロ)', [layerView.all, [...layerView.active], layerView.showBase], [false, ['api'], false]);
    ok('api ソロで web と idp が端点自動強調', clsOf('web').contains('lv-context') && clsOf('idp').contains('lv-context'));
    document.querySelector('#layerBar [data-lv-id="flow"]').dispatchEvent(new MouseEvent('click', { bubbles: true, altKey: true }));
    eq('Alt+クリックで flow を単独表示 (ソロ)', [layerView.all, [...layerView.active], layerView.showBase], [false, ['flow'], false]);

    esc();
    const idp0 = { ...nodeById('idp') };
    dragTo(nodeAtC('idp'), { x: nodeAtC('idp').x + 40, y: nodeAtC('idp').y + 20 });
    eq('dim ノードはドラッグしても動かない・選択されない', [nodeById('idp').x, nodeById('idp').y, sel], [idp0.x, idp0.y, null]);
    const r = cv.getBoundingClientRect();
    dragTo({ x: r.left + 3, y: r.top + 3 }, { x: r.right - 3, y: r.bottom - 3 });
    eq('範囲選択に dim ノードは含まれない (normal 3 + context 3 = 6)', multi.size, 6);
    ok('範囲選択に idp は入らない', !multi.has('idp'));
    esc();

    document.querySelector('#layerBar [data-hm="hide"]').click();
    eq('hide モードで非表示ノード・エッジが DOM から消える', [document.querySelector('[data-n="idp"]'), document.querySelector('[data-e="e-auth-1"]'), document.querySelectorAll('[data-n]').length], [null, null, 6]);
    document.querySelector('#layerBar [data-hm="dim"]').click();
    eq('dim モードに戻すと全ノードが DOM に戻る', document.querySelectorAll('[data-n]').length, 10);

    const nBefore = S.nodes.length;
    addNode(200, 200);
    eq('flow 単独表示中の新規ノードに flow が自動付与される', S.nodes[S.nodes.length - 1].layers, ['flow']);
    blur(); key('z', { ctrl: true });
    eq('自動付与ノードも Ctrl+Z で戻る', S.nodes.length, nBefore);

    esc();
    const eBefore = S.edges.length;
    key('e');
    press(nodeAtC('queue')); fresh(); press(nodeAtC('store'));
    eq('flow 単独表示中の新規エッジに flow が自動付与される', S.edges[S.edges.length - 1].layers, ['flow']);
    blur(); key('z', { ctrl: true });
    eq('自動付与エッジも Ctrl+Z で戻る', S.edges.length, eBefore);

    document.querySelector('#layerBar [data-lv="all"]').click();
    eq('「すべて」ボタンで全表示に戻る', layerView.all, true);
    addNode(200, 200);
    eq('全表示中の新規ノードはレイヤー未指定 (共通)', S.nodes[S.nodes.length - 1].layers, undefined);
    blur(); key('z', { ctrl: true });

    esc();
    press(nodeAtC('user'));
    const chk = panel.querySelector('input[data-layer="auth"]');
    ok('右パネルにレイヤーチェックボックスが出る', !!chk);
    chk.checked = true; chk.dispatchEvent(new Event('change', { bubbles: true }));
    eq('チェックでノードにレイヤーを付与できる', nodeById('user').layers, ['auth']);
    ok('diffText() にノードのレイヤー変更が出る', diffText().includes('レイヤー 共通→権限・認証'), diffText());
    blur(); key('z', { ctrl: true });
    eq('レイヤー付与も Ctrl+Z で戻る', nodeById('user').layers, undefined);

    esc();
    press(nodeAtC('user')); fresh(); press(nodeAtC('lb'), { shift: true });
    const bchk = panel.querySelector('input[data-bulk-layer="api"]');
    ok('複数選択時にレイヤーまとめチェックが出る', !!bchk);
    bchk.checked = true; bchk.dispatchEvent(new Event('change', { bubbles: true }));
    eq('複数選択でまとめてレイヤーを付与できる', [nodeById('user').layers, nodeById('lb').layers], [['api'], ['api']]);
    blur(); key('z', { ctrl: true });
    eq('まとめレイヤー付与も Ctrl+Z で戻る', [nodeById('user').layers, nodeById('lb').layers], [undefined, undefined]);

    const ex = exportData();
    eq('exportData() に layers が含まれる', ex.layers.map(l => l.id), ['auth', 'flow', 'api']);
    const re = normalize(JSON.parse(JSON.stringify(ex)), KINDS);
    eq('exportData() を再 normalize() してもレイヤーが復元される', [re.layers.length, re.nodes.find(n => n.id === 'api').layers], [3, ['auth', 'api']]);

    esc();
    document.getElementById('bLayerMgr').click();
    eq('レイヤー管理モーダルが開く', document.getElementById('layerModal').style.display, 'flex');
    document.getElementById('lmNewLabel').value = '監視';
    document.getElementById('lmNewId').value = 'obs';
    document.getElementById('lmNewColor').value = '#16a34a';
    document.getElementById('lmAddBtn').click();
    eq('レイヤーを追加できる', S.layers.map(l => l.id), ['auth', 'flow', 'api', 'obs']);
    ok('diffText() にレイヤー追加が出る', diffText().includes('足した: **監視** (obs)'), diffText());
    renameLayer('obs', '可観測性');
    recolorLayer('obs', '#ca8a04');
    eq('レイヤーの名前・色を変更できる', [S.layers[3].label, S.layers[3].color], ['可観測性', '#ca8a04']);
    deleteLayer('auth');
    eq('レイヤー削除で定義と全要素の所属から外れる', [S.layers.map(l => l.id), nodeById('api').layers, nodeById('idp').layers, S.edges.find(e => e.id === 'e-auth-1').layers], [['flow', 'api', 'obs'], ['api'], undefined, undefined]);
    closeLayerModal();
    blur(); key('z', { ctrl: true });
    eq('レイヤー削除も Ctrl+Z で定義・所属とも戻る', [S.layers.some(l => l.id === 'auth'), nodeById('api').layers, nodeById('idp').layers], [true, ['auth', 'api'], ['auth']]);
    key('z', { ctrl: true }); key('z', { ctrl: true }); key('z', { ctrl: true });
    eq('初期レイヤー 3 件に戻る', S.layers.map(l => l.id), ['auth', 'flow', 'api']);

    const fr = contentBox(S);
    const svgAll = imageSvg(S, fr), docAll = new DOMParser().parseFromString(svgAll, 'image/svg+xml');
    eq('全表示 imageSvg() は XML として有効で全 10 ノード', [docAll.querySelector('parsererror'), docAll.querySelectorAll('g.node').length], [null, 10]);
    ok('全表示 imageSvg() にレイヤー色が入る', svgAll.includes('stroke="#2563eb"'));

    const svgDim = imageSvg(S, fr, { layers: ['flow'], base: false, hidden: 'dim' });
    const docDim = new DOMParser().parseFromString(svgDim, 'image/svg+xml');
    eq('dim フィルター imageSvg() の内訳 (全 10 / context 3 / dim 4)', [docDim.querySelectorAll('g.node').length, docDim.querySelectorAll('g.node.lv-context').length, docDim.querySelectorAll('g.node.lv-dim').length], [10, 3, 4]);
    ok('dim フィルター imageSvg() の端点ノードに「端点」タグが入る', svgDim.includes('>端点</text>'));

    const svgHide = imageSvg(S, fr, { layers: ['flow'], base: false, hidden: 'hide' });
    const docHide = new DOMParser().parseFromString(svgHide, 'image/svg+xml');
    eq('hide フィルター imageSvg() では非表示ノード・エッジが除外される', [docHide.querySelectorAll('g.node').length, docHide.querySelectorAll('g.edge').length, docHide.querySelector('g.node[data-n="idp"]')], [6, 5, null]);

    soloLayer('flow');
    document.getElementById('bImg').click();
    ok('「画像を出す」の情報欄に現在のレイヤー状態が出る', document.getElementById('imgInfo').textContent.includes('表示レイヤー: データの流れ'), document.getElementById('imgInfo').textContent);
    ok('「画像を出す」の SVG に現在のフィルター状態が反映される', imgCur.svg.includes('lv-context') && imgCur.svg.includes('lv-dim'));
    closeImage();

    esc();
    setAllLayers();
    const layersBefore = S.edges.map(e => [e.id, e.layers ? [...e.layers] : null]);
    document.getElementById('bRoute').click();
    eq('配線を整えても各エッジの layers 属性は維持される', S.edges.map(e => [e.id, e.layers ? [...e.layers] : null]), layersBefore);
    ok('配線を整えると直交経路 (pts) が生成される', S.edges.some(e => e.pts && e.pts.length >= 1));
    soloLayer('flow');
    press(nodeAtC('api'));
    ok('自動配線後の flow 単独表示で dim エッジに rel が付かず、flow エッジに rel が付く',
      !document.querySelector('[data-e="e-api-1"]').classList.contains('rel') &&
      document.querySelector('[data-e="e-api-1"]').classList.contains('lv-dim') &&
      document.querySelector('[data-e="e-flow-2"]').classList.contains('rel'));
    esc();
    ok('自動配線後も非選択の色付きレイヤー線にレイヤー色が残る', document.querySelector('[data-e="e-flow-2"] path.ln').getAttribute('style')?.includes('#2563eb'));
    const svgRoutedDim = imageSvg(S, contentBox(S), { layers: ['flow'], base: false, hidden: 'dim' });
    const docRoutedDim = new DOMParser().parseFromString(svgRoutedDim, 'image/svg+xml');
    eq('自動配線後の dim imageSvg() が正常で context 3 / dim 4 を保つ',
      [docRoutedDim.querySelector('parsererror'), docRoutedDim.querySelectorAll('g.node.lv-context').length, docRoutedDim.querySelectorAll('g.node.lv-dim').length],
      [null, 3, 4]);
    const svgRoutedHide = imageSvg(S, contentBox(S), { layers: ['flow'], base: false, hidden: 'hide' });
    const docRoutedHide = new DOMParser().parseFromString(svgRoutedHide, 'image/svg+xml');
    eq('自動配線後の hide imageSvg() が非表示要素を除いて正常描画する',
      [docRoutedHide.querySelector('parsererror'), docRoutedHide.querySelectorAll('g.node').length, docRoutedHide.querySelectorAll('g.edge').length],
      [null, 6, 5]);
    blur(); key('z', { ctrl: true });
    eq('自動配線も Ctrl+Z で元に戻せる', S.edges.every(e => !e.pts), true);
  }

  // Edge labels keep off the boxes. test.sh hands every examples/*.json and scripts/fixtures/label-column.json (a column
  // of boxes joined by straight vertical lines with Japanese labels) to the standalone page as window.LABEL_CASES.
  function labels() {
    setLang('ja');
    const cases = window.LABEL_CASES || [];
    eq('検査する図: examples の日英 24 枚と縦に並んだ図', cases.map(c => c.name).sort(),
      ['aws-iam', 'aws-iam.ja', 'ecommerce-layers', 'ecommerce-layers.ja', 'gcp-vaultwarden', 'gcp-vaultwarden.ja',
       'k8s-platform', 'k8s-platform.ja', 'label-column', 'matrix-gcp', 'matrix-gcp.ja', 'network-site', 'network-site.ja',
       'webapp', 'webapp-after', 'webapp-after.ja', 'webapp-before', 'webapp-before.ja', 'webapp-layer-pos', 'webapp-layer-pos.ja',
       'webapp-layers', 'webapp-layers.ja', 'webapp-steps', 'webapp-steps.ja', 'webapp.ja']);
    cases.forEach(({ name, data }) => {
      loadDocument(clone(data), { mode: 'new', restoreSaved: false });
      autoRouteEdges(S);
      render();
      const dom = domLabelBoxes(), svg = svgLabelBoxes(imageSvg(S, contentBox(S)));
      ok(`${name}: ラベルが全部描かれる`, dom.length > 0 && dom.length === S.edges.filter(e => e.label).length && svg.length === dom.length, `${dom.length} / ${svg.length}`);
      eq(`${name}: 自動配線の後、画面のラベルは箱に重ならない`, labelsOnNodes(dom, S.nodes), []);
      eq(`${name}: 自動配線の後、画像のラベルも箱に重ならない`, labelsOnNodes(svg, S.nodes), []);
      eq(`${name}: ラベルどうしも重ならない`, labelsOnLabels(dom), []);
      eq(`${name}: 自動配線は直交で箱を貫通しないまま`, checkOrthoAndNoPen(S), { nonOrtho: 0, pen: 0 });
      eq(`${name}: 矢印の付く端は、最後の曲がりから箱まで ARROW_MIN (${ARROW_MIN}px) 以上の直線`, shortHeadRuns(S, ARROW_MIN), []);
      eq(`${name}: 自動配線後、他エッジがマーカー領域に重ならない`, markerHits(S), []);
    });

    // The run to an arrowhead (its last bend to the box) is longer than the arrowhead (ARROW_RUN: the longest arrowhead
    // and 8px of line beyond it), also after the bus spreading; where a box in front leaves less room, it takes the room.
    const hb = (id, x, y, w = 170, h = 60) => ({ id, label: id.toUpperCase(), sub: '', kind: 'service', x, y, w, h, status: 'keep', note: '' });
    const he = (id, from, to) => ({ id, from, to, label: '', dashed: false, status: 'keep', note: '' });
    const headCase = (nodes, edges) => { const st = { groups: [], nodes, edges }; autoRouteEdges(st); return st; };
    const runsOf = st => st.edges.map(e => { const r = headRun(st, e); return r && r.run; });
    const bendsOfSt = st => st.edges.map(e => edgePoly(e, st.nodes.find(n => n.id === e.from), st.nodes.find(n => n.id === e.to), null).length - 2);
    ok('矢印の付く端の直線: 線の太さで一番大きい三角 (LBL_HEAD) より長い', ARROW_RUN > LBL_HEAD && ARROW_MIN > LBL_HEAD, `${ARROW_RUN} / ${ARROW_MIN} / ${LBL_HEAD}`);
    const diag = headCase([hb('a', 0, 0), hb('b', 320, 160)], [he('d1', 'a', 'b')]);
    eq('斜めの位置の箱へ: 箱の手前 ARROW_RUN で曲がる (前は 12px)', [runsOf(diag), bendsOfSt(diag), checkOrthoAndNoPen(diag)], [[ARROW_RUN], [2], { nonOrtho: 0, pen: 0 }]);
    const bus = headCase([hb('s1', 0, 0), hb('s2', 0, 80), hb('t1', 300, 200), hb('t2', 300, 240)], [he('b1', 's1', 't1'), he('b2', 's2', 't2')]);
    ok('並んだ縦の線を広げても (separateBus)、矢印の手前の直線は ARROW_RUN を割らない', runsOf(bus).every(r => r >= ARROW_RUN) && checkOrthoAndNoPen(bus).pen === 0, JSON.stringify(runsOf(bus)));
    const tight = headCase([hb('p', 0, 0, 170, 40), hb('q', 204, 60, 170, 120)], [he('t1', 'p', 'q')]);
    ok('隣の箱の角が近い: 段差を作らず、ARROW_RUN より手前 (ARROW_MIN 以上) で曲がる', runsOf(tight)[0] >= ARROW_MIN && runsOf(tight)[0] < ARROW_RUN && bendsOfSt(tight)[0] === 2, JSON.stringify([runsOf(tight), bendsOfSt(tight)]));
    const wall = headCase([hb('s', 0, -200), hb('r', 0, 40, 170, 160), hb('q', 196, 60, 170, 120)], [he('w1', 's', 'q')]);
    eq('前に箱があって長さを取れない: 空いている分だけ伸ばし (前は 11px)、段差も回り道も作らない', [runsOf(wall), bendsOfSt(wall), checkOrthoAndNoPen(wall)], [[14], [2], { nonOrtho: 0, pen: 0 }]);
    const loop = headCase([hb('x', 100, 100)], [he('l1', 'x', 'x')]);
    eq('自分への線 (ループ) も、矢印の手前に ARROW_RUN の直線', runsOf(loop), [ARROW_RUN]);

    // The column: labels of straight vertical lines sit beside the line (clear of the line and its arrowhead wings),
    // at the vertical middle of the gap between the two boxes.
    const col = cases.find(c => c.name === 'label-column');
    loadDocument(clone(col.data), { mode: 'new', restoreSaved: false });
    autoRouteEdges(S);
    render();
    const colBoxes = new Map(domLabelBoxes().map(l => [l.id, l.box]));
    ['client-tool', 'relay-app-a', 'relay-app-b', 'app-db'].forEach(id => {
      const e = S.edges.find(x => x.id === id), a = nodeById(e.from), b = nodeById(e.to), poly = edgePoly(e, a, b, null), bx = colBoxes.get(id);
      const lineX = poly[0].x, mid = (a.y + a.h + b.y) / 2;
      ok(`縦に並んだ図: ${id} はまっすぐな縦の線`, poly.every(p => p.x === lineX) && poly[0].y === a.y + a.h && poly[poly.length - 1].y === b.y, JSON.stringify(poly));
      ok(`縦に並んだ図: ${id} のラベルは線の右か左にあり、線と矢じりを隠さない`, !!bx && (bx.x0 >= lineX + 6 || bx.x1 <= lineX - 6), JSON.stringify({ lineX, bx }));
      ok(`縦に並んだ図: ${id} のラベルは箱のすき間の上下の中ほど`, !!bx && Math.abs((bx.y0 + bx.y1) / 2 - mid) <= 1.5 && bx.y0 >= a.y + a.h && bx.y1 <= b.y, JSON.stringify({ mid, bx }));
    });
    const fr = contentBox(S), outside = svgLabelBoxes(imageSvg(S, fr)).filter(l => l.box.x0 < fr.x || l.box.x1 > fr.x + fr.w || l.box.y0 < fr.y || l.box.y1 > fr.y + fr.h);
    eq('縦に並んだ図: 枠の無い図の画像は、線の横に出したラベルも枠に入れる', outside.map(l => l.id), []);
    const colSt = normalize(clone(col.data), KINDS), colBare = withoutLabels(colSt);
    autoRouteEdges(colSt);
    autoRouteEdges(colBare);
    eq('ラベルの入る線は、ラベルの無い図と同じ経路のまま', routesOf(colSt), routesOf(colBare));

    // A long label on a short hop between two boxes side by side cannot sit beside the straight line, so the line is
    // routed again along a run long enough for the label.
    const hopSt = {
      groups: [],
      nodes: [
        { id: 'a', label: 'A', sub: '', kind: 'service', x: 40, y: 200, w: 170, h: 60, status: 'keep', note: '' },
        { id: 'b', label: 'B', sub: '', kind: 'service', x: 270, y: 200, w: 170, h: 60, status: 'keep', note: '' }
      ],
      edges: [{ id: 'hop', from: 'a', to: 'b', label: 'とても長い名前のラベルがここに入ります', dashed: false, status: 'keep', note: '' }]
    };
    const hopBare = withoutLabels(hopSt);
    autoRouteEdges(hopSt);
    autoRouteEdges(hopBare);
    loadDocument(clone(hopSt), { mode: 'new', restoreSaved: false });
    ok('短いすき間に長いラベル: 経路を探し直す', routesOf(S)[0] !== routesOf(hopBare)[0], routesOf(S)[0]);
    eq('短いすき間に長いラベル: 探し直した経路も直交で箱を貫通しない', checkOrthoAndNoPen(S), { nonOrtho: 0, pen: 0 });
    eq('短いすき間に長いラベル: ラベルは箱に重ならない', labelsOnNodes(domLabelBoxes(), S.nodes), []);

    // A label wider than the room between two tall boxes on either side fits nowhere: the line keeps the route it gets
    // without the label. (180 characters against 480px of room, so that it does not fit with any font.)
    const fenced = clone(hopBare);
    fenced.nodes.push({ id: 'wl', label: '', sub: '', kind: 'service', x: -60, y: -400, w: 60, h: 1200, status: 'keep', note: '' },
      { id: 'wr', label: '', sub: '', kind: 'service', x: 480, y: -400, w: 60, h: 1200, status: 'keep', note: '' });
    const fencedBare = clone(fenced);
    fenced.edges[0].label = 'どこにも入らないほど長いラベル'.repeat(12);
    autoRouteEdges(fenced);
    autoRouteEdges(fencedBare);
    eq('どこにも入らないラベル: 元の経路に戻す', routesOf(fenced), routesOf(fencedBare));

    // Lines that do not go through auto-routing keep their route; only the label moves.
    const handSt = {
      groups: [],
      nodes: [
        { id: 'u', label: 'U', sub: '', kind: 'service', x: 100, y: 100, w: 170, h: 60, status: 'keep', note: '' },
        { id: 'd', label: 'D', sub: '', kind: 'service', x: 100, y: 185, w: 170, h: 60, status: 'keep', note: '' }
      ],
      edges: [{ id: 'hand', from: 'u', to: 'd', label: '手で引いた縦の線のラベル', dashed: false, status: 'keep', note: '' }]
    };
    loadDocument(clone(handSt), { mode: 'new', restoreSaved: false });
    eq('自動配線しない線: 経路 (pts) は変えない', S.edges[0].pts, undefined);
    eq('自動配線しない縦の線でも、ラベルは箱に重ならない', labelsOnNodes(domLabelBoxes(), S.nodes), []);

    // A diagram with its own frame: labels of vertical lines at the right edge take the side inside the drawing, so the
    // image does not cut them.
    const box = (id, x, y, extra) => ({ id, label: id, sub: '', kind: 'service', x, y, w: 170, h: 60, status: 'keep', note: '', ...extra });
    const framed = {
      groups: [],
      nodes: [box('l1', 40, 40), box('r1', 300, 40), box('r2', 300, 125), box('r3', 300, 210)],
      edges: [{ id: 'f1', from: 'r1', to: 'r2', label: 'ずっと右の端までのびるラベル', dashed: false, status: 'keep', note: '' },
        { id: 'f2', from: 'r2', to: 'r3', label: 'もう一本のながいラベル', dashed: false, status: 'keep', note: '' }]
    };
    const ffr = { x: 10, y: 10, w: 490, h: 290 };
    const cut = svgLabelBoxes(imageSvg(framed, ffr)).filter(l => l.box.x0 < ffr.x || l.box.x1 > ffr.x + ffr.w || l.box.y0 < ffr.y || l.box.y1 > ffr.y + ffr.h);
    eq('frame のある図: 縦の線のラベルは図の内側の横に置き、枠で切れない', cut.map(l => l.id), []);

    // A narrow channel between two tall boxes: neither side of the vertical line has room, but the line itself does.
    const channel = {
      groups: [],
      nodes: [box('t', 115, -100), box('b', 115, 340), box('L', -10, -40, { h: 380 }), box('R', 240, -40, { h: 380 })],
      edges: [{ id: 'ch', from: 't', to: 'b', label: 'HTTPS', dashed: false, status: 'keep', note: '' }]
    };
    loadDocument(clone(channel), { mode: 'new', restoreSaved: false });
    eq('細い溝を通る縦の線: 両側に余地が無ければ、線の上に置いて箱を避ける', labelsOnNodes(domLabelBoxes(), S.nodes), []);

    // A nearly vertical line (not quite straight down) also gets its label beside the line, not across it.
    const steep = {
      groups: [],
      nodes: [box('p', 100, 100), box('q', 100, 200, { w: 200 })],
      edges: [{ id: 'st', from: 'p', to: 'q', label: 'ほぼ縦の線のラベル', dashed: false, status: 'keep', note: '' }]
    };
    loadDocument(clone(steep), { mode: 'new', restoreSaved: false });
    const sPoly = edgePoly(S.edges[0], nodeById('p'), nodeById('q'), null), sBox = domLabelBoxes()[0].box;
    ok('ほぼ縦の線: 線は少し傾いている', sPoly.length === 2 && sPoly[0].x !== sPoly[1].x, JSON.stringify(sPoly));
    eq('ほぼ縦の線: ラベルは線の横に置き、線を覆わない', crossesBox(sPoly[0], sPoly[1], sBox), false);

    // Label widths come from the text as measured (canvas measureText), and fall back to the old estimate (11.5px per
    // wide character, 6.5px otherwise) where it cannot be measured.
    const wideNarrow = ['WWWWWWWWWW', 'iiiiiiiiii'].map(s => edgeLabelPositions([{ poly: [{ x: 0, y: 0 }, { x: 600, y: 0 }], lbl: s }], [], [])[0]);
    ok('ラベルの幅は測った字の幅 (W は i より広い)', wideNarrow.every(p => p && p.box) && (wideNarrow[0].box.x1 - wideNarrow[0].box.x0) > 2 * (wideNarrow[1].box.x1 - wideNarrow[1].box.x0), JSON.stringify(wideNarrow));
    const savedCtx = txtCtx;
    txtCtx = false;
    txtCache.clear();
    const est = edgeLabelPositions([{ poly: [{ x: 0, y: 0 }, { x: 600, y: 0 }], lbl: 'あいう' }], [], [])[0];
    txtCtx = savedCtx;
    txtCache.clear();
    eq('測れないときは見積もりの幅 (全角 3 字 = 34.5px と縁 8px)', est && est.box && Math.round((est.box.x1 - est.box.x0) * 10) / 10, 42.5);
  }

  async function standalone() {
    // 1. Standalone startup without embedded JSON
    eq('Standalone mode starts without #load-error', document.getElementById('load-error'), null);
    eq('Standalone flag is true', STANDALONE, true);
    eq('App container is visible', document.getElementById('app').hidden, false);
    eq('Default sample is webapp in English (?lang=en: 9 nodes, 3 groups, 11 edges, no layers)',
      [META.id, META.title, nodeById('user').label, S.nodes.length, S.groups.length, S.edges.length, S.layers.length],
      ['example-webapp', 'Sample Web App', 'Browser', 9, 3, 11, 0]);
    ok('Default sample starts pre-routed orthogonally without node penetration',
      S.edges.some(e => e.pts && e.pts.length > 0) && checkOrthoAndNoPen(S).nonOrtho === 0 && checkOrthoAndNoPen(S).pen === 0,
      JSON.stringify(checkOrthoAndNoPen(S)));
    eq('The page carries only the default sample (in EN and JA), and no bundle of samples',
      [SAMPLES.filter(s => s.data).map(s => [s.id, Object.keys(s.data).sort()]), BUNDLED],
      [[['webapp', ['en', 'ja']]], null]);
    // The other samples come from GitHub: here a fake fetch serves examples/*.json (window.__examples, put in by test.sh).
    const RAWS = 'https://raw.githubusercontent.com/pollenjp/pjpd/main/examples/', fetched = [];
    window.fetch = (url, opt) => {
      url = String(url); fetched.push({ url, opt: opt || {} });
      const ex = url.startsWith(RAWS) && (window.__examples || {})[url.slice(RAWS.length).replace(/\.json$/, '')];
      return Promise.resolve(ex ? new Response(JSON.stringify(ex), { status: 200 }) : new Response('404: Not Found', { status: 404 }));
    };
    setLang('ja');
    eq('Switching LANG on the unedited default sample swaps immediately to Japanese with zero network calls',
      [META.title, nodeById('user').label, document.getElementById('notice').hidden, fetched.length],
      ['架空の Web アプリ', 'ブラウザ', true, 0]);
    setLang('en');
    eq('Switching LANG back to English restores the English default sample with zero network calls',
      [META.title, nodeById('user').label, document.getElementById('notice').hidden, fetched.length],
      ['Sample Web App', 'Browser', true, 0]);
    const selSample = document.getElementById('sSample');
    const pick = async id => { selSample.value = id; selSample.dispatchEvent(new Event('change')); await sampleLoad; };
    await pick('ecommerce-layers');
    eq('A sample that the page does not carry comes from examples/ of this repository on GitHub (main)',
      [META.id, S.nodes.length, S.layers.length, fetched.map(f => f.url), fetched[0] && fetched[0].opt.credentials], ['example-ecommerce-layers', 13, 4, [RAWS + 'ecommerce-layers.json'], 'omit']);

    // 2. Bilingual UI via the LANG menu, theme switcher menu, and GitHub repo link in the top-right corner
    const themeBtn = document.getElementById('bThemeMenu'), themeMenu = document.getElementById('themeMenu');
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const ghBtn = document.getElementById('bGitHub'), ghLabel = ghBtn && ghBtn.querySelector('.gh-label');
    const themeItem = m => themeMenu.querySelector(`[data-theme="${m}"]`);
    const langItem = code => langMenu.querySelector(`[data-lang="${code}"]`);
    const shownThemeIcons = () => [...themeBtn.querySelectorAll('[data-theme-icon]')].filter(x => !x.hasAttribute('hidden') && getComputedStyle(x).display !== 'none').map(x => x.dataset.themeIcon);
    setLang('en');
    eq('English mode sets html lang="en" and the LANG button shows LANG: EN',
      [document.documentElement.lang, textOf(langBtn), document.getElementById('bLoad').textContent],
      ['en', 'LANG: EN', 'Load JSON']);
    ok('Theme menu button starts on system (30x30 icon button, no data-theme, light dark color-scheme)',
      !!themeBtn && !!themeMenu && THEME === 'system'
      && !document.documentElement.hasAttribute('data-theme')
      && document.documentElement.style.colorScheme === 'light dark'
      && Math.round(rectOf(themeBtn).width) === 30 && Math.round(rectOf(themeBtn).height) === 30
      && themeBtn.getAttribute('aria-haspopup') === 'menu'
      && themeBtn.getAttribute('aria-expanded') === 'false'
      && themeBtn.getAttribute('aria-controls') === 'themeMenu'
      && themeMenu.getAttribute('role') === 'menu' && themeMenu.hidden
      && themeBtn.title === I18N.en.themeTip(I18N.en.themeSystem)
      && themeBtn.getAttribute('aria-label') === I18N.en.themeTip(I18N.en.themeSystem)
      && themeMenu.getAttribute('aria-label') === I18N.en.themeMenu,
      JSON.stringify({ theme: THEME, dt: document.documentElement.dataset.theme, cs: document.documentElement.style.colorScheme, rect: rectOf(themeBtn), title: themeBtn.title }));
    eq('Theme button displays only the system icon initially', shownThemeIcons(), ['system']);
    ok('GitHub link button has EDITOR.url, safe external attributes, label and English tooltip',
      !!ghBtn && ghBtn.tagName === 'A' && ghBtn.getAttribute('href') === EDITOR.url && ghBtn.href === EDITOR.url
      && ghBtn.target === '_blank' && /\bnoopener\b/.test(ghBtn.rel) && /\bnoreferrer\b/.test(ghBtn.rel)
      && textOf(ghBtn) === 'GitHub' && shown(ghLabel)
      && ghBtn.title === I18N.en.ghTip && ghBtn.getAttribute('aria-label') === I18N.en.ghTip
      && Math.round(rectOf(ghBtn).height) === Math.round(rectOf(langBtn).height),
      ghBtn ? JSON.stringify({ href: ghBtn.getAttribute('href'), target: ghBtn.target, rel: ghBtn.rel, title: ghBtn.title, aria: ghBtn.getAttribute('aria-label'), h: rectOf(ghBtn).height }) : 'missing');
    ok('THEME, LANG and GitHub buttons sit together in the top-right corner of the header',
      rectOf(ghBtn).right > viewW() - 40 && rectOf(ghBtn).bottom <= rectOf(hdrEl()).top + 50
      && rectOf(langBtn).right <= rectOf(ghBtn).left && rectOf(ghBtn).left - rectOf(langBtn).right < 20
      && rectOf(themeBtn).right <= rectOf(langBtn).left && rectOf(langBtn).left - rectOf(themeBtn).right < 20
      && rectOf(themeBtn).bottom <= rectOf(hdrEl()).top + 50
      && rectOf(langBtn).bottom <= rectOf(hdrEl()).top + 50,
      JSON.stringify({ theme: rectOf(themeBtn), lang: rectOf(langBtn), gh: rectOf(ghBtn) }));
    soloLayer('flow');
    eq('English context endpoint tag is END',
      document.querySelector('[data-n="web"] text.ctx-tag-t')?.textContent, 'END');
    nodeById('order').status = 'change';
    renderAll();
    ok('English diff Markdown uses English headings', diffText().startsWith('## Diagram Changes'), diffText().slice(0, 60));

    langBtn.click();
    eq('Clicking LANG opens the menu with the current language checked and focused',
      [langMenu.hidden, langBtn.getAttribute('aria-expanded'), langItem('en').getAttribute('aria-checked'), langItem('ja').getAttribute('aria-checked'), document.activeElement === langItem('en')],
      [false, 'true', 'true', 'false', true]);
    ok('LANG menu aligns directly under the LANG button, not under GitHub',
      Math.abs(rectOf(langMenu).right - rectOf(langBtn).right) < 2 && rectOf(langMenu).top >= rectOf(langBtn).bottom,
      JSON.stringify({ menu: rectOf(langMenu), lang: rectOf(langBtn), gh: rectOf(ghBtn) }));
    eq('LANG menu lists English and 日本語', [...langMenu.querySelectorAll('[data-lang]')].map(textOf), ['English', '日本語']);
    keyOn(langItem('en'), 'ArrowDown');
    eq('ArrowDown in the menu moves focus to 日本語', document.activeElement === langItem('ja'), true);
    keyOn(langItem('ja'), 'Enter');
    eq('Enter on 日本語 switches to Japanese, persists it, closes the menu and refocuses LANG',
      [LANG, document.documentElement.lang, localStorage.getItem(LANG_KEY), langMenu.hidden, langBtn.getAttribute('aria-expanded'), document.activeElement === langBtn, textOf(langBtn), document.getElementById('bLoad').textContent],
      ['ja', 'ja', 'ja', true, 'false', true, 'LANG: JA', 'JSON を読む']);
    eq('Theme menu labels and tooltip switch to Japanese',
      [themeBtn.title, themeBtn.getAttribute('aria-label'), themeMenu.getAttribute('aria-label'), ...[...themeMenu.querySelectorAll('[data-theme]')].map(textOf)],
      [I18N.ja.themeTip(I18N.ja.themeSystem), I18N.ja.themeTip(I18N.ja.themeSystem), I18N.ja.themeMenu, 'システム', 'ライト', 'ダーク']);
    eq('GitHub link switches title and aria-label to Japanese while keeping the GitHub label',
      [textOf(ghBtn), ghBtn.title, ghBtn.getAttribute('aria-label')],
      ['GitHub', I18N.ja.ghTip, I18N.ja.ghTip]);
    eq('Japanese context endpoint tag is 端点',
      document.querySelector('[data-n="web"] text.ctx-tag-t')?.textContent, '端点');
    ok('Japanese diff Markdown uses Japanese headings', diffText().startsWith('## 構成図の変更案'), diffText().slice(0, 60));
    setAllLayers();

    connectMode = true; render();
    keyOn(langBtn, 'ArrowDown');
    eq('ArrowDown on LANG opens the menu on the checked language', [langMenu.hidden, document.activeElement === langItem('ja')], [false, true]);
    keyOn(document.activeElement, 'Escape');
    eq('Esc closes only the menu (focus back on LANG, connect mode untouched)', [langMenu.hidden, document.activeElement === langBtn, connectMode], [true, true, true]);
    connectMode = false; render();
    langBtn.click();
    panel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }));
    eq('Pressing outside the menu closes it', [langMenu.hidden, langBtn.getAttribute('aria-expanded')], [true, 'false']);
    langBtn.click();
    langItem('en').click();
    eq('Clicking English in the menu switches back to English', [LANG, langMenu.hidden, textOf(langBtn)], ['en', true, 'LANG: EN']);

    // 2b. Theme switcher menu: keyboard, mutual exclusion with LANG, dark/light/system, detailFrame & export image white background
    const lightExportSvg = imageSvg(S, META.frame || contentBox(S, curLv()), curLv(), stepView);
    langBtn.click();
    eq('Opening theme menu while LANG menu is open closes LANG menu', [langMenu.hidden, themeMenu.hidden], [false, true]);
    themeBtn.click();
    eq('Theme menu opens with system checked & focused and closes LANG menu',
      [langMenu.hidden, langBtn.getAttribute('aria-expanded'), themeMenu.hidden, themeBtn.getAttribute('aria-expanded'),
       themeItem('system').getAttribute('aria-checked'), themeItem('light').getAttribute('aria-checked'), themeItem('dark').getAttribute('aria-checked'),
       document.activeElement === themeItem('system')],
      [true, 'false', false, 'true', 'true', 'false', 'false', true]);
    ok('Theme menu aligns directly under the theme button',
      Math.abs(rectOf(themeMenu).right - rectOf(themeBtn).right) < 2 && rectOf(themeMenu).top >= rectOf(themeBtn).bottom && inView(themeMenu),
      JSON.stringify({ menu: rectOf(themeMenu), btn: rectOf(themeBtn) }));
    eq('Theme menu lists System, Light, Dark as radio items',
      [...themeMenu.querySelectorAll('[data-theme]')].map(b => [textOf(b), b.getAttribute('role')]),
      [['System', 'menuitemradio'], ['Light', 'menuitemradio'], ['Dark', 'menuitemradio']]);
    langBtn.click();
    eq('Opening LANG menu while theme menu is open closes theme menu',
      [themeMenu.hidden, themeBtn.getAttribute('aria-expanded'), langMenu.hidden, langBtn.getAttribute('aria-expanded')],
      [true, 'false', false, 'true']);
    keyOn(document.activeElement, 'Escape');

    keyOn(themeBtn, 'ArrowUp');
    eq('ArrowUp on theme button opens the menu on Dark (last item)', [themeMenu.hidden, document.activeElement === themeItem('dark')], [false, true]);
    keyOn(document.activeElement, 'Home');
    eq('Home in theme menu moves focus to System', document.activeElement === themeItem('system'), true);
    keyOn(document.activeElement, 'End');
    eq('End in theme menu moves focus to Dark', document.activeElement === themeItem('dark'), true);
    keyOn(document.activeElement, 'Enter');
    eq('Enter on Dark switches to dark theme, persists it, updates icon/tooltip, closes menu and refocuses button',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme,
       localStorage.getItem(THEME_KEY), themeMenu.hidden, themeBtn.getAttribute('aria-expanded'),
       document.activeElement === themeBtn, shownThemeIcons(), themeBtn.title,
       getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
       getComputedStyle(document.documentElement).getPropertyValue('--k-service').trim()],
      ['dark', 'dark', 'dark', 'dark', true, 'false', true, ['dark'], I18N.en.themeTip('Dark'), '#0f141b', '#1e3157']);

    // Export image must keep white background and light palette even in dark theme
    const darkExportSvg = imageSvg(S, META.frame || contentBox(S, curLv()), curLv(), stepView);
    eq('Export Image SVG keeps the identical white-background light palette in dark theme',
      [darkExportSvg === lightExportSvg, darkExportSvg.includes('fill="#ffffff"')], [true, true]);

    // HTML node description iframe follows theme switching immediately
    const detailProbeNode = S.nodes[0], prevDetail = detailProbeNode.detail, prevFmt = detailProbeNode.detailFormat;
    detailProbeNode.detail = '<p>Theme probe</p>';
    detailProbeNode.detailFormat = 'html';
    openDetail(detailProbeNode.id);
    const dfDark = document.getElementById('detailFrame');
    ok('HTML description iframe picks up dark theme',
      !!dfDark && dfDark.style.colorScheme === 'dark' && dfDark.srcdoc.includes('color-scheme:dark'),
      dfDark ? `${dfDark.style.colorScheme} / ${dfDark.srcdoc.slice(0, 260)}` : 'missing');

    keyOn(themeBtn, ' ');
    eq('Space on theme button opens the menu on Dark', [themeMenu.hidden, document.activeElement === themeItem('dark')], [false, true]);
    keyOn(document.activeElement, 'ArrowUp');
    eq('ArrowUp moves focus from Dark to Light', document.activeElement === themeItem('light'), true);
    keyOn(document.activeElement, ' ');
    eq('Space on Light switches to light theme and persists it',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme,
       localStorage.getItem(THEME_KEY), shownThemeIcons(),
       getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
       getComputedStyle(document.documentElement).getPropertyValue('--k-service').trim()],
      ['light', 'light', 'light', 'light', ['light'], '#f4f6f9', '#e0eaff']);
    const dfLight = document.getElementById('detailFrame');
    ok('HTML description iframe rebuilds for light theme immediately',
      !!dfLight && dfLight !== dfDark && dfLight.style.colorScheme === 'light' && dfLight.srcdoc.includes('color-scheme:light'),
      dfLight ? `${dfLight.style.colorScheme} / ${dfLight.srcdoc.slice(0, 260)}` : 'missing');
    closeDetail();
    if (prevDetail === undefined) delete detailProbeNode.detail; else detailProbeNode.detail = prevDetail;
    if (prevFmt === undefined) delete detailProbeNode.detailFormat; else detailProbeNode.detailFormat = prevFmt;

    connectMode = true; render();
    keyOn(themeBtn, 'ArrowDown');
    keyOn(document.activeElement, 'Escape');
    eq('Esc closes only the theme menu (focus back on button, connect mode untouched)',
      [themeMenu.hidden, document.activeElement === themeBtn, connectMode], [true, true, true]);
    connectMode = false; render();
    keyOn(themeBtn, 'ArrowDown');
    keyOn(document.activeElement, 'Tab');
    eq('Tab closes the theme menu and leaves from the button', [themeMenu.hidden, document.activeElement === themeBtn], [true, true]);
    themeBtn.click();
    panel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }));
    eq('Pressing outside closes the theme menu', [themeMenu.hidden, themeBtn.getAttribute('aria-expanded')], [true, 'false']);
    themeBtn.click();
    themeBtn.click();
    eq('Clicking theme button again closes the menu', [themeMenu.hidden, themeBtn.getAttribute('aria-expanded')], [true, 'false']);
    themeBtn.click();
    themeItem('system').click();
    eq('Clicking System clears data-theme, sets color-scheme light dark and saves system',
      [THEME, document.documentElement.hasAttribute('data-theme'), document.documentElement.style.colorScheme, localStorage.getItem(THEME_KEY), shownThemeIcons()],
      ['system', false, 'light dark', 'system', ['system']]);

    // 3. Sample switcher
    eq('Sample dropdown has 12 samples + placeholder', selSample.options.length, 13);
    eq('A sample without steps hides the step bar', document.getElementById('stepBar').hidden, true);
    await pick('webapp-steps');
    eq('Switching to webapp-steps shows its 6 steps in the step bar, at the whole diagram',
      [META.id, S.steps.length, document.getElementById('stepBar').hidden, textOf(document.getElementById('stepCount'))], ['example-webapp-steps', 6, false, '0 / 6']);
    ok('The steps sample starts pre-routed orthogonally without node penetration',
      S.edges.some(e => e.pts && e.pts.length > 0) && checkOrthoAndNoPen(S).nonOrtho === 0 && checkOrthoAndNoPen(S).pen === 0, JSON.stringify(checkOrthoAndNoPen(S)));
    key('ArrowRight');
    eq('→ goes to its first step', [textOf(document.getElementById('stepCount')), document.getElementById('detailPanel').hidden], ['1 / 6', false]);
    await pick('webapp-layers');
    eq('Switching to webapp-layers updates diagram', [META.id, S.nodes.length, S.layers.length], ['example-webapp-layers', 10, 3]);
    eq('A sample without steps hides the step bar and the step text again', [document.getElementById('stepBar').hidden, document.getElementById('detailPanel').hidden], [true, true]);
    await pick('webapp-after');
    eq('Switching to webapp-after updates diagram', [META.id, S.nodes.length, S.layers.length], ['example-webapp-after', 11, 0]);
    await pick('ecommerce-layers');
    eq('Switching back to ecommerce-layers restores 4-layer diagram', [META.id, S.nodes.length, S.layers.length], ['example-ecommerce-layers', 13, 4]);
    await pick('webapp');
    eq('The default sample opens without the network', META.id, 'example-webapp');
    eq('Each sample was asked from GitHub once (a second choice uses the copy)', fetched.map(f => f.url.slice(RAWS.length)),
      ['ecommerce-layers.json', 'webapp-steps.json', 'webapp-layers.json', 'webapp-after.json']);

    // 4. Load JSON modal: open as new diagram with custom kinds + replace mode
    document.getElementById('bLoad').click();
    eq('Load modal opens with file bar visible and download hidden',
      [document.getElementById('modal').style.display, document.getElementById('mLoadBar').hidden, document.getElementById('mDownload').hidden],
      ['flex', false, true]);
    eq('Default load mode is "new"', document.querySelector('input[name="loadMode"]:checked')?.value, 'new');

    const customDoc = {
      id: 'custom-loaded',
      title: 'Custom Loaded Architecture',
      kinds: {
        customSvc: { name: 'Custom Service', color: '#ffddcc', dark: '#442211', round: true }
      },
      groups: [{ id: 'cg1', label: 'Custom Group' }],
      nodes: [
        { id: 'cn1', label: 'Alpha', kind: 'customSvc', group: 'cg1' },
        { id: 'cn2', label: 'Beta', kind: 'customSvc', group: 'cg1' }
      ],
      edges: [['cn1', 'cn2', 'gRPC']],
      // Another editor's "editor", not first: reading ignores it, and Export JSON writes this editor's first (5. below)
      editor: { name: 'another-editor', url: 'https://example.com/another-editor', license: 'Apache-2.0' }
    };
    document.getElementById('mText').value = JSON.stringify(customDoc);
    document.getElementById('mOk').click();
    eq('Loading as new diagram switches META, KEY, nodes, and closes modal',
      [document.getElementById('modal').style.display, META.id, META.title, KEY, S.nodes.length],
      ['none', 'custom-loaded', 'Custom Loaded Architecture', 'pjpd:custom-loaded', 2]);
    eq('Custom kinds CSS variable and legend update on new diagram load',
      [getComputedStyle(document.documentElement).getPropertyValue('--k-customSvc').trim(),
       document.querySelector('[data-n="cn1"] rect.body').getAttribute('rx'),
       document.querySelector('.legend').textContent.includes('Custom Service')],
      ['#ffddcc', '18', true]);
    eq('New diagram resets diff baseline to no changes', diffText(), T('diffNone'));

    // Replace mode keeps META & INITIAL and supports Undo
    document.getElementById('bLoad').click();
    document.querySelector('input[name="loadMode"][value="replace"]').checked = true;
    const replaced = {
      id: 'ignored-id',
      title: 'Ignored Title',
      nodes: [{ id: 'cn1', label: 'Alpha Replaced', kind: 'customSvc', x: 50, y: 50 }],
      edges: []
    };
    document.getElementById('mText').value = JSON.stringify(replaced);
    document.getElementById('mOk').click();
    eq('Replace mode keeps META.id and swaps S', [META.id, S.nodes.length, nodeById('cn1').label], ['custom-loaded', 1, 'Alpha Replaced']);
    ok('Replace mode shows diff against original INITIAL', diffText().includes('Beta'), diffText());
    blur(); key('z', { ctrl: true });
    eq('Replace mode is undoable with Ctrl+Z', [S.nodes.length, nodeById('cn1').label], [2, 'Alpha']);

    // 5. Export JSON modal download button visibility
    document.getElementById('bJson').click();
    eq('Export JSON modal shows Download .json button',
      [document.getElementById('modal').style.display, document.getElementById('mDownload').hidden, document.getElementById('mLoadBar').hidden],
      ['flex', false, true]);
    const parsedExport = JSON.parse(document.getElementById('mText').value);
    eq('Export JSON modal contains valid current diagram JSON', [parsedExport.id, parsedExport.nodes.length], ['custom-loaded', 2]);
    // Shown, copied and downloaded, the JSON starts with this editor's "editor" (the diagram read had another's, last)
    const shownJson = document.getElementById('mText').value;
    eq('Export JSON starts with this editor\'s "editor" (name, repository, license), not the one read',
      [shownJson.startsWith('{\n "editor": {\n'), Object.keys(parsedExport)[0], parsedExport.editor], [true, 'editor', EDITOR]);
    let copiedJson = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { copiedJson = t; return Promise.resolve(); } } });
    document.getElementById('mOk').click();
    await new Promise(r => setTimeout(r, 0));
    delete navigator.clipboard;
    eq('Copy puts that JSON on the clipboard', copiedJson, shownJson);
    const realDownload = window.download, dl = [];
    window.download = (name, blob) => dl.push({ name, blob });
    document.getElementById('mDownload').click();
    document.getElementById('mText').value = '';
    document.getElementById('mDownload').click();
    window.download = realDownload;
    const dlTexts = await Promise.all(dl.map(d => d.blob.text())), dlAgain = JSON.parse(dlTexts[1] || '{}');
    eq('Download .json saves that JSON, and with the text emptied the JSON made afresh: "editor" first both times',
      [dl.map(d => d.name), dlTexts[0] === shownJson + '\n', Object.keys(dlAgain)[0], dlAgain.editor], [['custom-loaded.json', 'custom-loaded.json'], true, 'editor', EDITOR]);
    document.getElementById('mClose').click();

    document.getElementById('bDiff').click();
    eq('Export Diff modal hides Download .json button', document.getElementById('mDownload').hidden, true);
    document.getElementById('mClose').click();

    // 6. One-line toolbar: tools that do not fit wait behind the expand button
    const tb = document.getElementById('toolbar'), tbo = document.getElementById('toolbarOverflow'), bEx = document.getElementById('bExpand');
    eq('Toolbar keeps every tool in the original order across the first row and the overflow', tbIds(), ALL_TOOLS);
    ok('At 1400px some tools overflow, so the expand button is shown collapsed',
      !bEx.hidden && bEx.getAttribute('aria-expanded') === 'false' && tb.children.length > 0 && tbo.children.length > 0,
      `${tb.children.length} + ${tbo.children.length}, hidden=${bEx.hidden}`);
    ok('Collapsed: visible tools sit on one line and end before the expand button',
      centerSpread([...tb.children]) < 3 && endsBefore([...tb.children], bEx), JSON.stringify([...tb.children].map(x => [x.id, Math.round(rectOf(x).right)])));
    ok('Collapsed: overflowed tools are hidden and take no height',
      rectOf(tbo).height === 0 && [...tbo.children].every(x => getComputedStyle(x).visibility === 'hidden'), String(rectOf(tbo).height));
    const h0 = rectOf(hdrEl()).height;
    bEx.click();
    ok('Expand: every overflowed tool shows up below the first row, inside the header',
      bEx.getAttribute('aria-expanded') === 'true' && rectOf(hdrEl()).height > h0 + 10
      && [...tbo.children].every(x => shown(x) && inView(x) && rectOf(x).bottom <= rectOf(hdrEl()).bottom + 0.5
        && rectOf(x).top >= Math.max(...[...tb.children].map(y => rectOf(y).bottom))),
      JSON.stringify([...tbo.children].map(x => [x.id || x.className, Math.round(rectOf(x).top), getComputedStyle(x).visibility])));
    eq('Expanded toolbar is remembered', localStorage.getItem('pjpd:toolbar'), 'open');
    bEx.click();
    eq('Collapse: back to a single line', [bEx.getAttribute('aria-expanded'), Math.round(rectOf(hdrEl()).height), rectOf(tbo).height, localStorage.getItem('pjpd:toolbar')],
      ['false', Math.round(h0), 0, null]);
    const app = document.getElementById('app');
    app.style.width = '3600px'; window.dispatchEvent(new Event('resize'));
    ok('Wide enough for every tool: the expand button disappears', bEx.hidden && tbo.children.length === 0 && tb.children.length === ALL_TOOLS.length,
      `${tb.children.length} + ${tbo.children.length}, hidden=${bEx.hidden}`);
    app.style.width = ''; window.dispatchEvent(new Event('resize'));
    ok('Narrowing the window again brings the expand button back', !bEx.hidden && tbo.children.length > 0 && endsBefore([...tb.children], bEx));
    // At any width the first row must end before the expand button (or the LOCAL ONLY / LANG group when everything fits),
    // and it must be as full as possible: the next tool (with the separator before it, if any) would not fit.
    const outerW = x => { const cs = getComputedStyle(x); return rectOf(x).width + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight); };
    const rowProblem = () => {
      const kids = [...tb.children], over = [...tbo.children], gap = parseFloat(getComputedStyle(tb).columnGap) || 0;
      const limit = Math.min(rectOf(tb).right, (bEx.hidden ? rectOf(document.querySelector('.hdr-end')) : rectOf(bEx)).left);
      const lastRight = kids.length ? rectOf(kids[kids.length - 1]).right : rectOf(tb).left - gap;
      if (tbIds().join() !== ALL_TOOLS.join()) return 'order ' + tbIds().join();
      if (kids.length && kids[kids.length - 1].classList.contains('sep')) return 'first row ends with a separator';
      if (!kids.every(x => rectOf(x).right <= limit + 0.5)) return `overlap ${Math.round(lastRight)} > ${Math.round(limit)}`;
      if (bEx.hidden !== (over.length === 0)) return 'expand button out of sync';
      if (over.length) {
        let need = gap + outerW(over[0]);
        if (over[0].classList.contains('sep') && over[1]) need += gap + outerW(over[1]);
        if (limit - lastRight >= need - 0.5) return `room left ${Math.round(limit - lastRight)} >= ${Math.round(need)}`;
      }
      return '';
    };
    const sweep = (from, to, step, each) => { const bad = []; for (let w = from; w <= to; w += step) { app.style.width = w + 'px'; window.dispatchEvent(new Event('resize')); const p = each(); if (p) bad.push(`${w}: ${p}`); } app.style.width = ''; window.dispatchEvent(new Event('resize')); return bad; };
    eq('At every window width the first row ends before the expand button and is as full as possible', sweep(560, 2400, 7, rowProblem), []);
    eq('Switching language re-measures the toolbar at every width', sweep(560, 2400, 23, () => {
      setLang('ja'); const ja = rowProblem(); setLang('en'); const en = rowProblem();
      return ja ? 'ja ' + ja : en ? 'en ' + en : '';
    }), []);

    // 7. LOCAL ONLY badge with a tooltip that works with hover, keyboard focus and taps
    const badge = document.getElementById('bSafe'), tip = document.getElementById('safeTip'), badgeWrap = badge.parentElement;
    ok('Badge says LOCAL ONLY and points to its tooltip as the description',
      textOf(badge).includes('LOCAL ONLY') && badge.getAttribute('aria-describedby') === tip.id && tip.getAttribute('role') === 'tooltip');
    ok('Badge sits next to THEME in the top-right corner',
      rectOf(badge).right <= rectOf(themeBtn).left && rectOf(themeBtn).left - rectOf(badge).right < 20
      && rectOf(themeBtn).right <= rectOf(langBtn).left && rectOf(langBtn).left - rectOf(themeBtn).right < 20,
      JSON.stringify({ badge: rectOf(badge), theme: rectOf(themeBtn), lang: rectOf(langBtn) }));
    eq('Tooltip is hidden at first', shown(tip), false);
    badgeWrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    ok('Hovering the badge shows the tooltip inside the window', shown(tip) && inView(tip), JSON.stringify(rectOf(tip)));
    const tipBox = tip.offsetParent.getBoundingClientRect(), arrowPx = parseFloat(tip.style.getPropertyValue('--tip-arrow'));
    ok('Tooltip arrow points at the LOCAL ONLY badge',
      Math.abs((tipBox.right - arrowPx - 6) - (rectOf(badge).left + rectOf(badge).width / 2)) <= 2,
      JSON.stringify({ arrowPx, expected: Math.round(tipBox.right - (rectOf(badge).left + rectOf(badge).width / 2) - 6) }));
    const bx = rectOf(badge).left + rectOf(badge).width / 2, gapYs = [], blockedThemeXs = [], blockedXs = [], blockedGhXs = [];
    for (let y = rectOf(badge).top + 2; y < rectOf(tip).top + 4; y++) { const hit = document.elementFromPoint(bx, y); if (!hit || !badgeWrap.contains(hit)) gapYs.push(Math.round(y)); }
    eq('The pointer can move from the badge down into the tooltip without leaving it', gapYs, []);
    for (let x = rectOf(themeBtn).left + 2; x < rectOf(themeBtn).right - 2; x += 4) { if (!themeBtn.contains(document.elementFromPoint(x, rectOf(themeBtn).bottom - 2))) blockedThemeXs.push(Math.round(x)); }
    eq('Theme button stays clickable while the tooltip is open', blockedThemeXs, []);
    for (let x = rectOf(langBtn).left + 2; x < rectOf(langBtn).right - 2; x += 4) { if (!langBtn.contains(document.elementFromPoint(x, rectOf(langBtn).bottom - 2))) blockedXs.push(Math.round(x)); }
    eq('LANG stays clickable while the tooltip is open', blockedXs, []);
    for (let x = rectOf(ghBtn).left + 2; x < rectOf(ghBtn).right - 2; x += 4) { if (!ghBtn.contains(document.elementFromPoint(x, rectOf(ghBtn).bottom - 2))) blockedGhXs.push(Math.round(x)); }
    eq('GitHub button stays clickable while the tooltip is open', blockedGhXs, []);
    badgeWrap.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    eq('Moving the pointer away hides the tooltip', shown(tip), false);
    badge.focus();
    eq('Keyboard focus shows the tooltip', shown(tip), true);
    connectMode = true; render();
    key('Escape');
    eq('Esc hides the tooltip without leaving connect mode', [shown(tip), connectMode], [false, true]);
    connectMode = false; render();
    badge.blur();
    badge.click();
    eq('A tap or click keeps the tooltip open', shown(tip), true);
    panel.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    eq('Pressing elsewhere closes the tooltip', shown(tip), false);
    badge.click(); badge.click();
    eq('A second tap closes the tooltip', shown(tip), false);
    setLang('ja'); badge.click();
    ok('Tooltip text follows the UI language (ja)', shown(tip) && hasJapanese(tip.textContent), tip.textContent);
    badge.click(); setLang('en'); badge.click();
    ok('Tooltip text follows the UI language (en)', shown(tip) && !hasJapanese(tip.textContent) && tip.textContent.length > 40, tip.textContent);
    badge.click();

    // 8. The canvas hint floats over the canvas and lets clicks through
    const hintEl = document.getElementById('hint'), hr = rectOf(hintEl), cwr = rectOf(document.getElementById('canvasWrap'));
    ok('Hint sits inside the canvas area, not in the header',
      !hdrEl().contains(hintEl) && hr.height > 0 && hr.left >= cwr.left && hr.right <= cwr.right && hr.top >= cwr.top && hr.bottom <= cwr.bottom, JSON.stringify(hr));
    eq('Hint does not catch pointer events', document.elementFromPoint(hr.left + hr.width / 2, hr.top + hr.height / 2) === hintEl, false);
    key('e');
    eq('Connect mode shows its hint', hintEl.textContent, T('hintConnectSrc'));
    key('e');
  }

  function header() {
    // Runs with ?lang=ja&theme=dark, light saved in localStorage (query wins), and the expanded toolbar remembered in localStorage.
    // Headless Chromium will not make the window narrower than 500px (where the mobile media queries already apply), so pin the page itself to a phone width.
    document.documentElement.style.width = '375px';
    window.dispatchEvent(new Event('resize'));
    const titleEl = document.getElementById('appTitle');
    const tb = document.getElementById('toolbar'), tbo = document.getElementById('toolbarOverflow'), bEx = document.getElementById('bExpand');
    const themeBtn = document.getElementById('bThemeMenu'), themeMenu = document.getElementById('themeMenu');
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const ghBtn = document.getElementById('bGitHub'), ghLabel = ghBtn && ghBtn.querySelector('.gh-label');
    const badge = document.getElementById('bSafe'), tip = document.getElementById('safeTip');
    const sticksOut = () => [...document.querySelectorAll('#app > *, header *')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    eq('Pinned to a phone width', Math.round(viewW()), 375);
    eq('?theme=dark overrides saved light theme at start',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme,
       getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()],
      ['dark', 'dark', 'dark', '#0f141b']);
    eq('Japanese UI shows LANG: JA', textOf(langBtn), 'LANG: JA');
    eq('The remembered expanded toolbar is open at start', [bEx.hidden, bEx.getAttribute('aria-expanded')], [false, 'true']);
    eq('Phone width: nothing sticks out to the right (expanded)', sticksOut(), []);
    ok('Phone width: title keeps visible width alongside expand, badge, theme, LANG and GitHub',
      rectOf(titleEl).width >= 30 && rectOf(titleEl).right <= rectOf(bEx).left + 0.5,
      JSON.stringify({ title: rectOf(titleEl), expand: rectOf(bEx) }));
    ok('Phone width: theme and GitHub buttons are 30x30 icon-only buttons',
      !!themeBtn && Math.round(rectOf(themeBtn).width) === 30 && Math.round(rectOf(themeBtn).height) === 30
      && !!ghBtn && !shown(ghLabel) && Math.round(rectOf(ghBtn).width) === 30 && Math.round(rectOf(ghBtn).height) === 30,
      JSON.stringify({ theme: themeBtn && rectOf(themeBtn), labelShown: shown(ghLabel), gh: ghBtn && rectOf(ghBtn) }));
    ok('Phone width: expand button, badge, theme, LANG and GitHub stay on screen without overlapping',
      inView(bEx) && inView(badge) && inView(themeBtn) && inView(langBtn) && inView(ghBtn)
      && rectOf(bEx).right <= rectOf(badge).left && rectOf(badge).right <= rectOf(themeBtn).left
      && rectOf(themeBtn).right <= rectOf(langBtn).left && rectOf(langBtn).right <= rectOf(ghBtn).left,
      JSON.stringify([bEx, badge, themeBtn, langBtn, ghBtn].map(x => [Math.round(rectOf(x).left), Math.round(rectOf(x).right)])));
    ok('Phone width: every tool is visible on screen in the expanded rows', [...tb.children, ...tbo.children].every(x => shown(x) && inView(x)),
      JSON.stringify([...tb.children, ...tbo.children].filter(x => !(shown(x) && inView(x))).map(x => x.id || x.className)));
    eq('Phone width: tools keep their order', tbIds(), ALL_TOOLS);
    bEx.click();
    ok('Collapsing hides the overflow rows', rectOf(tbo).height === 0 && bEx.getAttribute('aria-expanded') === 'false');
    eq('Phone width: nothing sticks out to the right (collapsed)', sticksOut(), []);
    ok('Phone width: the canvas gets the full width under the collapsed header', rectOf(cv).width >= viewW() - 1 && rectOf(cv).height > 150,
      JSON.stringify(rectOf(cv)));
    badge.click();
    ok('Tooltip fits on a phone screen', shown(tip) && inView(tip) && rectOf(tip).width >= 200, JSON.stringify(rectOf(tip)));
    badge.click();
    themeBtn.click();
    ok('Theme menu fits on a phone screen and aligns under theme button',
      !themeMenu.hidden && inView(themeMenu) && Math.abs(rectOf(themeMenu).right - rectOf(themeBtn).right) < 2,
      JSON.stringify({ menu: rectOf(themeMenu), theme: rectOf(themeBtn) }));
    langBtn.click();
    ok('LANG menu fits on a phone screen, aligns under LANG, and closes theme menu',
      themeMenu.hidden && !langMenu.hidden && inView(langMenu) && Math.abs(rectOf(langMenu).right - rectOf(langBtn).right) < 2,
      JSON.stringify({ themeHidden: themeMenu.hidden, menu: rectOf(langMenu), lang: rectOf(langBtn) }));
    keyOn(document.activeElement, 'Escape');
    const hintEl = document.getElementById('hint');
    eq('Idle hint (mouse tips) is hidden on a phone', shown(hintEl), false);
    key('e');
    ok('Connect-mode hint is shown on a phone', shown(hintEl) && hintEl.textContent === T('hintConnectSrc'), hintEl.textContent);
    key('e');
  }

  function compare() {
    // Runs on a compare.html generated by export.sh --compare, opened without ?lang= or ?theme= and with Japanese and dark saved in
    // localStorage (the saved choices are picked up automatically).
    const LANG_KEY = 'pjpd:lang', THEME_KEY = 'pjpd:theme';
    const hdr = hdrEl(), themeBtn = document.getElementById('bThemeMenu'), themeMenu = document.getElementById('themeMenu');
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const ghBtn = document.getElementById('bGitHub'), ghLabel = ghBtn && ghBtn.querySelector('.gh-label');
    const REPO_URL = 'https://github.com/pollenjp/pjpd';
    eq('The old EN/JA toggle button is gone', document.getElementById('bLang'), null);
    ok('compare.html has the theme menu button, LANG menu button and GitHub link button', !!themeBtn && !!themeMenu && !!langBtn && !!langMenu && !!ghBtn);
    if (!themeBtn || !themeMenu || !langBtn || !langMenu || !ghBtn) return;
    const themeItem = m => themeMenu.querySelector(`[data-theme="${m}"]`);
    const langItem = code => langMenu.querySelector(`[data-lang="${code}"]`);
    const shownThemeIcons = () => [...themeBtn.querySelectorAll('[data-theme-icon]')].filter(x => !x.hasAttribute('hidden') && getComputedStyle(x).display !== 'none').map(x => x.dataset.themeIcon);
    const bAuto = document.getElementById('bAuto'), picksEl = document.getElementById('picks'), stage = document.getElementById('stage');
    const curPick = () => [...picksEl.children].findIndex(b => b.classList.contains('on'));
    const autoOn = () => bAuto.classList.contains('on');
    const checkShown = code => getComputedStyle(langItem(code).querySelector('svg')).visibility === 'visible';
    const topRight = () => rectOf(ghBtn).right > viewW() - 40 && rectOf(ghBtn).top - rectOf(hdr).top < 20
      && rectOf(langBtn).right <= rectOf(ghBtn).left && rectOf(ghBtn).left - rectOf(langBtn).right < 20
      && rectOf(themeBtn).right <= rectOf(langBtn).left && rectOf(langBtn).left - rectOf(themeBtn).right < 20
      && rectOf(themeBtn).top - rectOf(hdr).top < 20
      && rectOf(langBtn).top - rectOf(hdr).top < 20;

    eq('Saved Japanese is picked up: html lang="ja", Japanese title and LANG: JA',
      [document.documentElement.lang, document.title, textOf(langBtn), bAuto.textContent], ['ja', 'pJPD — 構成図を見比べる', 'LANG: JA', '自動で切り替える']);
    eq('Saved dark theme is picked up: data-theme="dark", dark colorScheme, dark background and dark icon',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme,
       getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), shownThemeIcons(),
       themeBtn.title, themeBtn.getAttribute('aria-label'), themeMenu.getAttribute('aria-label')],
      ['dark', 'dark', 'dark', '#0f141b', ['dark'], I18N.ja.themeTip(I18N.ja.themeDark), I18N.ja.themeTip(I18N.ja.themeDark), I18N.ja.themeMenu]);
    ok('compare.html GitHub link has repo URL, safe external attributes, label and Japanese tooltip',
      ghBtn.tagName === 'A' && ghBtn.getAttribute('href') === REPO_URL && ghBtn.href === REPO_URL
      && ghBtn.target === '_blank' && /\bnoopener\b/.test(ghBtn.rel) && /\bnoreferrer\b/.test(ghBtn.rel)
      && textOf(ghBtn) === 'GitHub' && shown(ghLabel)
      && ghBtn.title === I18N.ja.ghTip && ghBtn.getAttribute('aria-label') === I18N.ja.ghTip,
      JSON.stringify({ href: ghBtn.getAttribute('href'), target: ghBtn.target, rel: ghBtn.rel, title: ghBtn.title, aria: ghBtn.getAttribute('aria-label') }));
    eq('THEME is a 30x30 menu button for the theme menu',
      [themeBtn.getAttribute('aria-haspopup'), themeBtn.getAttribute('aria-expanded'), themeBtn.getAttribute('aria-controls'),
       themeMenu.getAttribute('role'), themeMenu.hidden, Math.round(rectOf(themeBtn).width), Math.round(rectOf(themeBtn).height)],
      ['menu', 'false', 'themeMenu', 'menu', true, 30, 30]);
    eq('LANG is a menu button for the language menu',
      [langBtn.getAttribute('aria-haspopup'), langBtn.getAttribute('aria-expanded'), langBtn.getAttribute('aria-controls'), langMenu.getAttribute('role'), langMenu.hidden],
      ['menu', 'false', 'langMenu', 'menu', true]);
    ok('THEME, LANG and GitHub buttons sit together in the top-right corner of the header', topRight(),
      JSON.stringify({ theme: rectOf(themeBtn), lang: rectOf(langBtn), gh: rectOf(ghBtn) }));
    ok('Wide window: the whole header stays on one row', rectOf(hdr).height < 60, JSON.stringify(rectOf(hdr)));

    // Theme menu interactions in compare.html
    themeBtn.click();
    eq('Clicking theme opens the menu with Dark checked and focused in Japanese',
      [themeMenu.hidden, themeBtn.getAttribute('aria-expanded'),
       themeItem('system').getAttribute('aria-checked'), themeItem('light').getAttribute('aria-checked'), themeItem('dark').getAttribute('aria-checked'),
       document.activeElement === themeItem('dark'),
       [...themeMenu.querySelectorAll('[data-theme]')].map(b => [textOf(b), b.getAttribute('role')])],
      [false, 'true', 'false', 'false', 'true', true, [['システム', 'menuitemradio'], ['ライト', 'menuitemradio'], ['ダーク', 'menuitemradio']]]);
    ok('Opened theme menu stays on screen directly below theme button',
      shown(themeMenu) && inView(themeMenu) && rectOf(themeMenu).top >= rectOf(themeBtn).bottom
      && Math.abs(rectOf(themeMenu).right - rectOf(themeBtn).right) < 2,
      JSON.stringify({ menu: rectOf(themeMenu), btn: rectOf(themeBtn) }));
    const pickT0 = curPick(), autoT0 = autoOn();
    keyOn(document.activeElement, 'ArrowRight');
    keyOn(document.activeElement, 'ArrowLeft');
    eq('← → inside theme menu do not switch images or stop auto-switch', [curPick(), autoOn(), themeMenu.hidden], [pickT0, autoT0, false]);
    keyOn(document.activeElement, 'Home');
    eq('Home in theme menu moves focus to System', document.activeElement === themeItem('system'), true);
    keyOn(document.activeElement, 'ArrowDown');
    eq('ArrowDown moves focus to Light', document.activeElement === themeItem('light'), true);
    keyOn(document.activeElement, 'Enter');
    eq('Enter on Light switches to light theme, persists it, closes menu and refocuses theme button',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme,
       localStorage.getItem(THEME_KEY), themeMenu.hidden, themeBtn.getAttribute('aria-expanded'),
       document.activeElement === themeBtn, shownThemeIcons(),
       getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()],
      ['light', 'light', 'light', 'light', true, 'false', true, ['light'], '#f4f6f9']);
    const autoT1 = autoOn();
    keyOn(themeBtn, ' ');
    eq('Space on theme button opens menu without toggling auto-switch',
      [themeMenu.hidden, document.activeElement === themeItem('light'), autoOn()], [false, true, autoT1]);
    keyOn(document.activeElement, 'ArrowUp');
    keyOn(document.activeElement, ' ');
    eq('Space on System clears data-theme, restores light dark colorScheme and leaves auto-switch untouched',
      [THEME, document.documentElement.hasAttribute('data-theme'), document.documentElement.style.colorScheme,
       localStorage.getItem(THEME_KEY), shownThemeIcons(), autoOn()],
      ['system', false, 'light dark', 'system', ['system'], autoT1]);
    themeBtn.click();
    keyOn(document.activeElement, 'Tab');
    eq('Tab closes theme menu and leaves from theme button', [themeMenu.hidden, document.activeElement === themeBtn], [true, true]);
    themeBtn.click();
    stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }));
    eq('Pressing outside theme menu closes it', [themeMenu.hidden, themeBtn.getAttribute('aria-expanded')], [true, 'false']);
    themeBtn.click();
    langBtn.click();
    eq('Opening LANG menu closes theme menu', [themeMenu.hidden, themeBtn.getAttribute('aria-expanded'), langMenu.hidden, langBtn.getAttribute('aria-expanded')], [true, 'false', false, 'true']);
    themeBtn.click();
    eq('Opening theme menu closes LANG menu', [langMenu.hidden, langBtn.getAttribute('aria-expanded'), themeMenu.hidden, themeBtn.getAttribute('aria-expanded')], [true, 'false', false, 'true']);
    keyOn(document.activeElement, 'Escape');
    eq('Esc closes theme menu and refocuses theme button', [themeMenu.hidden, document.activeElement === themeBtn], [true, true]);

    langBtn.click();
    eq('Clicking LANG opens the menu with the current language checked and focused',
      [langMenu.hidden, langBtn.getAttribute('aria-expanded'), langItem('en').getAttribute('aria-checked'), langItem('ja').getAttribute('aria-checked'), document.activeElement === langItem('ja')],
      [false, 'true', 'false', 'true', true]);
    eq('LANG menu lists English and 日本語 as radio items',
      [...langMenu.querySelectorAll('[data-lang]')].map(b => [textOf(b), b.getAttribute('role')]), [['English', 'menuitemradio'], ['日本語', 'menuitemradio']]);
    eq('Only the current language shows the check mark', [checkShown('en'), checkShown('ja')], [false, true]);
    ok('Opened menu stays on screen directly below LANG',
      shown(langMenu) && inView(langMenu) && rectOf(langMenu).top >= rectOf(langBtn).bottom
      && Math.abs(rectOf(langMenu).right - rectOf(langBtn).right) < 2,
      JSON.stringify({ menu: rectOf(langMenu), lang: rectOf(langBtn) }));
    const pick0 = curPick(), auto0 = autoOn();
    keyOn(document.activeElement, 'ArrowRight');
    eq('→ inside the menu does not switch images or stop auto-switch', [curPick(), autoOn(), langMenu.hidden], [pick0, auto0, false]);
    keyOn(document.activeElement, 'ArrowUp');
    eq('ArrowUp in the menu moves focus to English', document.activeElement === langItem('en'), true);
    keyOn(langItem('en'), 'Enter');
    eq('Enter on English switches to English, persists it, closes the menu and refocuses LANG',
      [document.documentElement.lang, document.title, localStorage.getItem(LANG_KEY), langMenu.hidden, langBtn.getAttribute('aria-expanded'), document.activeElement === langBtn, textOf(langBtn), bAuto.textContent],
      ['en', 'pJPD — Compare Diagrams', 'en', true, 'false', true, 'LANG: EN', 'Auto-switch']);
    eq('compare.html theme menu switches labels and tooltip to English',
      [themeBtn.title, themeBtn.getAttribute('aria-label'), themeMenu.getAttribute('aria-label'), ...[...themeMenu.querySelectorAll('[data-theme]')].map(textOf)],
      [I18N.en.themeTip(I18N.en.themeSystem), I18N.en.themeTip(I18N.en.themeSystem), I18N.en.themeMenu, 'System', 'Light', 'Dark']);
    eq('compare.html GitHub link switches title and aria-label to English',
      [textOf(ghBtn), ghBtn.title, ghBtn.getAttribute('aria-label')],
      ['GitHub', I18N.en.ghTip, I18N.en.ghTip]);
    eq('The menu now marks English', [langItem('en').getAttribute('aria-checked'), langItem('ja').getAttribute('aria-checked')], ['true', 'false']);

    const auto1 = autoOn();
    keyOn(langBtn, ' ');
    eq('Space on LANG opens the menu on English instead of toggling auto-switch',
      [langMenu.hidden, document.activeElement === langItem('en'), autoOn()], [false, true, auto1]);
    keyOn(document.activeElement, 'Escape');
    eq('Esc closes the menu and refocuses LANG', [langMenu.hidden, langBtn.getAttribute('aria-expanded'), document.activeElement === langBtn], [true, 'false', true]);
    keyOn(langBtn, 'Enter');
    eq('Enter on LANG opens the menu', [langMenu.hidden, document.activeElement === langItem('en')], [false, true]);
    keyOn(document.activeElement, 'End');
    eq('End moves to the last item', document.activeElement === langItem('ja'), true);
    keyOn(document.activeElement, 'Home');
    eq('Home moves to the first item', document.activeElement === langItem('en'), true);
    key('Escape');
    eq('Esc pressed anywhere closes the open menu', [langMenu.hidden, document.activeElement === langBtn], [true, true]);
    keyOn(langBtn, 'ArrowDown');
    keyOn(document.activeElement, 'Tab');
    eq('Tab closes the menu and leaves from LANG', [langMenu.hidden, document.activeElement === langBtn], [true, true]);
    keyOn(langBtn, 'ArrowUp');
    eq('ArrowUp on LANG opens the menu on the last item', [langMenu.hidden, document.activeElement === langItem('ja')], [false, true]);
    keyOn(document.activeElement, ' ');
    eq('Space on 日本語 switches to Japanese (auto-switch untouched)',
      [document.documentElement.lang, localStorage.getItem(LANG_KEY), langMenu.hidden, textOf(langBtn), document.getElementById('bDiff').textContent, autoOn()],
      ['ja', 'ja', true, 'LANG: JA', '違う所を強調', auto1]);

    langBtn.click();
    stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'mouse' }));
    eq('Pressing outside the menu closes it', [langMenu.hidden, langBtn.getAttribute('aria-expanded')], [true, 'false']);
    langBtn.click();
    langBtn.click();
    eq('Clicking LANG again closes the menu', [langMenu.hidden, langBtn.getAttribute('aria-expanded')], [true, 'false']);
    langBtn.click();
    langItem('en').click();
    eq('Clicking English in the menu switches back to English',
      [document.documentElement.lang, localStorage.getItem(LANG_KEY), langMenu.hidden, textOf(langBtn), document.getElementById('note').textContent],
      ['en', 'en', true, 'LANG: EN', 'Use ← → to switch']);
  }

  function comparePhone() {
    // Runs on the generated compare.html with ?lang=ja&theme=light in a 500px window, where the narrow-screen layout (760px or less)
    // applies. Headless Chromium keeps the window at least 500px wide, so pin the page itself to phone widths.
    const hdr = hdrEl(), title = document.getElementById('cTitle');
    const themeBtn = document.getElementById('bThemeMenu'), themeMenu = document.getElementById('themeMenu');
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const ghBtn = document.getElementById('bGitHub'), ghLabel = ghBtn && ghBtn.querySelector('.gh-label');
    ok('compare.html has the theme menu button, LANG menu button and GitHub link button', !!themeBtn && !!themeMenu && !!langBtn && !!langMenu && !!ghBtn);
    if (!themeBtn || !themeMenu || !langBtn || !langMenu || !ghBtn) return;
    eq('?theme=light is picked up in compare.html',
      [THEME, document.documentElement.dataset.theme, document.documentElement.style.colorScheme], ['light', 'light', 'light']);
    const toolsBox = document.getElementById('picks').parentElement;
    const tools = [...document.querySelectorAll('#picks > *, header .sep, #bAuto, #bDiff, #note')];
    const overlaps = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const sticksOut = () => [...hdr.querySelectorAll('*')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).width > 0 && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    const layoutAt = (w, label) => {
      document.documentElement.style.width = w + 'px';
      const pad = parseFloat(getComputedStyle(hdr).paddingRight);
      eq(`${label}: pinned to ${w}px`, Math.round(viewW()), w);
      ok(`${label}: theme and GitHub buttons are 30x30 icon-only buttons`,
        Math.round(rectOf(themeBtn).width) === 30 && Math.round(rectOf(themeBtn).height) === 30
        && !shown(ghLabel) && Math.round(rectOf(ghBtn).width) === 30 && Math.round(rectOf(ghBtn).height) === 30,
        JSON.stringify({ theme: rectOf(themeBtn), labelShown: shown(ghLabel), gh: rectOf(ghBtn) }));
      ok(`${label}: THEME, LANG and GitHub stay in the top-right corner`,
        rectOf(ghBtn).right > viewW() - 40 && rectOf(ghBtn).top - rectOf(hdr).top < 20
        && rectOf(langBtn).right <= rectOf(ghBtn).left && rectOf(ghBtn).left - rectOf(langBtn).right < 20
        && rectOf(themeBtn).right <= rectOf(langBtn).left && rectOf(langBtn).left - rectOf(themeBtn).right < 20
        && rectOf(themeBtn).top - rectOf(hdr).top < 20
        && rectOf(langBtn).top - rectOf(hdr).top < 20,
        JSON.stringify({ theme: rectOf(themeBtn), lang: rectOf(langBtn), gh: rectOf(ghBtn) }));
      ok(`${label}: the title shares the first row with THEME, LANG and GitHub`,
        rectOf(title).top < rectOf(themeBtn).bottom && rectOf(title).right <= rectOf(themeBtn).left,
        JSON.stringify([rectOf(title), rectOf(themeBtn)]));
      ok(`${label}: the tools start below THEME, LANG and GitHub and get the full width`,
        tools.every(x => rectOf(x).top >= rectOf(themeBtn).bottom - 0.5 && rectOf(x).top >= rectOf(langBtn).bottom - 0.5 && rectOf(x).top >= rectOf(ghBtn).bottom - 0.5)
        && Math.abs(rectOf(toolsBox).right - (rectOf(hdr).right - pad)) < 1,
        JSON.stringify({ tools: rectOf(toolsBox), theme: rectOf(themeBtn), lang: rectOf(langBtn), gh: rectOf(ghBtn) }));
      eq(`${label}: nothing in the header sticks out to the right`, sticksOut(), []);
      eq(`${label}: THEME overlaps no other header item`, [title, langBtn, ghBtn, ...tools].filter(x => overlaps(rectOf(x), rectOf(themeBtn))).map(x => x.id || x.textContent), []);
      eq(`${label}: LANG overlaps no other header item`, [title, themeBtn, ghBtn, ...tools].filter(x => overlaps(rectOf(x), rectOf(langBtn))).map(x => x.id || x.textContent), []);
      eq(`${label}: GitHub overlaps no other header item`, [title, themeBtn, langBtn, ...tools].filter(x => overlaps(rectOf(x), rectOf(ghBtn))).map(x => x.id || x.textContent), []);
      eq(`${label}: every header button keeps its label on one line`,
        [...hdr.querySelectorAll('button')].filter(b => shown(b) && rectOf(b).height > 34).map(b => textOf(b)), []);
      themeBtn.click();
      ok(`${label}: the theme menu fits on screen and aligns under theme button`,
        !themeMenu.hidden && inView(themeMenu) && Math.abs(rectOf(themeMenu).right - rectOf(themeBtn).right) < 2,
        JSON.stringify({ menu: rectOf(themeMenu), theme: rectOf(themeBtn) }));
      langBtn.click();
      ok(`${label}: the LANG menu fits on screen, aligns under LANG, and closes theme menu`,
        themeMenu.hidden && !langMenu.hidden && inView(langMenu) && Math.abs(rectOf(langMenu).right - rectOf(langBtn).right) < 2,
        JSON.stringify({ themeHidden: themeMenu.hidden, menu: rectOf(langMenu), lang: rectOf(langBtn) }));
      keyOn(document.activeElement, 'Escape');
    };
    eq('Japanese UI shows LANG: JA', textOf(langBtn), 'LANG: JA');
    layoutAt(375, 'Phone (日本語)');
    langBtn.click();
    langMenu.querySelector('[data-lang="en"]').click();
    eq('Switching to English on a phone works', [document.documentElement.lang, textOf(langBtn)], ['en', 'LANG: EN']);
    layoutAt(320, 'Small phone (English)');
    document.documentElement.style.width = '';
  }

  // ---- URL fragment (#load= / #file= / #gh=) suites ----
  // scripts/test.sh opens these pages with a fragment and replaces window.alert (in <head>) to collect messages into window.__alerts;
  // errors are shown in the in-page dialog (#errDialog), so no alert is expected.
  const INCOMING_ID = 'url-incoming';
  const incomingDoc = (extra = {}) => ({
    id: INCOMING_ID, title: 'URL で渡した図',
    groups: [{ id: 'ug', label: '受け取り' }],
    nodes: [{ id: 'u1', label: '受け口', kind: 'service', group: 'ug' }, { id: 'u2', label: '保存先', kind: 'db', group: 'ug' }],
    edges: [['u1', 'u2', '書く']], ...extra,
  });
  const b64u = bytes => { let t = ''; for (let i = 0; i < bytes.length; i += 0x8000) t += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const plainPayload = obj => b64u(new TextEncoder().encode(typeof obj === 'string' ? obj : JSON.stringify(obj)));
  const gzipPayload = async obj => b64u(new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()));
  const alerts = () => window.__alerts || [];
  const errDlg = () => document.getElementById('errDialog');
  // Returns the text of the open error dialog and closes it (null when no error is shown).
  const takeError = () => { const d = errDlg(); if (!d.open) return null; const t = document.getElementById('errText').textContent; document.getElementById('errClose').click(); return t; };
  // Sets location.hash and waits until the editor has handled the hashchange.
  const navHash = h => new Promise(r => {
    window.addEventListener('hashchange', () => setTimeout(() => Promise.resolve(hashLoad).then(r), 0), { once: true });
    location.hash = h;
  });
  const hashGone = () => location.hash === '' && !location.href.includes('#');
  const savedIds = () => { try { return JSON.parse(localStorage.getItem(KEY)).state.nodes.map(n => n.id); } catch (e) { return null; } };

  // Standalone index.html opened with ?lang=ja#load=<gzip payload>
  async function hashGzip() {
    await hashLoad;
    eq('#load= (gzip) opens the diagram as a new diagram', [META.id, META.title, S.nodes.map(n => n.id), KEY], [INCOMING_ID, 'URL で渡した図', ['u1', 'u2'], 'pjpd:' + INCOMING_ID]);
    eq('Japanese labels survive gzip + base64url', nodeById('u1').label, '受け口');
    ok('Fragment is removed after loading', hashGone(), location.href);
    eq('?lang= stays after the fragment is removed', location.search, '?lang=ja');
    eq('No error is shown', alerts(), []);
    eq('No notice without saved edits', document.getElementById('notice').hidden, true);
    eq('Diff baseline is the received diagram', diffText(), T('diffNone'));
    eq('The received diagram is saved under its id', savedIds(), ['u1', 'u2']);

    // A second #load= in the same tab (hashchange) with base64url of plain JSON (no gzip)
    await navHash('#load=' + plainPayload(incomingDoc({ id: 'url-second', title: 'second' })));
    eq('#load= (no gzip) via hashchange opens the next diagram', [META.id, S.nodes.length], ['url-second', 2]);
    ok('Fragment is removed after hashchange too', hashGone(), location.href);

    // Broken payloads: the current diagram stays, the error list is shown, the fragment is removed
    const before = META.id;
    await navHash('#load=***not-base64***');
    const dlg = errDlg(), errText = document.getElementById('errText'), errCopy = document.getElementById('errCopy'), errStatus = document.getElementById('errStatus');
    const e0 = errText.textContent;
    ok('Broken base64url shows the load error in the error dialog', dlg.open && e0.includes(T('loadFailUrl').trim()) && e0.includes(T('hashB64')), e0);
    eq('The dialog is modal and labelled', [dlg.matches(':modal'), document.getElementById('errTitle').textContent, errCopy.textContent, document.getElementById('errClose').textContent],
      [true, T('edlgTitle'), T('edlgCopy'), T('edlgClose')]);
    eq('Copy has the focus', document.activeElement, errCopy);
    ok('The message can be selected', getComputedStyle(errText).userSelect !== 'none', getComputedStyle(errText).userSelect);
    eq('No native alert is used', alerts(), []);
    eq('Broken payload keeps the current diagram', META.id, before);
    ok('Fragment is removed after a failure', hashGone(), location.href);
    // Copy: the whole message (heading line and list) goes to the clipboard
    const realWrite = navigator.clipboard && navigator.clipboard.writeText, realExec = document.execCommand;
    let copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { copied = t; return Promise.resolve(); } } });
    await copyError();
    eq('Copy writes the heading line and the list', copied, e0);
    ok('Copy puts the heading line first', copied.startsWith(T('loadFailUrl').trim()) && copied.split('\n').length >= 2, copied);
    eq('Copy says it copied', [errStatus.textContent, dlg.open], [T('edlgCopied'), true]);
    // Without the clipboard API and the copy command, the text is selected and the user is told to press Ctrl+C
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    document.execCommand = () => false;
    await copyError();
    eq('Failed copy selects the whole message and says to press Ctrl+C', [getSelection().toString(), errStatus.textContent, errStatus.classList.contains('warn')], [e0, T('edlgCopyFail'), true]);
    ok('The Ctrl+C hint names Ctrl+C', T('edlgCopyFail').includes('Ctrl+C'), T('edlgCopyFail'));
    // The copy command as fallback
    document.execCommand = c => c === 'copy';
    await copyError();
    eq('Copy command fallback says it copied', errStatus.textContent, T('edlgCopied'));
    document.execCommand = realExec;
    delete navigator.clipboard;
    ok('navigator.clipboard is restored', !realWrite || navigator.clipboard.writeText === realWrite);
    // Language switch relabels the dialog
    setLang('en');
    eq('Dialog follows the language', [document.getElementById('errTitle').textContent, errCopy.textContent, errStatus.textContent], ['Error', 'Copy', 'Copied']);
    setLang('ja');
    // Keys go to the dialog, not to the editor; Esc closes only the dialog
    const nGroups = S.groups.length;
    key('g');
    eq('Editor shortcuts are off while the error is shown', S.groups.length, nGroups);
    openModal(T('modalLoadTitle'), '', 'load');
    const loadTa = document.getElementById('mText');
    showError('x');
    key('Escape');
    eq('Esc closes the error and keeps the dialog behind', [dlg.open, document.getElementById('modal').style.display], [false, 'flex']);
    eq('Focus goes back to where it was', document.activeElement, loadTa);
    closeModal();
    await navHash('#load=' + b64u(new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3, 4, 5, 6])));
    const e1 = takeError() || '';
    ok('Truncated gzip shows the gzip error', e1.includes(T('hashGzip', '').trim()), e1);
    await navHash('#load=' + plainPayload('{"nodes": [oops'));
    const e2 = takeError() || '';
    ok('Invalid JSON text shows the parse error', e2.includes(T('errParse', '').trim()), e2);
    await navHash('#load=' + plainPayload({ id: 'bad', nodes: [{ id: 'a' }, { id: 'a' }], edges: [['a', 'zz']] }));
    const a3 = takeError() || '';
    ok('Schema errors are listed like Load JSON (duplicate id, unknown node)', a3.includes('zz') && a3.split('\n').length >= 3, a3);
    eq('Schema errors keep the current diagram', META.id, before);
    await navHash('#load=');
    const e4 = takeError() || '';
    ok('Empty #load= shows an error', e4.includes(T('hashEmpty')), e4);
    eq('Still no native alert', alerts(), []);

  }

  // Standalone index.html opened with #load= (no ?lang=, plain base64url) while saved edits of the same id exist
  async function hashSaved() {
    await hashLoad;
    const noticeEl = document.getElementById('notice');
    eq('Without ?lang= the page still loads the diagram', [META.id, location.search], [INCOMING_ID, '']);
    ok('Fragment is removed', hashGone(), location.href);
    eq('Saved edits of the same id are kept on screen', S.nodes.map(n => n.id), ['old']);
    eq('The notice offers both choices', [noticeEl.hidden, document.getElementById('nRestart').textContent, document.getElementById('nKeep').textContent],
      [false, T('nIncomingOpen'), T('nIncomingKeep')]);
    eq('Notice text explains the received diagram', document.getElementById('noticeText').textContent, T('noticeIncoming'));
    eq('Saved edits are not overwritten before choosing', savedIds(), ['old']);
    setLang(LANG === 'ja' ? 'en' : 'ja');
    eq('Switching the language keeps the incoming notice wording', [document.getElementById('nRestart').textContent, document.getElementById('noticeText').textContent], [T('nIncomingOpen'), T('noticeIncoming')]);
    document.getElementById('nRestart').click();
    eq('"Open diagram from URL" shows the received diagram', [S.nodes.map(n => n.id), noticeEl.hidden, savedIds()], [['u1', 'u2'], true, ['u1', 'u2']]);
    blur(); key('z', { ctrl: true });
    eq('Ctrl+Z brings the previous edits back', S.nodes.map(n => n.id), ['old']);
    // Re-open the same diagram while the saved state already equals it: no notice
    document.getElementById('nRestart').click();
    await navHash('#load=' + plainPayload(incomingDoc()));
    eq('Same diagram again with no differing edits: no notice', [noticeEl.hidden, S.nodes.map(n => n.id)], [true, ['u1', 'u2']]);
    // Edit, then receive the diagram again and keep the edits
    push(); S.nodes[0].label = 'edited'; renderAll();
    await navHash('#load=' + await gzipPayload(incomingDoc()));
    eq('Edited state meets the received diagram: notice shows', [noticeEl.hidden, nodeById('u1').label], [false, 'edited']);
    document.getElementById('nKeep').click();
    eq('"Keep previous edits" keeps the edits and closes the notice', [noticeEl.hidden, nodeById('u1').label, JSON.parse(localStorage.getItem(KEY)).base], [true, 'edited', BASE]);
    ok('Diff compares the edits against the received diagram', diffText().includes('edited'), diffText());
    // The stale notice for a rebuilt base still uses its own wording
    showNotice('stale');
    eq('Stale notice wording is restored', [document.getElementById('nRestart').textContent, document.getElementById('noticeText').textContent], [T('nRestart'), T('noticeStale')]);
    noticeEl.hidden = true;
  }

  // Standalone index.html opened with ?lang=ja#gh=example/diagrams/main/docs/system%20map.json&step=2. window.fetch is a fake
  // set in <head> by scripts/test.sh: window.__ghFiles maps a URL to a body text, { status, body } or 'network' (a failed
  // request); any other URL answers 404, as GitHub does for private repositories and missing files. window.__fetches records
  // every call, so the suite also checks that nothing but raw.githubusercontent.com is ever asked, and only on demand.
  async function hashGh() {
    await hashLoad;
    const RAW = 'https://raw.githubusercontent.com/', START = RAW + 'example/diagrams/main/docs/system%20map.json';
    const files = window.__ghFiles, calls = window.__fetches, urls = () => calls.map(c => c.url);
    const count = () => textOf(document.getElementById('stepCount'));
    eq('#gh= asks raw.githubusercontent.com for the file, once', urls(), [START]);
    eq('The request carries no credentials and no referrer', [calls[0].opt.credentials, calls[0].opt.referrerPolicy], ['omit', 'no-referrer']);
    eq('#gh= opens the file as a new diagram', [META.id, KEY, S.nodes.length > 0], ['steps-test', 'pjpd:steps-test', true]);
    eq('&step=2 opens step 2 of it', count(), '2 / 4');
    ok('Fragment is removed after loading', hashGone(), location.href);
    eq('?lang= stays', location.search, '?lang=ja');
    eq('No error is shown', [errDlg().open, alerts()], [false, []]);
    eq('Diff baseline is the received diagram', diffText(), T('diffNone'));

    // The address forms that are accepted, all turned into a raw.githubusercontent.com URL
    const raw = s => { try { return githubRawUrl(s); } catch (e) { return 'ERR ' + [].concat(e).join(' / '); } };
    eq('github.com blob, github.com raw, raw.githubusercontent.com and the short form', [
      raw('https://github.com/example/diagrams/blob/main/docs/system.json'),
      raw('https://github.com/example/diagrams/raw/main/docs/system.json'),
      raw('https://www.github.com/example/diagrams/blob/v1.2.0/system.json'),
      raw('https://raw.githubusercontent.com/example/diagrams/refs/heads/main/docs/system.json'),
      raw('  https://github.com/example/diagrams/blob/main/docs/system.json?plain=1#L10  '),
      raw('https://github.com/example/diagrams/blob/feature/new-flow/docs/system.json'),
      raw('https://github.com/example/diagrams/blob/main/docs/my%20diagram%231.json'),
      raw('example/diagrams/HEAD/system.json'),
      raw('example/my.diagrams_2/main/a/b/c.json'),
    ], [
      RAW + 'example/diagrams/main/docs/system.json',
      RAW + 'example/diagrams/main/docs/system.json',
      RAW + 'example/diagrams/v1.2.0/system.json',
      RAW + 'example/diagrams/refs/heads/main/docs/system.json',
      RAW + 'example/diagrams/main/docs/system.json',
      RAW + 'example/diagrams/feature/new-flow/docs/system.json',
      RAW + 'example/diagrams/main/docs/my%20diagram%231.json',
      RAW + 'example/diagrams/HEAD/system.json',
      RAW + 'example/my.diagrams_2/main/a/b/c.json',
    ]);
    const BAD = 'ERR ' + T('ghBadUrl');
    eq('Anything that is not a file of a GitHub repository is refused before any request', [
      'https://example.com/example/diagrams/main/system.json',
      'https://github.com.evil.example/example/diagrams/blob/main/system.json',
      'https://github.com@evil.example/example/diagrams/blob/main/system.json',
      'https://user:pw@github.com/example/diagrams/blob/main/system.json',
      'http://github.com/example/diagrams/blob/main/system.json',
      'https://github.com:8443/example/diagrams/blob/main/system.json',
      'https://api.github.com/repos/example/diagrams/contents/system.json',
      'https://gist.githubusercontent.com/example/0123abcd/raw/system.json',
      'https://github.com/example/diagrams/tree/main/docs',
      'https://github.com/example/diagrams',
      'https://raw.githubusercontent.com/example/diagrams/main',
      'example/diagrams/main/docs/',
      'example/diagrams/main/%2e%2e/x.json',
      '-bad/diagrams/main/x.json',
      'example/../main/x.json',
      'javascript:alert(1)',
      'file:///home/me/system.json',
      'example/diagrams/main/%E0%A4%A.json',
    ].map(raw), Array(18).fill(BAD));
    eq('An empty URL says so', raw('   '), 'ERR ' + T('ghEmpty'));
    eq('Checking the forms asked nothing from the network', urls(), [START]);

    // Errors: the current diagram stays, the fragment is removed, and the message says what to do
    const before = META.id;
    await navHash('#gh=https://example.com/x.json');
    const e0 = takeError() || '';
    ok('A #gh= that is not a GitHub file shows the accepted forms', e0.includes(T('loadFailGh').trim()) && e0.includes(T('ghBadUrl')), e0);
    eq('…and asks nothing from the network', urls(), [START]);
    ok('Fragment is removed after a failure', hashGone(), location.href);
    await navHash('#gh=example/private-diagrams/main/system.json');
    const e1 = takeError() || '';
    ok('404 (a private repository or a missing file) says that only public repositories can be read',
      e1.includes(T('ghNotFound', RAW + 'example/private-diagrams/main/system.json')) && e1.includes('public'), e1);
    eq('A failed #gh= keeps the current diagram', META.id, before);
    files[RAW + 'example/diagrams/main/busy.json'] = { status: 429, body: 'Too Many Requests' };
    await navHash('#gh=example/diagrams/main/busy.json');
    const e2 = takeError() || '';
    ok('Other HTTP errors give the status', e2.includes(T('ghHttp', 429, RAW + 'example/diagrams/main/busy.json')), e2);
    files[RAW + 'example/diagrams/main/offline.json'] = 'network';
    await navHash('#gh=example/diagrams/main/offline.json');
    const e3 = takeError() || '';
    ok('A failed request says GitHub could not be reached', e3.includes(T('ghNetwork', RAW + 'example/diagrams/main/offline.json')), e3);
    files[RAW + 'example/diagrams/main/README.md'] = '# not a diagram';
    await navHash('#gh=example/diagrams/main/README.md');
    const e4 = takeError() || '';
    ok('A file that is not JSON shows the parse error', e4.includes(T('errParse', '').trim()), e4);
    files[RAW + 'example/diagrams/main/bad.json'] = JSON.stringify({ id: 'bad', nodes: [{ id: 'a' }, { id: 'a' }], edges: [['a', 'zz']] });
    await navHash('#gh=example/diagrams/main/bad.json');
    const e5 = takeError() || '';
    ok('Schema errors are listed like Load JSON', e5.includes('zz') && e5.split('\n').length >= 3, e5);
    eq('Still the same diagram after every failure', META.id, before);

    // A whole URL in #gh=, as is or encoded with encodeURIComponent; a BOM is dropped
    files[RAW + 'example/diagrams/main/incoming.json'] = '\uFEFF' + JSON.stringify(incomingDoc());
    await navHash('#gh=https://github.com/example/diagrams/blob/main/incoming.json');
    eq('#gh= takes a github.com blob URL', [META.id, S.nodes.map(n => n.id), errDlg().open], [INCOMING_ID, ['u1', 'u2'], false]);
    loadSample(SAMPLES[0].id);
    await navHash('#gh=' + encodeURIComponent('https://raw.githubusercontent.com/example/diagrams/main/incoming.json'));
    eq('#gh= takes an encoded raw.githubusercontent.com URL', [META.id, errDlg().open], [INCOMING_ID, false]);

    // Saved edits of the same id: the notice, and &step= waits for the choice
    files[RAW + 'example/diagrams/main/steps.json'] = files[START];
    loadSample(SAMPLES[0].id);
    localStorage.setItem('pjpd:steps-test', JSON.stringify({ v: 2, base: 'deadbeef', state: { groups: [], nodes: [{ id: 'old', label: 'old edit', sub: '', kind: 'service', x: 0, y: 0, w: 170, h: 60, status: 'new', note: '' }], edges: [], layers: [] } }));
    await navHash('#gh=example/diagrams/main/steps.json&step=3');
    const noticeEl = document.getElementById('notice');
    eq('Saved edits of the same id stay on screen behind the notice', [noticeEl.hidden, S.nodes.map(n => n.id), document.getElementById('nRestart').textContent],
      [false, ['old'], T('nIncomingOpen')]);
    document.getElementById('nRestart').click();
    eq('"Open diagram from URL" opens the file from GitHub at step 3', [noticeEl.hidden, META.id, count()], [true, 'steps-test', '3 / 4']);

    // Load JSON → GitHub URL → Open from GitHub
    loadSample(SAMPLES[0].id);
    const m = document.getElementById('modal'), input = document.getElementById('mGhUrl'), btn = document.getElementById('mGhBtn');
    const nCalls = calls.length;
    document.getElementById('bLoad').click();
    eq('Load JSON shows the GitHub row', [shown(input), shown(btn), btn.textContent, document.getElementById('mGhLabel').textContent, input.placeholder],
      [true, true, T('mGhBtn'), T('mGhLabel'), T('mGhPh')]);
    ok('The dialog says that only public repositories can be opened and when the page goes to GitHub',
      T('mGhNote').includes('public') && T('mPrivacy').includes('GitHub'), T('mGhNote') + ' / ' + T('mPrivacy'));
    eq('Opening the dialog asks nothing from the network', calls.length, nCalls);
    input.value = 'https://github.com/example/diagrams/blob/main/incoming.json';
    btn.click();
    eq('While loading, the button is disabled and says so', [btn.disabled, btn.textContent], [true, T('mGhBusy')]);
    btn.click();
    await ghLoad;
    eq('Open from GitHub opens the file as a new diagram and closes the dialog', [META.id, m.style.display, btn.disabled, btn.textContent], [INCOMING_ID, 'none', false, T('mGhBtn')]);
    eq('A second press while loading does not ask again', urls().slice(nCalls), [RAW + 'example/diagrams/main/incoming.json']);
    loadSample(SAMPLES[0].id);
    openModal(T('modalLoadTitle'), '', 'load');
    input.value = 'example/diagrams/main/incoming.json';
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await ghLoad;
    eq('Enter in the URL box opens it too', [META.id, m.style.display], [INCOMING_ID, 'none']);
    openModal(T('modalLoadTitle'), '', 'load');
    input.value = 'https://example.com/x.json';
    const n2 = calls.length;
    btn.click(); await ghLoad;
    const e6 = takeError() || '';
    ok('A URL that is not a GitHub file shows the error and keeps the dialog', e6.includes(T('loadFailGh').trim()) && e6.includes(T('ghBadUrl')) && m.style.display === 'flex', e6);
    eq('…without asking the network', calls.length, n2);
    input.value = 'example/private-diagrams/main/system.json';
    btn.click(); await ghLoad;
    const e7 = takeError() || '';
    ok('404 from the dialog says that only public repositories can be read', e7.includes(T('ghNotFound', RAW + 'example/private-diagrams/main/system.json')), e7);
    eq('The dialog stays for another try, the button is ready', [m.style.display, btn.disabled, input.value], ['flex', false, 'example/private-diagrams/main/system.json']);
    setLang('en');
    eq('The GitHub row follows the language', [btn.textContent, document.getElementById('mGhLabel').textContent, document.getElementById('mGhNote').textContent],
      ['Open from GitHub', 'GitHub URL:', I18N.en.mGhNote]);
    ok('The LOCAL ONLY tooltip says when the page goes to GitHub (en and ja)',
      I18N.en.safeBody.includes('GitHub') && I18N.en.safeBody.includes('raw.githubusercontent.com') && I18N.ja.safeBody.includes('GitHub') && I18N.ja.safeBody.includes('raw.githubusercontent.com'),
      I18N.en.safeBody);
    setLang('ja');
    closeModal();
    ok('Every request went to raw.githubusercontent.com', calls.every(c => c.url.startsWith(RAW)), JSON.stringify(urls()));
    eq('Still no native alert', alerts(), []);
  }

  // Standalone index.html opened with ?lang=ja#file=<encoded Windows path>
  async function hashFile() {
    await hashLoad;
    const WANT = 'C:\\Users\\me\\Diagrams\\my diagram#1.json';
    const bar = document.getElementById('fileBar'), help = document.getElementById('fbHelp');
    eq('#file= shows the file bar with the path', [bar.hidden, document.getElementById('fbPath').textContent, document.getElementById('fbTitle').textContent], [false, WANT, T('fbTitle')]);
    eq('#file= does not load anything by itself', META.id, sampleDataOf(SAMPLES[0]).id);
    ok('Fragment is removed', hashGone(), location.href);
    eq('?lang= stays', location.search, '?lang=ja');
    const STEP = { win: 'fbStepWin', mac: 'fbStepMac', linux: 'fbStepLinux', other: 'fbStepOther' };
    eq('Help gives the steps for this OS', help.textContent, T('fbHelp') + ' ' + T(STEP[fbOS]));
    // OS detection: stub the navigator fields that pickerOS() reads
    const NAV = ['platform', 'userAgent', 'userAgentData', 'maxTouchPoints'];
    const osFor = nav => {
      for (const k of NAV) Object.defineProperty(navigator, k, { configurable: true, get: () => nav[k] });
      try { return pickerOS(); } finally { for (const k of NAV) delete navigator[k]; }
    };
    const DESK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    eq('pickerOS tells the OSes apart', [
      osFor({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/131.0', maxTouchPoints: 0 }),
      osFor({ platform: '', userAgentData: { platform: 'Windows' }, userAgent: '', maxTouchPoints: 0 }),
      osFor({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }),
      osFor({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }),
      osFor({ platform: 'Linux x86_64', userAgent: DESK, maxTouchPoints: 0 }),
      osFor({ platform: 'Linux armv8l', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', maxTouchPoints: 5 }),
      osFor({ platform: 'Linux x86_64', userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', maxTouchPoints: 0 }),
      osFor({ platform: '', userAgent: '', maxTouchPoints: 0 }),
    ], ['win', 'win', 'mac', 'other', 'linux', 'other', 'other', 'other']);
    eq('Stubs are removed after the check', pickerOS(), fbOS);
    const realOS = fbOS;
    const helpFor = os => { fbOS = os; applyFileBarLang(); return help.textContent; };
    eq('Windows help: Alt+N, Ctrl+V, Enter', helpFor('win'), T('fbHelp') + ' ' + T('fbStepWin'));
    ok('Windows step names Alt+N', /Alt\+N.*Ctrl\+V.*Enter/.test(T('fbStepWin')), T('fbStepWin'));
    ok('macOS step names ⌘⇧G and ⌘V', /⌘⇧G.*⌘V/.test(helpFor('mac')), help.textContent);
    ok('Linux step names Ctrl+L and Ctrl+V', /Ctrl\+L.*Ctrl\+V/.test(helpFor('linux')), help.textContent);
    eq('Other OSes get a plain step', helpFor('other'), T('fbHelp') + ' ' + T('fbStepOther'));
    fbOS = 'win'; setLang('en');
    eq('Steps follow the language', help.textContent, I18N.en.fbHelp + ' ' + I18N.en.fbStepWin);
    ok('English Windows step names Alt+N', /Alt\+N/.test(help.textContent), help.textContent);
    setLang('ja'); fbOS = realOS; applyFileBarLang();
    const fb = document.getElementById('fbFile');
    let picked = 0; fb.click = () => { picked++; };
    document.getElementById('fbPick').click();
    eq('The button opens the file picker in the same click', picked, 1);
    ok('The button reports whether the path was copied, with the steps', [T('fbCopied') + ' ' + T(STEP[fbOS]), T('fbCopyFail')].includes(help.textContent), help.textContent);
    const choose = async name => {
      const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(incomingDoc())], name, { type: 'application/json' }));
      fb.files = dt.files;
      fb.dispatchEvent(new Event('change'));
      await fileLoad;
    };
    await choose('other.json');
    eq('Chosen file opens as a new diagram', [META.id, S.nodes.length], [INCOMING_ID, 2]);
    eq('A different file name is reported but loading goes on', [bar.hidden, bar.classList.contains('warn'), help.textContent],
      [false, true, T('fbMismatch', 'other.json', 'my diagram#1.json')]);
    document.getElementById('fbClose').click();
    eq('Close hides the bar', bar.hidden, true);
    // Same name: the bar closes after loading
    loadSample(SAMPLES[0].id);
    await navHash('#file=' + encodeURIComponent('/home/me/my diagram#1.json'));
    eq('#file= via hashchange shows the new path', [bar.hidden, document.getElementById('fbPath').textContent, bar.classList.contains('warn')], [false, '/home/me/my diagram#1.json', false]);
    await choose('my diagram#1.json');
    eq('Matching file name loads and closes the bar', [META.id, bar.hidden], [INCOMING_ID, true]);
    eq('No error is shown', alerts(), []);
  }

  // Built HTML (embedded webapp.json) opened with #load=: the received diagram replaces the embedded one for this tab
  async function hashBuilt() {
    await hashLoad;
    eq('Built HTML opens the received diagram', [META.id, S.nodes.map(n => n.id), STANDALONE], [INCOMING_ID, ['u1', 'u2'], false]);
    ok('Fragment is removed', hashGone(), location.href);
  }

  // ---- Node descriptions (detail / detailFormat) ----
  // Both suites run on scripts/fixtures/detail.json built into an HTML file. detail (1400px, ?lang=ja) also runs with a
  // NetLog: afterwards test.sh fails if any *.probe.invalid host shows up in it, and checks that the page's and an
  // unsandboxed frame's control requests (page-control.invalid, frame-control.invalid) do. window.__examples holds
  // examples/*.json (put in by test.sh) to compare with the built-in SAMPLES.
  const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Resolves true on the frame's load event (false after 3s). Call it before the frame can have loaded.
  const frameLoaded = f => new Promise(r => {
    if (!f) { r(false); return; }
    f.addEventListener('load', () => r(true), { once: true });
    setTimeout(() => r(false), 3000);
  });
  const dPanel = () => document.getElementById('detailPanel');
  const dOpen = () => !dPanel().hidden;
  const dFrame = () => document.getElementById('detailFrame');
  const dMark = id => document.querySelector(`[data-n="${id}"] .dmark`);
  const clickNode = id => { fresh(); press(nodeAtC(id)); };
  const typeIn = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const canon = v => Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : v;

  async function detail() {
    setLang('ja');
    const msgs = [];
    window.addEventListener('message', e => msgs.push(String(e.data)));
    // The page's own control request: shows that the NetLog test.sh reads records this page's traffic.
    new Image().src = 'http://page-control.invalid/c.png';
    const n = id => nodeById(id), body = document.getElementById('detailBody'), title = document.getElementById('detailTitle');

    // 1. JSON: reading and checking detail / detailFormat
    eq('説明: detail と detailFormat を読む ("text" は既定なので持たない)', [n('txt').detail.startsWith('1 行目'), n('txt').detailFormat, n('html').detailFormat], [true, undefined, 'html']);
    eq('説明: 説明の無い箱は detail も detailFormat も持たない', ['detail' in n('plain'), 'detailFormat' in n('plain')], [false, false]);
    eq('説明: 本文の無い detailFormat "html" は残す', ['detail' in n('fmtonly'), n('fmtonly').detailFormat], [false, 'html']);
    eq('説明の無い図の正規化は前と同じ形 (保存の base が変わらない)', JSON.stringify(normalize({ nodes: [{ id: 'a', kind: 'service', x: 0, y: 0 }] }, KINDS).nodes[0]),
      JSON.stringify({ id: 'a', label: 'a', sub: '', kind: 'service', x: 0, y: 0, w: 170, h: 60, status: 'keep', note: '' }));
    const one = extra => normalize({ nodes: [{ id: 'x', kind: 'service', ...extra }] }, KINDS).nodes[0];
    eq('detailFormat の "text" と空は既定として省き、空の detail は無いのと同じ',
      [one({ detail: 'a', detailFormat: 'text' }).detailFormat, one({ detail: 'a', detailFormat: '' }).detailFormat, 'detail' in one({ detail: '' })], [undefined, undefined, false]);
    throwsWith('知らない detailFormat は誤り', () => one({ detail: 'a', detailFormat: 'markdown' }), '箱「x」の detailFormat は "text"・"html"・"code" のどれか');
    throwsWith('文字列でない detail は誤り', () => one({ detail: ['a'] }), 'detail (説明) は文字列');

    // 2. The 📄 mark
    eq('説明のある箱にだけ 📄 の印 (空白だけ・形式だけは無し)', ['txt', 'html', 'evil', 'plain', 'blank', 'fmtonly'].map(id => !!dMark(id)), [true, true, true, false, false, false]);
    const memo = [...document.querySelectorAll('[data-n="txt"] text')].find(t => t.textContent === '💬');
    const markBox = id => { const b = dMark(id).getBBox(); return [Math.round(b.x - n(id).x), Math.round(b.y - n(id).y), Math.round(b.width), Math.round(b.height)]; };
    eq('印は箱の左上の紙の絵 (メモのある箱では 💬 の右)', [markBox('html'), markBox('txt')[0], +memo.getAttribute('x') - n('txt').x], [[6, 4, 10, 12], 22, 6]);
    eq('印は押すのを邪魔しない (pointer-events: none)', getComputedStyle(dMark('html')).pointerEvents, 'none');

    // 3. Opening and closing
    eq('最初は説明の欄が閉じている', dOpen(), false);
    const cvW0 = rectOf(cv).width;
    clickNode('txt');
    eq('説明のある箱を押すと説明の欄が開く', [dOpen(), sel], [true, { t: 'n', id: 'txt' }]);
    eq('欄の見出しは箱の名前、形式はテキスト', [title.textContent, document.getElementById('detailFmt').textContent], ['テキストの説明', 'テキスト']);
    const rp = rectOf(dPanel()), rc = rectOf(cv), ra = rectOf(panel);
    ok('説明の欄は図の右、右の編集欄の左に、図と同じ高さで並ぶ',
      rc.right <= rp.left + 0.5 && rp.right <= ra.left + 0.5 && Math.abs(rp.top - rc.top) < 1 && Math.abs(rp.bottom - rc.bottom) < 1,
      JSON.stringify({ cv: [rc.left, rc.right, rc.top, rc.bottom], detail: [rp.left, rp.right, rp.top, rp.bottom], panel: [ra.left, ra.right] }));
    ok('開くと図が狭くなり (欄は図に重ならない)、viewBox も合う',
      rc.width < cvW0 - 200 && Math.abs(+cv.getAttribute('viewBox').split(' ')[2] - rc.width / view.k) < 1, `${cvW0} → ${rc.width}, viewBox ${cv.getAttribute('viewBox')}`);
    const nr = rectOf(document.querySelector('[data-n="txt"] rect.body'));
    ok('押した箱は狭くなった図の中に見えたまま', nr.left >= rc.left && nr.right <= rc.right && nr.top >= rc.top && nr.bottom <= rc.bottom, JSON.stringify(nr));
    const tx = body.querySelector('.dp-text');
    eq('テキストは文字のまま出す (HTML として読まない)', [tx && tx.textContent, body.querySelectorAll('b,img,script').length, window.__textRan], [n('txt').detail, 0, undefined]);
    eq('テキストは改行と字下げを残す', tx && getComputedStyle(tx).whiteSpace, 'pre-wrap');
    eq('URL は新しいタブで開くリンク (後ろの句読点は外し、対の閉じ括弧は残す)', tx && [...tx.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.target, a.rel, a.referrerPolicy]), [
      ['https://example.com/runbook?a=1&b=2', '_blank', 'noopener noreferrer', 'no-referrer'],
      ['https://en.wikipedia.org/wiki/Foo_(bar)', '_blank', 'noopener noreferrer', 'no-referrer'],
      ['http://example.org/x', '_blank', 'noopener noreferrer', 'no-referrer']]);
    eq('テキストの説明には枠も枠の注意書きも出さない', [dFrame(), document.getElementById('detailNote').hidden], [null, true]);
    const linkOf = s => [...detailTextEl(s).querySelectorAll('a')].map(a => a.getAttribute('href'));
    eq('URL の後ろの閉じ括弧は、URL の中の開き括弧と対になる分だけ残す',
      [linkOf('x http://a))).'), linkOf('(see http://x/a_(b)), ok'), linkOf('http://x/(a))'), linkOf('http://a' + ')'.repeat(3000)), linkOf('http:// と https://?x')],
      [['http://a'], ['http://x/a_(b)'], ['http://x/(a)'], ['http://a'], []]);
    eq('閉じるボタンに名前がある', document.getElementById('detailClose').getAttribute('aria-label'), '説明を閉じる (Esc)');

    document.getElementById('detailClose').click();
    eq('✕ で閉じる (選んだ箱はそのまま)', [dOpen(), sel], [false, { t: 'n', id: 'txt' }]);
    ok('閉じると図の幅が戻る', Math.abs(rectOf(cv).width - cvW0) < 1, `${cvW0} vs ${rectOf(cv).width}`);
    clickNode('txt');
    eq('もう一度押すと開く', dOpen(), true);
    blur(); key('Escape');
    eq('Esc で閉じる (選んだ箱はそのまま)', [dOpen(), sel], [false, { t: 'n', id: 'txt' }]);
    blur(); key('Escape');
    eq('次の Esc で今までどおり選択が外れる', sel, null);
    clickNode('txt');
    fresh(); press(emptyPoint());
    eq('図の空いた所を押すと閉じる', [dOpen(), sel], [false, null]);
    clickNode('plain');
    eq('説明の無い箱を押しても開かない', [dOpen(), sel], [false, { t: 'n', id: 'plain' }]);
    clickNode('blank');
    clickNode('fmtonly');
    eq('空白だけの説明・本文の無い箱も開かない', dOpen(), false);
    clickNode('txt'); clickNode('plain');
    eq('開いたまま説明の無い箱を押すと閉じる', [dOpen(), sel], [false, { t: 'n', id: 'plain' }]);
    clickNode('txt'); clickNode('html');
    eq('開いたまま別の説明つきの箱を押すと中身が替わる', [dOpen(), title.textContent, !!dFrame(), !!body.querySelector('.dp-text')], [true, 'HTML の説明', true, false]);
    fresh(); press(centerOf(document.querySelector('rect.ghead')));
    eq('グループを選ぶと閉じる', [dOpen(), sel && sel.t], [false, 'g']);
    esc(); esc();
    const c0 = nodeAtC('txt');
    dragTo(c0, { x: c0.x + 30, y: c0.y + 10 });
    eq('箱をドラッグしただけでは開かない', [dOpen(), sel], [false, { t: 'n', id: 'txt' }]);
    key('z', { ctrl: true });
    clickNode('txt');
    blur(); key('Delete');
    eq('開いた箱を消すと欄も閉じる', [dOpen(), !!n('txt')], [false, false]);
    key('z', { ctrl: true });
    eq('Ctrl+Z で箱は戻るが、欄は閉じたまま', [!!n('txt'), dOpen()], [true, false]);
    esc();

    // 4. HTML: one sandboxed frame with our CSP at the top of srcdoc
    clickNode('html');
    let f = dFrame();
    const htmlLoaded = frameLoaded(f);
    ok('HTML の説明は説明の欄の iframe に入る', !!f && f.parentElement === body && f.tagName === 'IFRAME');
    eq('iframe の sandbox は新しいタブを開く 2 つだけ (allow-scripts も allow-same-origin も無い)',
      f && [f.getAttribute('sandbox'), f.sandbox.length, f.sandbox.contains('allow-scripts'), f.sandbox.contains('allow-same-origin')], ['allow-popups allow-popups-to-escape-sandbox', 2, false, false]);
    eq('中身は srcdoc だけで渡し (src は無い)、referrer を送らない', f && [f.hasAttribute('src'), f.srcdoc.startsWith('<!doctype html>'), f.getAttribute('referrerpolicy')], [false, true, 'no-referrer']);
    eq('iframe に名前 (title) がある', f && f.title, 'HTML の説明 の説明 (HTML)');
    eq('枠の注意書きが出る', document.getElementById('detailNote').textContent, T('detailFrameNote'));
    const sd = f ? new DOMParser().parseFromString(f.srcdoc, 'text/html') : document;
    const head = [...sd.head.children];
    eq('srcdoc の head は charset、CSP の meta、referrer、style の順', head.map(e => e.localName + (e.getAttribute('http-equiv') ? ':' + e.getAttribute('http-equiv') : '')), ['meta', 'meta:Content-Security-Policy', 'meta', 'style']);
    eq('CSP は外から何も取らせない (画像とフォントは data: だけ、style は inline を許す、form-action・base-uri も none)',
      head[1] && head[1].getAttribute('content'), "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'");
    const $ = s => sd.querySelector(s);
    eq('http(s) のリンクは行き先を残し、新しいタブで開く (target は _blank に、opener も referrer も渡さず、ping は外す)',
      [$('#lnk')?.getAttribute('href'), $('#lnk')?.target, $('#lnk')?.rel, $('#lnk')?.hasAttribute('ping'), $('#lnk')?.hasAttribute('data-href')],
      ['https://example.com/doc', '_blank', 'noopener noreferrer', false, false]);
    eq('ページ内のリンクも外し、元の title は残す', [$('#lnk2')?.hasAttribute('href'), $('#lnk2')?.title], [false, '自分の題']);
    eq('SVG のリンクも外し、SVG の中の #参照は残す', [$('#svglnk')?.hasAttribute('href'), $('#svglnk')?.getAttribute('data-href'), $('#use1')?.getAttribute('href')], [false, 'https://example.com/svg', '#t']);
    eq('フォームの送り先を外す', [$('#frm')?.hasAttribute('action'), $('#btn')?.hasAttribute('formaction')], [false, false]);
    eq('data: の画像・inline の style・表はそのまま', [$('#dot')?.getAttribute('src') === GIF, $('p.lead')?.getAttribute('style'), $('td')?.textContent], [true, 'color:rgb(200, 0, 0)', '決済チーム']);
    eq('HTML の説明は枠の外 (このページ) に入らない', [document.getElementById('t'), document.getElementById('lnk')], [null, null]);
    await htmlLoaded;

    clickNode('evil');
    f = dFrame();
    const evilLoaded = frameLoaded(f);
    const ed = f ? new DOMParser().parseFromString(f.srcdoc, 'text/html') : document;
    eq('外へつなぐ・コードを動かす要素は枠に入れる前に抜く',
      ['script', 'noscript', 'template', 'iframe', 'object', 'embed', 'meta', 'link', 'base', 'set', 'animate'].map(t => ed.body.querySelectorAll(t).length), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    eq('head は自分の 4 つだけ', [...ed.head.children].map(e => e.localName), ['meta', 'meta', 'meta', 'style']);
    eq('どの要素にも送り先が残らない', ed.body.querySelectorAll('[ping],[action],[formaction],[http-equiv],[attributionsrc]').length, 0);
    eq('行き先が残るのは、新しいタブで開く http(s) のリンクだけ (SVG のリンクは外す)', [...ed.querySelectorAll('[href],[target]')].map(e => [e.localName, e.getAttribute('href'), e.target, e.rel]),
      [['a', 'http://anchor.probe.invalid/', '_blank', 'noopener noreferrer']]);
    eq('枠に渡す srcdoc は読み直しても変える所が無い', f ? tameDetailDoc(new DOMParser().parseFromString(f.srcdoc, 'text/html')) : -1, 0);
    const nb = new DOMParser().parseFromString('<!doctype html><html><head></head><body><svg><use id="u" href="&#160;#t"/><use id="u2" href=" #t"/>'
      + '<image id="i" href="&#12288;data:image/png;base64,AAAA"/></svg></body></html>', 'text/html');
    tameDetailDoc(nb);
    eq('NBSP・全角空白で始まる SVG の参照は外す (URL の解釈は C0 と空白しか削らない)',
      [nb.getElementById('u').hasAttribute('href'), nb.getElementById('u2').getAttribute('href'), nb.getElementById('i').hasAttribute('href')], [false, ' #t', false]);
    const fx = makeDetailFrame('<p>x</p><script>1<\/script>', { sandbox: ['allow-same-origin', 'allow-scripts'], scripts: true, allowScripts: true });
    eq('makeDetailFrame に何を渡しても sandbox は増えない (スクリプトを動かすのは見る人の許可だけ)', fx && [fx.getAttribute('sandbox'), fx.srcdoc.includes('<script')], ['allow-popups allow-popups-to-escape-sandbox', false]);
    eq('sandbox の値は 2 通りで、どちらにも allow-same-origin は無い', [DETAIL_SANDBOX, DETAIL_SANDBOX_SCRIPTS], [['allow-popups', 'allow-popups-to-escape-sandbox'], ['allow-popups', 'allow-popups-to-escape-sandbox', 'allow-scripts']]);
    // Each layer alone stops scripts; a frame with neither runs them, so this check can see a script run at all.
    const testFrames = [];
    const testFrame = (tag, sandbox, csp, extra = '') => {
      const t = document.createElement('iframe');
      if (sandbox !== null) t.setAttribute('sandbox', sandbox);
      t.srcdoc = '<!doctype html><html><head>' + (csp ? `<meta http-equiv="Content-Security-Policy" content="${csp}">` : '')
        + `</head><body><img src="${GIF}" onload="parent.postMessage('${tag}','*')">${extra}</body></html>`;
      const p = frameLoaded(t);
      document.body.appendChild(t);
      testFrames.push(t);
      return p;
    };
    await Promise.all([
      evilLoaded,
      testFrame('control-ran', null, null, '<img src="http://frame-control.invalid/c.png">'),
      testFrame('sandbox-ran', DETAIL_SANDBOX.join(' '), null),
      testFrame('csp-ran', null, DETAIL_CSP),
    ]);
    await sleep(500);
    ok('素の枠ではスクリプトが動く (この確かめ方でスクリプトが動いたかが分かる)', msgs.includes('control-ran'), msgs.join(', '));
    eq('sandbox だけでもスクリプトは動かない', msgs.includes('sandbox-ran'), false);
    eq('CSP だけでもスクリプトは動かない', msgs.includes('csp-ran'), false);
    eq('説明の枠では <script> も on* 属性も動かない', msgs.filter(m => m.startsWith('evil')), []);
    testFrames.forEach(t => t.remove());

    // 4b. Links and scripts in HTML descriptions. Scripts run only after the viewer presses "Run scripts"; the permission
    // is [diagram, SHA-256 of the text] in localStorage, never from the JSON. Every *.probe.invalid request that the
    // allowed scripts below try must stay blocked (test.sh reads the NetLog); *.residual.invalid shows what still passes.
    const sdOf = fr => new DOMParser().parseFromString(fr ? fr.srcdoc : '', 'text/html');
    const cspOf = fr => sdOf(fr).head.children[1]?.getAttribute('content');
    const bar = () => document.getElementById('detailScripts'), runBtn = () => document.getElementById('detailRun');
    const OK_KEY = 'pjpd/allowed-scripts', okList = () => JSON.parse(localStorage.getItem(OK_KEY) || '[]');
    const SB = 'allow-popups allow-popups-to-escape-sandbox', SB_RUN = SB + ' allow-scripts';
    const waitMsg = async (m, ms = 4000) => { for (let t = 0; t < ms && !msgs.includes(m); t += 100) await sleep(100); return msgs.includes(m); };
    // Run scripts takes a press only DETAIL_RUN_DELAY ms after the button (re)appeared, and not a double-click's 2nd click.
    const pressRun = async () => { await sleep(DETAIL_RUN_DELAY + 100); runBtn().click(); };
    // Opens a node, presses Run scripts (if asked) and resolves with the frame once it has loaded.
    const openRun = async (id, run) => {
      clickNode(id);
      if (run) await pressRun();
      const fr = dFrame();
      await frameLoaded(fr);
      return fr;
    };

    clickNode('links');
    f = dFrame();
    const ld = sdOf(f), la = id => { const a = ld.getElementById(id); return a && [a.getAttribute('href'), a.getAttribute('target'), a.getAttribute('rel')]; };
    eq('http(s)・mailto のリンク (area も) は行き先を残し、新しいタブで開く', ['l-https', 'l-http', 'l-mail', 'l-area'].map(la), [
      ['https://example.com/doc?q=1#h', '_blank', 'noopener noreferrer'], ['http://example.org/', '_blank', 'noopener noreferrer'],
      ['mailto:team@example.com?subject=hi', '_blank', 'noopener noreferrer'], ['https://example.com/area', '_blank', 'noopener noreferrer']]);
    eq('行き先は書き切った URL にし、target と rel は上書きし、referrerpolicy・download・ping は外す',
      [...la('l-up'), ...['referrerpolicy', 'download', 'ping'].map(k => ld.getElementById('l-up').hasAttribute(k))], ['https://example.com/A', '_blank', 'noopener noreferrer', false, false, false]);
    eq('相対・#・data:・file:・blob:・// で始まる行き先は外し、title に出す (この画面の URL で解かれるため)',
      ['l-rel', 'l-hash', 'l-data', 'l-file', 'l-blob', 'l-proto'].map(id => { const a = ld.getElementById(id); return [a.hasAttribute('href'), a.hasAttribute('target'), a.getAttribute('data-href') === a.title && a.title]; }),
      [[false, false, 'docs/a.html'], [false, false, '#top'], [false, false, 'data:text/html,hi'], [false, false, 'file:///etc/hosts'], [false, false, 'blob:https://example.com/x'], [false, false, '//example.com/p']]);
    eq('スクリプトの無い HTML にはボタンを出さず、sandbox にも allow-scripts は無い', [bar().hidden, f.getAttribute('sandbox'), document.getElementById('detailNote').textContent], [true, SB, T('detailFrameNote')]);
    eq('リンクの説明も、読み直して変える所が無い srcdoc で渡す', tameDetailDoc(sdOf(f)), 0);

    f = await openRun('run');
    let rd = sdOf(f);
    eq('スクリプトのある HTML の上にだけ「スクリプトを実行する」が出る', [bar().hidden, runBtn().textContent, bar().classList.contains('on'), textOf(document.getElementById('detailScriptsMsg'))],
      [false, 'スクリプトを実行する', false, T('detailScriptsOff')]);
    ok('ボタンの近くに残る危うさ (外へ送れる・偽の画面) の短い文がある', ['外へ送れ', '偽の画面'].every(w => textOf(document.getElementById('detailScriptsRisk')).includes(w)), textOf(document.getElementById('detailScriptsRisk')));
    eq('押す前: sandbox に allow-scripts は無く、CSP も今のまま (枠の csp 属性も同じ)', [f.getAttribute('sandbox'), cspOf(f), f.getAttribute('csp')], [SB, DETAIL_CSP, DETAIL_CSP]);
    eq('押す前: <script> は枠に入らず、javascript: のリンクは行き先を外す (大文字・空白・タブ入りも)',
      [rd.querySelectorAll('script,noscript').length, rd.getElementById('jsl').hasAttribute('href'), rd.getElementById('jsl').hasAttribute('target'), rd.getElementById('jsl2').hasAttribute('href')], [0, false, false, false]);
    await sleep(300);
    eq('押す前は <script> も on* 属性も動かない', [msgs.filter(m => m.startsWith('run-')), document.getElementById('state')], [[], null]);
    eq('押す前は許可が無い', okList(), []);
    esc(); esc();
    clickNode('run');
    runBtn().click();
    eq('ボタンが出た直後の押下では許可しない (1 回目のクリックで欄が開き、2 回目がボタンに当たる形)', [okList(), dFrame()?.getAttribute('sandbox')], [[], SB]);
    await sleep(DETAIL_RUN_DELAY + 100);
    runBtn().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 2 }));
    eq('ダブルクリックの 2 回目では、待った後でも許可しない', [okList(), dFrame()?.getAttribute('sandbox')], [[], SB]);
    runBtn().click();
    f = dFrame();
    let loaded = frameLoaded(f);
    eq('押すと sandbox に allow-scripts を足して枠を作り直す (allow-same-origin は付けない)', [f.getAttribute('sandbox'), f.sandbox.contains('allow-same-origin')], [SB_RUN, false]);
    eq('CSP は inline のスクリプトを許すだけで、ほかは今のまま (枠の csp 属性も同じにし、移った先のページにも求める)', [cspOf(f), f.getAttribute('csp')],
      ["default-src 'none'; script-src 'unsafe-inline'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'", DETAIL_CSP_SCRIPTS]);
    rd = sdOf(f);
    eq('押した後も、src の script・speculationrules・importmap・noscript は抜き、inline の script と data block を残す', [...rd.querySelectorAll('script,noscript')].map(e => e.id), ['s-inline', 's-data']);
    eq('押した後も javascript: のリンクは行き先を外し (sandbox の枠では許しても動かない)、http(s) のリンクは新しいタブのまま',
      [['jsl', 'jsl2', 'safe'].map(id => [rd.getElementById(id).hasAttribute('href'), rd.getElementById(id).getAttribute('target')]), rd.getElementById('safe').rel],
      [[[false, null], [false, null], [true, '_blank']], 'noopener noreferrer']);
    eq('押した後の srcdoc も、読み直して変える所が無い', tameDetailDoc(sdOf(f), true), 0);
    await loaded;
    ok('押すと動く (<script> と on* 属性)', await waitMsg('run-script') && await waitMsg('run-onload'), msgs.join(', '));
    eq('動いたスクリプトもこのページには触れない (枠の外に要素が増えない)', [document.getElementById('state'), document.getElementById('img1')], [null, null]);
    eq('ボタンは「スクリプトを止める」に替わり、帯と注意書きも替わる', [runBtn().textContent, bar().classList.contains('on'), textOf(document.getElementById('detailScriptsMsg')), document.getElementById('detailNote').textContent],
      ['スクリプトを止める', true, T('detailScriptsOn'), T('detailFrameNoteRun')]);
    const runHash = sha256Hex(n('run').detail);
    eq('許可はこのブラウザに [図の名前, 本文の SHA-256] で覚える', okList(), [['detail-test', runHash]]);
    const u16 = s => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[2 * i] = c & 255; b[2 * i + 1] = c >> 8; } return b; };
    const subtle = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u16(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
    const shaCases = ['', 'abc', 'a'.repeat(27), 'a'.repeat(28), 'a'.repeat(32), '説明 🎉 \u0000', 'a\ud800b', 'a\ufffdb', n('run').detail, n('evil').detail];
    eq('SHA-256 (UTF-16 の符号単位) は crypto.subtle と同じ値', shaCases.map(sha256Hex), await Promise.all(shaCases.map(subtle)));
    ok('対にならないサロゲートと U+FFFD だけが違う本文も、別の許可になる', sha256Hex('a\ud800b') !== sha256Hex('a\ufffdb') && sha256Hex('a\ud800b') !== sha256Hex('a\udbffb'));
    eq('許可は「JSON を出す」にも、このブラウザの図の保存にも入らない', [JSON.stringify(exportData()).includes(runHash), localStorage.getItem(KEY).includes(runHash)], [false, false]);
    ok('許可の置き場は、どんな id の図の保存とも重ならない', ![storageKeyFor({ id: 'allowed-scripts' }), storageKeyFor({ id: '/allowed-scripts' }), storageKeyFor({ title: 'allowed-scripts' })].includes(OK_KEY));
    esc(); esc();
    clickNode('run');
    eq('閉じて開き直しても許可は残る', [dFrame()?.getAttribute('sandbox'), runBtn().textContent], [SB_RUN, 'スクリプトを止める']);
    runBtn().click();
    eq('「スクリプトを止める」はすぐ効き、許可を消してスクリプトを止めた枠に戻す', [dFrame()?.getAttribute('sandbox'), okList(), runBtn().textContent], [SB, [], 'スクリプトを実行する']);
    await pressRun();
    localStorage.setItem(OK_KEY, '[]');
    runBtn().click();
    eq('ほかのタブで止めた後に古い表示の「スクリプトを止める」を押しても、許可は付け直さない', [okList(), dFrame()?.getAttribute('sandbox'), runBtn().textContent], [[], SB, 'スクリプトを実行する']);
    await pressRun();
    localStorage.removeItem(OK_KEY);
    window.dispatchEvent(new StorageEvent('storage', { key: OK_KEY }));
    eq('ほかのタブが許可を消すと (storage の知らせ)、開いている説明もすぐ止まる', [dFrame()?.getAttribute('sandbox'), runBtn().textContent], [SB, 'スクリプトを実行する']);
    await pressRun();
    localStorage.setItem(OK_KEY, JSON.stringify([['other-diagram', runHash], ...okList()]));
    const ta4 = panel.querySelector('textarea[data-f="detail"]'), runText = n('run').detail;
    ta4.focus(); typeIn(ta4, runText + ' ');
    eq('本文を変えると許可は消え (ほかの図の許可は残る)、スクリプトは止まる', [okList(), dFrame()?.getAttribute('sandbox'), runBtn().textContent], [[['other-diagram', runHash]], SB, 'スクリプトを実行する']);
    blur(); key('z', { ctrl: true });
    eq('Ctrl+Z で本文を戻しても許可は戻らない', [n('run').detail === runText, dOpen(), dFrame()?.getAttribute('sandbox'), okList().length], [true, true, SB, 1]);
    eq('ほかの図で許可した同じ本文は、この図では動かない', scriptsAllowed(runText), false);
    localStorage.setItem(OK_KEY, '{"detail-test":["' + runHash + '"]}');
    eq('壊れた許可の保存は無いものとして読む', [scriptsAllowed(runText), scriptPermissions()], [false, []]);
    localStorage.setItem(OK_KEY, JSON.stringify([['detail-test', runHash.toUpperCase()], ['detail-test'], 'x']));
    eq('形の違う許可は読まない', scriptsAllowed(runText), false);
    localStorage.removeItem(OK_KEY);
    saveScriptPermissions(Array.from({ length: SCRIPT_OK_MAX + 5 }, (_, i) => ['d' + i, runHash]));
    eq(`許可は新しい ${SCRIPT_OK_MAX} 件までにする`, [okList().length, okList()[0][0]], [SCRIPT_OK_MAX, 'd5']);
    localStorage.removeItem(OK_KEY);
    esc(); esc();

    // Allowed scripts still reach nothing: the evil description (its frames, links, meta… are taken out as before) and a
    // probe that tries fetch, XHR, WebSocket, images, CSS, fonts, scripts, workers, nested frames, <link>s, media, forms,
    // popups, WebTransport, speculation rules and pings at *.probe.invalid.
    f = await openRun('evil', true);
    const ed2 = sdOf(f);
    eq('許可しても、外へつなぐ要素は枠に入れる前に抜く', ['iframe', 'object', 'embed', 'meta', 'link', 'base', 'template', 'noscript', 'set', 'animate'].map(t => ed2.body.querySelectorAll(t).length), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    ok('許可すると、その説明の <script> も on* 属性も動く', await waitMsg('evil-script') && await waitMsg('evil-onload') && await waitMsg('evil-body'), msgs.join(', '));
    f = await openRun('runprobe', true);
    ok('外へつなごうとするスクリプトも動き終わる (外へ届いていないかは test.sh が NetLog で見る)', await waitMsg('runprobe-done'), msgs.join(', '));
    // What a running script can still reach, recorded in the NetLog (test.sh prints the *.residual.invalid hosts it saw).
    f = await openRun('resbg', true);
    ok('残る通り道を試すスクリプトも動く', await waitMsg('resbg-done'), msgs.join(', '));
    await openRun('resnav', true);
    await sleep(1200);
    localStorage.removeItem(OK_KEY);
    esc(); esc();

    // 5. Language and theme
    clickNode('html');
    setLang('en');
    eq('英語に替えると欄の文言も替わる', [document.getElementById('detailFmt').textContent, document.getElementById('detailClose').getAttribute('aria-label'), document.getElementById('detailNote').textContent, dFrame()?.title],
      ['HTML', 'Close description (Esc)', I18N.en.detailFrameNote, 'Description of HTML の説明 (HTML)']);
    setLang('ja');
    document.documentElement.dataset.theme = 'dark'; renderDetail();
    eq('暗い配色では枠の中も暗い色で描く', [dFrame()?.style.colorScheme, dFrame()?.srcdoc.includes('color-scheme:dark'), dFrame()?.srcdoc.includes('background:' + cssv('--panel'))], ['dark', true, true]);
    delete document.documentElement.dataset.theme; renderDetail();
    eq('明るい配色に戻すと枠も戻る', [dFrame()?.style.colorScheme, dFrame()?.srcdoc.includes('color-scheme:light')], ['light', true]);
    esc(); esc();

    // 6. Editing in the side panel
    clickNode('plain');
    const ta = panel.querySelector('textarea[data-f="detail"]'), fs = panel.querySelector('select[data-f="detailFormat"]'), show = panel.querySelector('[data-act="showDetail"]');
    ok('右の編集欄に形式の選択・本文の欄・「説明の欄で見る」がある', !!ta && !!fs && !!show);
    eq('説明の無い箱では「説明の欄で見る」を押せない', [show.disabled, fs.value, ta.value], [true, 'text', '']);
    ta.focus(); typeIn(ta, 'メモ書き https://example.com/x'); blur();
    eq('書くと箱に説明が入り、📄 が付く', [n('plain').detail, !!dMark('plain'), show.disabled, dOpen()], ['メモ書き https://example.com/x', true, false, false]);
    key('z', { ctrl: true });
    eq('書いた説明も Ctrl+Z で戻る', ['detail' in n('plain'), !!dMark('plain')], [false, false]);
    clickNode('plain');
    const ta2 = panel.querySelector('textarea[data-f="detail"]'), fs2 = panel.querySelector('select[data-f="detailFormat"]'), show2 = panel.querySelector('[data-act="showDetail"]');
    ta2.focus(); typeIn(ta2, 'メモ書き');
    show2.click();
    eq('「説明の欄で見る」で開く', [dOpen(), body.querySelector('.dp-text')?.textContent], [true, 'メモ書き']);
    typeIn(ta2, 'メモ書き 2');
    eq('書き直すと開いた欄もすぐ替わる', body.querySelector('.dp-text')?.textContent, 'メモ書き 2');
    typeIn(ta2, '<b id="typed">太字</b>');
    fs2.value = 'html'; fs2.dispatchEvent(new Event('change', { bubbles: true }));
    eq('形式を HTML にすると枠に替わり、本文の欄は等幅になる', [n('plain').detailFormat, !!dFrame(), ta2.classList.contains('mono'), document.getElementById('typed')], ['html', true, true, null]);
    fs2.value = 'text'; fs2.dispatchEvent(new Event('change', { bubbles: true }));
    eq('テキストに戻すと detailFormat を外し、枠も消える', ['detailFormat' in n('plain'), !!dFrame(), body.querySelector('.dp-text')?.textContent], [false, false, '<b id="typed">太字</b>']);
    typeIn(ta2, '');
    eq('本文を空にすると detail を外し、欄も閉じる', ['detail' in n('plain'), dOpen(), !!dMark('plain'), show2.disabled], [false, false, false, true]);
    blur(); esc(); esc();

    // 7. Export Diff names description changes without quoting them
    const dt0 = diffText();
    push();
    n('txt').detail += ' 追記'; delete n('html').detail; n('plain').detail = '新しい説明'; n('evil').detailFormat = 'text';
    const dt = diffText();
    ok('変更点に説明の足し・消し・書き換え・形式の変更が出る',
      dt.includes('**テキストの説明**: 説明を変えた') && dt.includes('**HTML の説明**: 説明を消した') && dt.includes('**説明なし**: 説明を足した')
        && dt.includes('**外へつなごうとする HTML**: 説明の形式 HTML→テキスト'), dt);
    eq('変更点に説明の本文は出さない', ['追記', '新しい説明', '赤い段落'].filter(s => dt.includes(s)), []);
    key('z', { ctrl: true });
    eq('説明を元に戻すと変更点の文も元どおり (説明の行は出ない)', [diffText() === dt0, dt0.includes('説明を') || dt0.includes('説明の形式')], [true, false]);

    // 8. The image export leaves descriptions out
    const svgText = imageSvg(S, contentBox(S));
    eq('画像の書き出しに 📄 の印も説明の本文も入れない', ['dmark', '📄', '赤い段落', '太字にならない', 'probe.invalid'].filter(s => svgText.includes(s)), []);
    ok('画像には箱の名前は入る', svgText.includes('HTML の説明') && svgText.includes('テキストの説明'));

    // 9. JSON round trip and saving
    const ex = exportData(), exN = id => ex.nodes.find(x => x.id === id);
    eq('「JSON を出す」に説明が入る (既定の text と空は出さない)',
      [exN('txt').detail === n('txt').detail, 'detailFormat' in exN('txt'), exN('html').detailFormat, 'detail' in exN('plain'), exN('fmtonly').detailFormat], [true, false, 'html', false, 'html']);
    const re = normalize(JSON.parse(JSON.stringify(ex)), KINDS);
    eq('出した JSON を読み直しても説明は同じ', re.nodes.map(x => [x.id, x.detail, x.detailFormat]), S.nodes.map(x => [x.id, x.detail, x.detailFormat]));
    eq('このブラウザの保存 (localStorage) にも説明が入る', JSON.parse(localStorage.getItem(KEY)).state.nodes.find(x => x.id === 'html').detail, n('html').detail);
    document.getElementById('bLoad').click();
    document.getElementById('mText').value = JSON.stringify({ ...ex, id: 'detail-reloaded' });
    document.getElementById('mOk').click();
    eq('出した JSON を「JSON を読む」で開き直しても説明が残る', [META.id, n('html').detail === ex.nodes.find(x => x.id === 'html').detail, !!dMark('html')], ['detail-reloaded', true, true]);
    clickNode('html');
    eq('開き直した図でも説明の欄が開く', [dOpen(), !!dFrame()], [true, true]);
    document.getElementById('bLoad').click();
    document.getElementById('mText').value = JSON.stringify({ id: 'other', nodes: [{ id: 'html', label: 'ほか', kind: 'service', x: 0, y: 0 }] });
    document.getElementById('mOk').click();
    eq('別の図を開くと説明の欄は閉じる', dOpen(), false);
    // The JSON cannot allow scripts: fields that say so are not part of a node and are dropped.
    const runText9 = ex.nodes.find(x => x.id === 'run').detail;
    document.getElementById('bLoad').click();
    document.getElementById('mText').value = JSON.stringify({ id: 'json-allows', allowScripts: true, scripts: 'allow', allowedScripts: [['json-allows', sha256Hex(runText9)]],
      nodes: [{ id: 'run', label: 'JSON が許すと書く', kind: 'service', x: 0, y: 0, detailFormat: 'html', detail: runText9,
        allowScripts: true, scripts: true, sandbox: 'allow-scripts allow-same-origin', allow: 'scripts' }] });
    document.getElementById('mOk').click();
    clickNode('run');
    eq('JSON の欄 (allowScripts など) では許可されない: ボタンが出て、スクリプトは止まったまま',
      [META.id, dOpen(), bar().hidden, runBtn().textContent, dFrame()?.getAttribute('sandbox'), okList()], ['json-allows', true, false, 'スクリプトを実行する', SB, []]);
    eq('許可を書いた欄は箱にも図にも残らない', [['allowScripts', 'scripts', 'sandbox', 'allow'].filter(k => k in n('run')), 'allowScripts' in exportData(), 'allowedScripts' in exportData()], [[], false, false]);
    esc(); esc();

    // 10. The sample in the page and the bundle of a built HTML equal examples/*.json; the e-commerce sample carries a text
    //     and an HTML description in both English and Japanese
    eq('ページに入っている見本 (webapp) は日英とも examples/webapp*.json と同じ',
      SAMPLES.filter(s => s.data).map(s => [
        s.id,
        JSON.stringify(canon(s.data.en)) === JSON.stringify(canon((window.__examples || {})[s.id])),
        JSON.stringify(canon(s.data.ja)) === JSON.stringify(canon((window.__examples || {})[s.id + '.ja'])),
      ]),
      [['webapp', true, true]]);
    eq('見本の一覧は examples/*.json の日英ペア (24 件) と一致する',
      SAMPLES.flatMap(s => [s.id, s.id + '.ja']).sort(),
      Object.keys(window.__examples || {}).sort());
    eq('作った HTML には examples/*.json が全部そのまま、ファイル名のバイト順に入る', Object.keys(BUNDLED || {}).map(k => [k, JSON.stringify(BUNDLED[k]) === JSON.stringify((window.__examples || {})[k])]),
      Object.keys(window.__examples || {}).map(k => k + '.json').sort().map(f => [f.slice(0, -5), true]));
    for (const ecKey of ['ecommerce-layers', 'ecommerce-layers.ja']) {
      const ec = window.__examples[ecKey].nodes, ecN = id => ec.find(x => x.id === id);
      eq(`${ecKey}: EC の見本にテキストと HTML の説明がある`, [ecN('gw').detailFormat, !!ecN('gw').detail, ecN('order').detailFormat, !!ecN('order').detail], ['text', true, 'html', true]);
      eq(`${ecKey}: 見本の HTML の説明もそのまま枠に入る (抜く物が無い)`, tameDetailDoc(new DOMParser().parseFromString(`<!doctype html><html><head>${detailHead()}</head><body>${ecN('order').detail}</body></html>`, 'text/html')), 0);
      const pay = ecN('pay');
      eq(`${ecKey}: EC の見本に、スクリプトを使う HTML の説明が 1 つある (Payment API)`, [pay.detailFormat, ec.filter(x => x.detailFormat === 'html' && detailHasScripts(x.detail)).map(x => x.id)], ['html', ['pay']]);
      eq(`${ecKey}: 見本のスクリプトの説明も、許したときはそのまま枠に入る (抜く物が無い)`,
        tameDetailDoc(new DOMParser().parseFromString(`<!doctype html><html><head>${detailHead(true)}</head><body>${pay.detail}</body></html>`, 'text/html'), true), 0);
      eq(`${ecKey}: 見本の HTML の説明のリンクは、新しいタブで開く形で書いてある`, [...new DOMParser().parseFromString(ecN('order').detail + pay.detail, 'text/html').querySelectorAll('a')].map(a => [a.target, a.rel]),
        [['_blank', 'noopener noreferrer'], ['_blank', 'noopener noreferrer']]);
    }

    // 11. Where localStorage is blocked, a permission lasts while the page is open (the diagram is json-allows from 9)
    const st = Storage.prototype, saved = [st.getItem, st.setItem, st.removeItem];
    st.getItem = st.setItem = st.removeItem = () => { throw new DOMException('blocked', 'SecurityError'); };
    try {
      clickNode('run');
      await pressRun();
      eq('localStorage が使えなくても、押せばこのページを開いている間はスクリプトが動く', [dFrame()?.getAttribute('sandbox'), runBtn().textContent], [SB_RUN, 'スクリプトを止める']);
      runBtn().click();
      eq('取り消しも効く', [dFrame()?.getAttribute('sandbox'), runBtn().textContent], [SB, 'スクリプトを実行する']);
    } finally {
      [st.getItem, st.setItem, st.removeItem] = saved;
    }
    esc(); esc();
  }

  // Phone width (500px window pinned to 375px): the description panel covers the canvas row instead of adding a column.
  function detailPhone() {
    document.documentElement.style.width = '375px';
    window.dispatchEvent(new Event('resize'));
    fit();
    const sticksOut = () => [...document.querySelectorAll('#app > *, #detailPanel *')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).width > 0 && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    eq('Pinned to a phone width', Math.round(viewW()), 375);
    const wrap = rectOf(document.getElementById('canvasWrap'));
    clickNode('html');
    const rp = rectOf(dPanel());
    eq('Phone: a click opens the description panel', dOpen(), true);
    ok('Phone: the panel covers the canvas area (no third column)',
      Math.abs(rp.left - wrap.left) < 1 && Math.abs(rp.right - wrap.right) < 1 && Math.abs(rp.top - wrap.top) < 1 && Math.abs(rp.bottom - wrap.bottom) < 1,
      JSON.stringify({ wrap, rp }));
    ok('Phone: the panel is drawn above the canvas', dPanel().contains(document.elementFromPoint(rp.left + rp.width / 2, rp.top + rp.height / 2)));
    ok('Phone: the side panel stays below', rectOf(panel).top >= rp.bottom - 0.5, JSON.stringify(rectOf(panel)));
    ok('Phone: the close button is on screen', inView(document.getElementById('detailClose')) && shown(document.getElementById('detailClose')));
    eq('Phone: nothing sticks out to the right', sticksOut(), []);
    document.getElementById('detailClose').click();
    eq('Phone: ✕ closes the panel and the canvas shows again', [dOpen(), document.elementFromPoint(wrap.left + wrap.width / 2, wrap.top + 5)?.closest('#canvasWrap') !== null], [false, true]);
    clickNode('run');
    const runB = document.getElementById('detailRun');
    ok('Phone: the Run scripts bar and its button are on screen', !document.getElementById('detailScripts').hidden && inView(runB) && shown(runB));
    eq('Phone: with the bar, nothing sticks out to the right', sticksOut(), []);
    document.getElementById('detailClose').click();
    document.documentElement.style.width = '';
  }

  // ---- Steps (top-level "steps": walk through the diagram one step at a time) ----
  // steps, stepsHash and stepsPhone run on scripts/fixtures/steps.json built into an HTML file: 4 steps over web / api / db
  // boxes, 2 layers (read: cache, write: db), a text description on api, a tuple edge (e0) and a box in no step (extra).
  const WANT_STEPS = [
    { id: 's1', title: 'ページを開く', text: '1 行目\n  2 行目 https://example.com/runbook', nodes: ['user'], edges: ['e0'] },
    { id: 's2', title: 'API を呼ぶ', text: 'web から api へ', nodes: [], edges: ['e-api'] },
    { id: 's3', title: '', text: '', nodes: ['db'], edges: ['e-db'] },
    { id: 's4', title: 'まとめ', text: '箱も線も無い手順', nodes: [], edges: [] }];
  const sBar = () => document.getElementById('stepBar');
  const sBtn = id => document.getElementById(id);
  const svOf = g => g.classList.contains('sv-cur') ? 'cur' : g.classList.contains('sv-past') ? 'past' : g.classList.contains('sv-dim') ? 'dim' : '';
  // The step state of every node, edge and group on the canvas: 'cur', 'past', 'dim' or '' (none).
  const stepStates = () => ({
    n: Object.fromEntries([...document.querySelectorAll('#cv g.node')].map(g => [g.dataset.n, svOf(g)])),
    e: Object.fromEntries([...document.querySelectorAll('#cv g.edge')].map(g => [g.dataset.e, svOf(g)])),
    g: Object.fromEntries([...document.querySelectorAll('#cv g.grp')].map(g => [g.querySelector('[data-g]').dataset.g, svOf(g)])),
  });
  const svCount = () => document.querySelectorAll('#cv .sv-cur, #cv .sv-past, #cv .sv-dim, #cv .sv-hl').length;
  const toStep = k => { const r = sBtn('stepRange'); r.value = String(k); r.dispatchEvent(new Event('input', { bubbles: true })); };
  const setMode = m => sBtn('stepBar').querySelector(`[data-sm="${m}"]`).click();

  async function steps() {
    setLang('ja');
    const title = document.getElementById('detailTitle'), fmt = document.getElementById('detailFmt'), body = document.getElementById('detailBody');
    const note = document.getElementById('detailNote'), tx = () => body.querySelector('.dp-text');
    const prev = sBtn('stepPrev'), next = sBtn('stepNext'), range = sBtn('stepRange'), textBtn = sBtn('stepTextBtn');
    const count = () => textOf(sBtn('stepCount')), name = () => textOf(sBtn('stepName'));

    // 1. JSON: reading and checking "steps"
    eq('手順: steps を id・title・text・nodes・edges の形で読む (nodes の重なりは 1 つに、id の無い線は e0)', INITIAL.steps, WANT_STEPS);
    const base = { nodes: [{ id: 'a', kind: 'service' }, { id: 'b', kind: 'service' }], edges: [['a', 'b'], { id: 'ab', from: 'a', to: 'b' }] };
    const withSteps = st => normalize({ ...clone(base), steps: st }, KINDS);
    eq('steps の無い図と空の steps は正規化の形を変えない (steps の鍵を足さない)', ['steps' in normalize(clone(base), KINDS), 'steps' in withSteps([])], [false, false]);
    throwsWith('steps が配列でないと誤り', () => withSteps({ id: 's' }), 'steps (手順) は配列');
    throwsWith('手順がオブジェクトでないと誤り', () => withSteps(['s1']), '手順の 1 番目は');
    throwsWith('手順の id の欠けは誤り', () => withSteps([{ title: 'x' }]), 'steps (手順) の 1 番目に id がありません');
    throwsWith('手順の id の重なりは誤り', () => withSteps([{ id: 's' }, { id: 's' }]), 'steps (手順) の id 「s」が重なっています');
    throwsWith('文字列でない title は誤り', () => withSteps([{ id: 's', title: 1 }]), '手順「s」の title は文字列');
    throwsWith('文字列でない text は誤り', () => withSteps([{ id: 's', text: ['a'] }]), '手順「s」の text は文字列');
    throwsWith('配列でない nodes は誤り', () => withSteps([{ id: 's', nodes: 'a' }]), '手順「s」の nodes は配列');
    throwsWith('配列でない edges は誤り', () => withSteps([{ id: 's', edges: 'ab' }]), '手順「s」の edges は配列');
    throwsWith('知らない箱は誤り', () => withSteps([{ id: 's', nodes: ['zz'] }]), '手順「s」の nodes の「zz」は nodes にありません');
    throwsWith('知らない線は誤り (id の無い線の呼び方も添える)', () => withSteps([{ id: 's', edges: ['zz'] }]), '手順「s」の edges の「zz」は edges にありません (id の無い線は e0, e1, … です)');
    throwsWith('箱の id を線として指すのも誤り', () => withSteps([{ id: 's', edges: ['a'] }]), '「a」は edges にありません');
    eq('id の無い線は e0, e1, … で指せる', withSteps([{ id: 's', edges: ['e0', 'ab'] }]).steps[0].edges, ['e0', 'ab']);

    // 2. The step bar, at the start: the whole diagram (0)
    eq('手順のある図では手順のバーが出る', sBar().hidden, false);
    eq('最初は全体 (0): 0 / 4、全体の名前、◀ は押せず ▶ は押せる、つまみは 0〜4 の 0',
      [count(), name(), prev.disabled, next.disabled, range.min, range.max, range.value], ['0 / 4', '全体 (→ で手順 1 へ)', true, false, '0', '4', '0']);
    eq('全体では強弱を付けず、手順の欄も開かない', [svCount(), dOpen()], [0, false]);

    // 3. Moving through the steps: buttons, keys, slider; cumulative and current-only highlighting
    const outOfView = () => { const c = rectOf(cv); return S.nodes.filter(n => { const r = rectOf(document.querySelector(`[data-n="${n.id}"] rect.body`)); return r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1; }).map(n => n.id); };
    eq('最初は図の全体が見えている', outOfView(), []);
    next.click();
    eq('▶ で手順 1: 数と名前が替わり、◀ が押せる', [count(), name(), prev.disabled, range.value], ['1 / 4', 'ページを開く', false, '1']);
    eq('手順の本文が図の横に開いて図が狭くなっても、全体が見えていた図は全体が見えたまま (合わせ直す)', outOfView(), []);
    eq('手順 1: 手順の箱と線 (線の両端の箱も) を強め、ほかを薄くする。強めた箱の無いグループも薄くする', stepStates(), {
      n: { user: 'cur', web: 'cur', api: 'dim', db: 'dim', cache: 'dim', extra: 'dim' },
      e: { e0: 'cur', 'e-api': 'dim', 'e-db': 'dim', 'e-cache': 'dim', 'e-ext': 'dim' },
      g: { 'g-app': '', 'g-data': 'dim' } });
    eq('今の手順の箱と線にだけ、下に強めの印 (sv-hl) を敷く', [document.querySelectorAll('#cv g.node .sv-hl').length, document.querySelectorAll('#cv g.edge .sv-hl').length], [2, 1]);
    ok('薄くした物は不透明度を下げ、強めた物は下げない', +getComputedStyle(document.querySelector('[data-n="api"]')).opacity < 0.5 && +getComputedStyle(document.querySelector('[data-n="web"]')).opacity === 1,
      [getComputedStyle(document.querySelector('[data-n="api"]')).opacity, getComputedStyle(document.querySelector('[data-n="web"]')).opacity].join(' / '));
    key('ArrowRight');
    eq('→ で手順 2 (積み上げ): 前の手順の物は薄くせず、今の手順の物を強める', stepStates(), {
      n: { user: 'past', web: 'cur', api: 'cur', db: 'dim', cache: 'dim', extra: 'dim' },
      e: { e0: 'past', 'e-api': 'cur', 'e-db': 'dim', 'e-cache': 'dim', 'e-ext': 'dim' },
      g: { 'g-app': '', 'g-data': 'dim' } });
    eq('積み上げの前の手順の物は、不透明度も印も今までどおり', [getComputedStyle(document.querySelector('[data-n="user"]')).opacity, !!document.querySelector('[data-n="user"] .sv-hl')], ['1', false]);
    setMode('cur');
    eq('「今だけ」では前の手順の物も薄くする', stepStates(), {
      n: { user: 'dim', web: 'cur', api: 'cur', db: 'dim', cache: 'dim', extra: 'dim' },
      e: { e0: 'dim', 'e-api': 'cur', 'e-db': 'dim', 'e-cache': 'dim', 'e-ext': 'dim' },
      g: { 'g-app': '', 'g-data': 'dim' } });
    eq('押した強め方のボタンが on になり、この図の表示としてこのブラウザに覚える',
      [[...sBar().querySelectorAll('[data-sm]')].map(b => b.classList.contains('on')), JSON.parse(localStorage.getItem(VIEW_KEY)).stepMode], [[false, true], 'cur']);
    setMode('cum');
    toStep(3);
    eq('つまみで手順 3 へ (題の無い手順は「手順 3」)。最後の 1 つ前なので ▶ はまだ押せる', [count(), name(), next.disabled], ['3 / 4', '手順 3', false]);
    eq('手順 3 (積み上げ)', stepStates(), {
      n: { user: 'past', web: 'past', api: 'cur', db: 'cur', cache: 'dim', extra: 'dim' },
      e: { e0: 'past', 'e-api': 'past', 'e-db': 'cur', 'e-cache': 'dim', 'e-ext': 'dim' },
      g: { 'g-app': '', 'g-data': '' } });
    key('ArrowRight');
    eq('箱も線も無い手順 4 (積み上げ): 1〜3 の物はそのまま、ほかを薄くする', stepStates(), {
      n: { user: 'past', web: 'past', api: 'past', db: 'past', cache: 'dim', extra: 'dim' },
      e: { e0: 'past', 'e-api': 'past', 'e-db': 'past', 'e-cache': 'dim', 'e-ext': 'dim' },
      g: { 'g-app': '', 'g-data': '' } });
    setMode('cur');
    eq('箱も線も無い手順 4 (今だけ): 図を薄くしない', svCount(), 0);
    setMode('cum');
    key('ArrowRight');
    eq('最後の手順では ▶ が押せず、→ でも進まない', [next.disabled, count()], [true, '4 / 4']);
    toStep(3); next.focus(); next.click();
    eq('押していた ▶ が押せなくなったら、フォーカスはつまみに移る (キーボードで続けられる)', [count(), document.activeElement === range], ['4 / 4', true]);
    blur();
    prev.click(); key('ArrowLeft'); key('ArrowLeft'); key('ArrowLeft');
    eq('◀ と ← で戻り、0 で全体に戻る (強弱も欄も消える)', [count(), prev.disabled, svCount(), dOpen()], ['0 / 4', true, 0, false]);
    key('ArrowLeft');
    eq('全体で ← を押しても何もしない', count(), '0 / 4');
    key('ArrowRight', { ctrl: true });
    eq('Ctrl と一緒の → では送らない', count(), '0 / 4');
    press(nodeAtC('web'));
    panel.querySelector('[data-f=label]').focus();
    key('ArrowRight');
    eq('入力欄にいるときの → は字を動かすだけで、手順は送らない', count(), '0 / 4');
    blur(); esc();
    openImage(); key('ArrowRight');
    eq('窓 (画像を出す など) が開いている間は送らない', count(), '0 / 4');
    closeImage();

    // 4. The text of a step in the description panel, and the node descriptions
    key('ArrowRight');
    eq('手順に入ると、題と本文を説明の欄に文字で出す', [dOpen(), textOf(title), textOf(fmt), tx() && tx().textContent, !!dFrame()],
      [true, 'ページを開く', '手順 1 / 4', '1 行目\n  2 行目 https://example.com/runbook', false]);
    eq('本文の URL は新しいタブで開くリンク', tx() && [...tx().querySelectorAll('a')].map(a => [a.getAttribute('href'), a.target, a.rel]), [['https://example.com/runbook', '_blank', 'noopener noreferrer']]);
    eq('閉じるボタンは手順の本文を閉じる名前、注意書きは出さない', [sBtn('detailClose').getAttribute('aria-label'), note.hidden], ['手順の本文を閉じる', true]);
    key('ArrowRight');
    clickNode('api');
    eq('説明のある箱を押すと、欄は箱の説明に替わる', [textOf(title), textOf(fmt), tx() && tx().textContent], ['api', 'テキスト', 'api の説明です。']);
    blur(); key('Escape');
    eq('Esc で箱の説明を閉じると手順の本文に戻る (選んだ箱はそのまま)', [dOpen(), textOf(title), sel], [true, 'API を呼ぶ', { t: 'n', id: 'api' }]);
    clickNode('api');
    key('ArrowRight');
    eq('箱の説明を開いたまま手順を送ると、次の手順の本文に替わる (本文の無い手順はそう書く)', [count(), textOf(title), tx() && tx().textContent], ['3 / 4', '手順 3', 'この手順に本文はありません。']);
    const texts = S.steps.map(s => s.text);
    S.steps[0].text = '長い本文\n'.repeat(300);
    S.steps[1].text = 'もう 1 つの長い本文\n'.repeat(300);
    toStep(1);
    body.scrollTop = 800;
    const scrolled = body.scrollTop;
    toStep(2);
    eq('本文を下まで読んでから手順を送ると、次の本文は頭から出す', [scrolled > 0, body.scrollTop], [true, 0]);
    S.steps.forEach((s, i) => { s.text = texts[i]; });
    toStep(3);
    fresh(); press(emptyPoint());
    eq('図の空いた所を押しても手順の本文は閉じない (選択は外れる)', [dOpen(), sel], [true, null]);
    press(nodeAtC('web'));
    blur(); key('Escape');
    eq('Esc は手順の本文を閉じず、今までどおり選択を外す', [dOpen(), sel, textBtn.getAttribute('aria-pressed')], [true, null, 'true']);
    sBtn('detailClose').click();
    eq('✕ で手順の本文を閉じると欄が閉じ、「本文」が外れる (手順はそのまま)', [dOpen(), textBtn.getAttribute('aria-pressed'), count()], [false, 'false', '3 / 4']);
    key('ArrowRight');
    eq('閉じた後は手順を送っても欄は閉じたまま', [count(), dOpen()], ['4 / 4', false]);
    textBtn.click();
    eq('「本文」で欄を開き直す', [dOpen(), textOf(title), textBtn.getAttribute('aria-pressed')], [true, 'まとめ', 'true']);
    textBtn.click();
    eq('「本文」をもう一度押すと閉じる', [dOpen(), textBtn.getAttribute('aria-pressed')], [false, 'false']);
    textBtn.click();
    toStep(0);
    eq('全体では「本文」を押せない', textBtn.disabled, true);

    // 5. Faded boxes can still be selected and moved; a selected box and its edges are not faded
    toStep(1); esc();
    press(nodeAtC('extra'));
    eq('薄くした箱も押して選べ、選んでいる間は箱もつながる線も薄くしない', [sel, stepStates().n.extra, stepStates().e['e-ext']], [{ t: 'n', id: 'extra' }, '', '']);
    const x0 = nodeById('extra').x, c0 = nodeAtC('extra');
    fresh(); dragTo(c0, { x: c0.x + 40, y: c0.y + 10 });
    ok('薄くした箱もドラッグで動かせる', nodeById('extra').x !== x0, `${x0} → ${nodeById('extra').x}`);
    key('z', { ctrl: true });
    esc();
    eq('選択を外すとまた薄くなる', stepStates().n.extra, 'dim');
    fresh(); press(centerOf(document.querySelector('rect.ghead[data-g="g-data"]')));
    eq('選んだグループも薄くしない', [sel, stepStates().g['g-data']], [{ t: 'g', id: 'g-data' }, '']);
    esc();

    // 6. Layers decide what is shown; steps only highlight and fade what the layers show
    soloLayer('read');
    eq('レイヤーの端点 (lv-context) の箱も、手順に無ければ薄くする', [stepStates().n.api, getComputedStyle(document.querySelector('[data-n="api"]')).opacity], ['dim', '0.2']);
    toStep(3);
    eq('レイヤーで薄い物はレイヤーの薄さのまま (sv-* を付けない)、見えている物の中で手順が強弱を付ける', [stepStates().n, stepStates().e], [
      { user: '', web: '', api: 'cur', db: '', cache: 'dim', extra: '' },
      { e0: '', 'e-api': '', 'e-db': '', 'e-cache': 'dim', 'e-ext': '' }]);
    eq('レイヤーの印 (lv-dim・lv-context) は今までどおり', ['db', 'api'].map(id => [...document.querySelector(`[data-n="${id}"]`).classList].filter(c => c.startsWith('lv-'))), [['lv-dim'], ['lv-context']]);
    eq('欄の下に、この手順の物のうちレイヤーで見えていない数を出す', [note.hidden, textOf(note)], [false, 'この手順の箱・線のうち 2 個は、レイヤーの絞り込みで薄くしているか隠しています。']);
    document.querySelector('#layerBar [data-hm="hide"]').click();
    eq('レイヤーで隠した物は手順でも隠れたまま', [document.querySelector('[data-n="db"]'), document.querySelector('[data-e="e-db"]'), stepStates().n.api], [null, null, 'cur']);
    document.querySelector('#layerBar [data-hm="dim"]').click();
    setAllLayers();
    eq('レイヤーを全部に戻すと注意書きも消える', note.hidden, true);

    // 7. Deleting boxes and lines takes them out of the steps (Ctrl+Z brings them back); Export Diff names step changes
    esc();
    press(nodeAtC('db')); blur(); key('Delete');
    eq('箱を消すと、手順からもその箱とつながる線を外す', [S.steps[2].nodes, S.steps[2].edges, !!nodeById('db')], [[], [], false]);
    const dt = diffText();
    ok('変更点に手順の変わりを出す', dt.includes('### 手順\n- s3: 箱を外した: database、線を外した: api → database (SQL)'), dt);
    key('z', { ctrl: true });
    eq('Ctrl+Z で箱も手順の中も戻る', [!!nodeById('db'), S.steps[2].nodes, S.steps[2].edges], [true, ['db'], ['e-db']]);
    eq('元に戻すと変更点に手順の節は出ない', diffText().includes('### 手順'), false);
    sel = { t: 'e', id: 'e-api' }; renderAll(); blur(); key('Delete');
    eq('線を消すと手順からも外す', S.steps[1].edges, []);
    ok('変更点に線を外したと出す (題のある手順は題と id)', diffText().includes('- API を呼ぶ (s2): 線を外した: web → api (REST)'), diffText());
    key('z', { ctrl: true });
    eq('線の削除も Ctrl+Z で手順ごと戻る', S.steps[1].edges, ['e-api']);

    // 8. Saving, Export JSON, Load JSON
    const ex = exportData();
    eq('「JSON を出す」の最後に steps が入る', [Object.keys(ex).pop(), ex.steps], ['steps', WANT_STEPS]);
    eq('出した JSON を読み直しても手順は同じ', normalize(JSON.parse(JSON.stringify(ex)), KINDS).steps, WANT_STEPS);
    eq('このブラウザの保存 (localStorage) にも手順が入る', JSON.parse(localStorage.getItem(KEY)).state.steps, WANT_STEPS);

    // 9. Export Image draws the step highlighting as shown; at the whole diagram there is none
    toStep(2); setMode('cur');
    openImage();
    const idoc = new DOMParser().parseFromString(imgCur.svg, 'image/svg+xml');
    const imgSv = sel2 => [...idoc.querySelectorAll(sel2)].map(g => [g.getAttribute('data-n') || g.getAttribute('data-e'), svOf(g), g.getAttribute('opacity')]);
    eq('「画像を出す」も今の手順の強弱で描く (今の物は印つき、ほかは薄く)', [imgSv('g.node'), imgSv('g.edge'), idoc.querySelectorAll('.sv-hl').length], [
      [['user', 'dim', '0.2'], ['web', 'cur', null], ['api', 'cur', null], ['db', 'dim', '0.2'], ['cache', 'dim', '0.2'], ['extra', 'dim', '0.2']],
      [['e0', 'dim', '0.2'], ['e-api', 'cur', null], ['e-db', 'dim', '0.2'], ['e-cache', 'dim', '0.2'], ['e-ext', 'dim', '0.2']], 3]);
    eq('画像の SVG は XML として読め、CSS 変数を使わない', [idoc.querySelector('parsererror'), imgCur.svg.includes('var(')], [null, false]);
    ok('「画像を出す」の情報欄に今の手順が出る', textOf(sBtn('imgInfo')).includes('手順: 2 / 4「API を呼ぶ」(今だけ)'), textOf(sBtn('imgInfo')));
    closeImage();
    setMode('cum'); toStep(0);
    openImage();
    eq('全体の画像には手順の強弱を入れない', [imgCur.svg.includes('sv-'), textOf(sBtn('imgInfo')).includes('手順:')], [false, false]);
    closeImage();

    // 10. Language
    toStep(2);
    setLang('en');
    eq('English: the bar and the panel follow the language', [textOf(sBtn('stepBarTitle')), count(), name(), textOf(fmt), sBtn('stepNext').getAttribute('aria-label')],
      ['Steps:', '2 / 4', 'API を呼ぶ', 'Step 2 / 4', 'Next step (→)']);
    setLang('ja');

    // 11. Bringing the current step into view
    view.x = nodeById('db').x + 4000; applyView();
    toStep(3);
    const rd = rectOf(document.querySelector('[data-n="db"] rect.body')), rc = rectOf(cv);
    ok('手順を送ると、今の手順の箱が見えるように図を寄せる', rd.left >= rc.left && rd.right <= rc.right && rd.top >= rc.top && rd.bottom <= rc.bottom, JSON.stringify({ rd, rc }));

    // 12. Reloading and replacing
    document.getElementById('bLoad').click();
    document.getElementById('mText').value = JSON.stringify({ ...ex, id: 'steps-reloaded' });
    document.getElementById('mOk').click();
    eq('出した JSON を「JSON を読む」で開き直しても手順が残り、位置は全体から', [META.id, S.steps.length, count(), sBar().hidden], ['steps-reloaded', 4, '0 / 4', false]);
    toStep(2);
    document.getElementById('bLoad').click();
    document.querySelector('input[name="loadMode"][value="replace"]').checked = true;
    document.getElementById('mText').value = JSON.stringify({ ...ex, steps: [...ex.steps, { id: 's5', title: '足した手順' }] });
    document.getElementById('mOk').click();
    eq('「現在の図を上書き」で手順のある JSON を読むと、その手順になり、位置は全体から', [META.id, S.steps.length, count(), dOpen()], ['steps-reloaded', 5, '0 / 5', false]);
    toStep(5);
    blur(); key('z', { ctrl: true });
    eq('Ctrl+Z で手順が 4 つに戻ると、位置を最後の手順に寄せ、図もその手順で描く', [count(), svCount() > 0], ['4 / 4', true]);
    toStep(2);
    document.getElementById('bLoad').click();
    document.querySelector('input[name="loadMode"][value="replace"]').checked = true;
    document.getElementById('mText').value = JSON.stringify({ nodes: [{ id: 'x', kind: 'service', x: 0, y: 0 }] });
    document.getElementById('mOk').click();
    eq('「現在の図を上書き」で steps の無い JSON を読むと手順のバーが消え、→ も効かない', [sBar().hidden, 'steps' in S, (key('ArrowRight'), svCount())], [true, false, 0]);
    blur(); key('z', { ctrl: true });
    eq('Ctrl+Z で手順も戻る (位置は全体から)', [sBar().hidden, S.steps.length, count()], [false, 4, '0 / 4']);
  }

  // The fixture opened with ?lang=ja#step=2, then other fragments in the same tab (#step=…, #load=…&step=…, #file=…&step=…).
  async function stepsHash() {
    await hashLoad;
    const title = () => textOf(document.getElementById('detailTitle')), count = () => textOf(sBtn('stepCount'));
    eq('#step=2 で手順 2 を開き、本文も出す (fragment は消す)', [count(), dOpen(), title(), hashGone(), location.search], ['2 / 4', true, 'API を呼ぶ', true, '?lang=ja']);
    eq('エラーは出ない', errDlg().open, false);
    await navHash('#step=0');
    eq('#step=0 は全体', [count(), dOpen(), errDlg().open], ['0 / 4', false, false]);
    await navHash('#step=4');
    eq('#step=4 は最後の手順', count(), '4 / 4');
    openImage();
    await navHash('#step=3');
    ok('「画像を出す」の窓を開いたまま #step= が来ると、見本と情報欄もその手順で描き直す',
      textOf(sBtn('imgInfo')).includes('手順: 3 / 4') && imgCur.svg.includes('sv-cur'), textOf(sBtn('imgInfo')));
    closeImage();
    await navHash('#step=4');
    await navHash('#step=5');
    const e1 = takeError() || '';
    ok('手順の数を超える #step= はエラーで知らせる (0 から手順の数までと書く)', e1.includes('#step=') && e1.includes('「5」') && e1.includes('0') && e1.includes('4'), e1);
    eq('使えない #step= では位置を変えない', count(), '4 / 4');
    for (const bad of ['x1', '-1', '1.5', '']) {
      await navHash('#step=' + bad);
      const e = takeError() || '';
      ok(`数でない #step=${bad} もエラー`, e.includes(`「${bad}」`), e);
    }
    const doc = { ...clone(DATA), id: 'steps-url' };
    await navHash('#load=' + plainPayload(doc) + '&step=3');
    eq('#load=…&step=3 は受け取った図を手順 3 で開く', [META.id, count(), hashGone(), errDlg().open], ['steps-url', '3 / 4', true, false]);
    await navHash('#step=1&load=' + plainPayload({ ...doc, id: 'steps-url-2' }));
    eq('step を先に書いても同じ', [META.id, count()], ['steps-url-2', '1 / 4']);
    // Saved edits of the same id that differ from the received diagram stay on screen behind the notice: the step belongs to
    // the received diagram, so it waits for the choice (no error about the edits on screen).
    const notice = document.getElementById('notice');
    const saved = st => JSON.stringify({ v: 2, base: 'deadbeef', state: { groups: [], edges: [], layers: [],
      nodes: [{ id: 'old', label: 'old edit', sub: '', kind: 'service', x: 0, y: 0, w: 170, h: 60, status: 'new', note: '' }], ...(st ? { steps: st } : {}) } });
    const oneStep = [{ id: 'only', title: '1 つだけ', text: '', nodes: ['old'], edges: [] }];
    localStorage.setItem('pjpd:steps-saved', saved(null));
    await navHash('#load=' + plainPayload({ ...doc, id: 'steps-saved' }) + '&step=2');
    eq('同じ id の前の編集が残っていて帯が出る間は、#step= をまだ当てず、エラーも出さない', [notice.hidden, errDlg().open, sBar().hidden], [false, false, true]);
    document.getElementById('nRestart').click();
    eq('「受け取った図で開く」で、受け取った図を手順 2 で開く', [notice.hidden, S.steps.length, count(), errDlg().open], [true, 4, '2 / 4', false]);
    localStorage.setItem('pjpd:steps-saved-2', saved(oneStep));
    await navHash('#load=' + plainPayload({ ...doc, id: 'steps-saved-2' }) + '&step=3');
    eq('帯が出ている間は、前の編集の手順にも当てない', [notice.hidden, count(), errDlg().open], [false, '0 / 1', false]);
    document.getElementById('nKeep').click();
    eq('「前の編集を続ける」で、前の編集に無い手順なら位置はそのまま (エラーも出さない)', [notice.hidden, count(), errDlg().open], [true, '0 / 1', false]);
    localStorage.setItem('pjpd:steps-saved-3', saved(oneStep));
    await navHash('#load=' + plainPayload({ ...doc, id: 'steps-saved-3' }) + '&step=1');
    document.getElementById('nKeep').click();
    eq('「前の編集を続ける」で、前の編集にもある手順ならその手順を開く', [count(), errDlg().open], ['1 / 1', false]);
    await navHash('#load=' + plainPayload({ id: 'no-steps', nodes: [{ id: 'a', kind: 'service' }] }) + '&step=1');
    const e2 = takeError() || '';
    eq('手順の無い図に &step=1 を付けると、図は開き、手順が無いとエラーで知らせる', [META.id, sBar().hidden, e2.includes('手順 (steps) がありません')], ['no-steps', true, true]);
    await navHash('#load=***not-base64***&step=1');
    const e3 = takeError() || '';
    ok('#load= が読めないときは、その誤りだけを出す', e3.includes(T('hashB64')) && !e3.includes('#step='), e3);
    await navHash('#file=' + encodeURIComponent('/home/me/steps.json') + '&step=2');
    eq('#file=…&step=2 の帯にはパスだけを出す', [document.getElementById('fileBar').hidden, document.getElementById('fbPath').textContent], [false, '/home/me/steps.json']);
    const fb = document.getElementById('fbFile');
    fb.click = () => {};
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify({ ...doc, id: 'steps-file' })], 'steps.json', { type: 'application/json' }));
    fb.files = files.files;
    fb.dispatchEvent(new Event('change'));
    await fileLoad;
    eq('帯からファイルを開くと、そのファイルの図を手順 2 で開く', [META.id, count(), document.getElementById('fileBar').hidden], ['steps-file', '2 / 4', true]);
    await navHash('#file=C:\\docs\\A&B\\x.json');
    eq('エンコードしていないパスの & はパスのまま読む', document.getElementById('fbPath').textContent, 'C:\\docs\\A&B\\x.json');
    document.getElementById('fbClose').click();
    eq('ほかにエラーは出ていない', [errDlg().open, alerts()], [false, []]);
  }

  // The fixture rebuilt over saved edits of an older build (test.sh puts them in localStorage), opened with ?lang=ja#step=2:
  // the step belongs to the rebuilt diagram, so it waits until "Restart from new diagram".
  async function stepsStale() {
    await hashLoad;
    const notice = document.getElementById('notice');
    eq('組み直す前の編集が残っていて帯が出る間は、#step= をまだ当てず、エラーも出さない', [notice.hidden, errDlg().open, sBar().hidden, S.nodes.map(n => n.id), hashGone()],
      [false, false, true, ['old'], true]);
    document.getElementById('nRestart').click();
    eq('「新しい元の図から始め直す」で、組み直した図を手順 2 で開く', [notice.hidden, textOf(sBtn('stepCount')), dOpen(), errDlg().open], [true, '2 / 4', true, false]);
    eq('ほかにエラーは出ていない', alerts(), []);
  }

  // Phone width (500px window pinned to 375px): the step bar wraps, the step text sits under the canvas.
  function stepsPhone() {
    document.documentElement.style.width = '375px';
    window.dispatchEvent(new Event('resize'));
    fit();
    const sticksOut = () => [...document.querySelectorAll('#app > *, #stepBar *, #detailPanel *')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).width > 0 && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    eq('Pinned to a phone width', Math.round(viewW()), 375);
    eq('Phone: the step bar is shown and nothing sticks out to the right', [sBar().hidden, sticksOut()], [false, []]);
    ok('Phone: every step control is on screen', ['stepPrev', 'stepRange', 'stepNext', 'stepTextBtn'].every(id => shown(sBtn(id)) && inView(sBtn(id))),
      JSON.stringify(['stepPrev', 'stepRange', 'stepNext', 'stepTextBtn'].map(id => rectOf(sBtn(id)))));
    const wrap = rectOf(document.getElementById('canvasWrap'));
    key('ArrowRight');
    const rp = rectOf(dPanel());
    eq('Phone: → opens step 1 with its text', [textOf(sBtn('stepCount')), dOpen()], ['1 / 4', true]);
    ok('Phone: the step text sits under the canvas (over the side panel), so the diagram stays visible',
      rp.top >= wrap.bottom - 0.5 && document.elementFromPoint(wrap.left + wrap.width / 2, wrap.top + wrap.height / 2)?.closest('#canvasWrap') !== null, JSON.stringify({ wrap, rp }));
    ok('Phone: its close button is on screen', shown(sBtn('detailClose')) && inView(sBtn('detailClose')));
    eq('Phone: with the step text, nothing sticks out to the right', sticksOut(), []);
    clickNode('api');
    const rq = rectOf(dPanel());
    ok('Phone: a node description still covers the canvas row', Math.abs(rq.top - wrap.top) < 1 && Math.abs(rq.bottom - wrap.bottom) < 1, JSON.stringify({ wrap, rq }));
    sBtn('detailClose').click();
    ok('Phone: closing the description brings the step text back under the canvas', dOpen() && rectOf(dPanel()).top >= wrap.bottom - 0.5, JSON.stringify(rectOf(dPanel())));
    sBtn('detailClose').click();
    eq('Phone: ✕ closes the step text', dOpen(), false);
    document.documentElement.style.width = '';
  }

  // Per-layer positions (layerPos) on examples/webapp-layer-pos.json: the layer "jobs" has positions of its own (6 nodes,
  // 4 groups, 5 edges), "req" has none.
  function layerPos() {
    setLang('ja');
    const lpOf = (o, l) => (o && o.layerPos && o.layerPos[l]) || undefined;
    const at = id => { const n = nodeById(id); return [n.x, n.y]; };
    const grect = id => { const g = S.groups.find(x => x.id === id); return [g.x, g.y, g.w, g.h]; };
    const cNode = id => canonical().nodes.find(n => n.id === id);
    const cGroup = id => canonical().groups.find(g => g.id === id);
    const lpCount = l => { const C = canonical(); return [...C.nodes, ...C.groups, ...C.edges].filter(o => lpOf(o, l)).length; };
    const undoKey = () => { blur(); key('z', { ctrl: true }); };
    const drag = (id, dx, dy) => { esc(); const p = nodeAtC(id); dragTo(p, { x: p.x + dx * view.k, y: p.y + dy * view.k }); };
    const groupHead = id => { const g = S.groups.find(x => x.id === id); return toClient(g.x + g.w - 20, g.y + 14); };
    const shownJobs = () => ({ nodes: S.nodes.filter(n => (n.layers || []).includes('jobs')), edges: S.edges.filter(e => (e.layers || []).includes('jobs')) });

    // 1. JSON: checked like the rest, kept only where given
    const one = extra => ({ layers: [{ id: 'a', label: 'A' }], nodes: [{ id: 'n', x: 0, y: 0 }, { id: 'm', x: 300, y: 0 }], ...extra });
    throwsWith('layerPos がオブジェクトでなければ誤り', () => normalize(one({ nodes: [{ id: 'n', x: 0, y: 0, layerPos: [] }] }), KINDS), 'layerPos は {"<レイヤーの id>": …} のオブジェクト');
    throwsWith('layerPos の知らないレイヤーは誤り', () => normalize(one({ nodes: [{ id: 'n', x: 0, y: 0, layerPos: { b: { x: 1, y: 2 } } }] }), KINDS), '箱「n」の layerPos の「b」は layers にありません');
    throwsWith('箱の layerPos に y が無ければ誤り', () => normalize(one({ nodes: [{ id: 'n', x: 0, y: 0, layerPos: { a: { x: 1 } } }] }), KINDS), '{"x", "y"} の数にしてください');
    throwsWith('グループの layerPos の w が 0 なら誤り', () => normalize(one({ groups: [{ id: 'g', x: 0, y: 0, w: 100, h: 100, layerPos: { a: { x: 1, y: 2, w: 0 } } }] }), KINDS), 'グループ「g」の layerPos の「a」は {"x", "y", "w", "h"}');
    throwsWith('線の layerPos に pts が無ければ誤り', () => normalize(one({ edges: [{ id: 'e', from: 'n', to: 'm', layerPos: { a: { x: 1 } } }] }), KINDS), '線「e」の layerPos の「a」は {"pts"');
    const gNorm = normalize(one({ groups: [{ id: 'g', x: 0, y: 0, w: 300, h: 200, layerPos: { a: { x: 5, y: 6 } } }] }), KINDS);
    eq('グループの layerPos で w・h を省くと、グループの大きさを使う', gNorm.groups[0].layerPos, { a: { x: 5, y: 6, w: 300, h: 200 } });
    const eNorm = normalize(one({ edges: [{ id: 'e', from: 'n', to: 'm', layerPos: { a: { pts: [] } } }] }), KINDS);
    eq('線の layerPos の pts は空でもよい (関節なし)', eNorm.edges[0].layerPos, { a: { pts: [] } });
    ok('layerPos の無い図は、正規化しても layerPos を持たない (保存の指紋も変わらない)',
      !JSON.stringify(normalize(clone(BUNDLED['webapp-layers']), KINDS)).includes('layerPos'));
    eq('見本を読むと layerPos は jobs の 15 個', lpCount('jobs'), 15);

    // 2. Which positions a view draws
    eq('すべてを表示: 全体の配置', [at('api'), at('worker'), grect('g-async'), MAT], [[610, 145], [610, 230], [880, 20, 230, 295], null]);
    soloLayer('jobs');
    eq('jobs だけを表示: jobs の配置で描く', [at('api'), at('queue'), at('worker'), at('db'), at('mail'), grect('g-async')],
      [[610, 180], [910, 180], [1140, 180], [1440, 180], [1140, 340], [880, 140, 460, 125]]);
    eq('jobs の配置の無い箱 (web) は全体の配置のまま、薄く描く', [at('web'), document.querySelector('[data-n="web"]').classList.contains('lv-dim')], [[610, 60], true]);
    eq('jobs の配置の関節で線を描く', [S.edges.find(e => e.id === 'e-result').pts, S.edges.find(e => e.id === 'e-enqueue').pts], [[{ x: 1375, y: 201 }], undefined]);
    const lbPos = () => document.getElementById('lbPos');
    eq('レイヤーバーに「このレイヤーの配置」と、全体の配置と違う物の数', lbPos() && textOf(lbPos()), 'このレイヤーの配置 15');
    eq('canonical() は全体の配置と layerPos', [cNode('api').x, cNode('api').y, lpOf(cNode('api'), 'jobs')], [610, 145, { x: 610, y: 180 }]);
    const ex = exportData();
    eq('「JSON を出す」も全体の配置と layerPos', [ex.nodes.find(n => n.id === 'queue').y, ex.nodes.find(n => n.id === 'queue').layerPos], [60, { jobs: { x: 910, y: 180 } }]);
    eq('「JSON を出す」を読み直すと、読んだ図と同じ', JSON.stringify(normalize(clone(ex), KINDS)), JSON.stringify(INITIAL));
    render();
    const saved = JSON.parse(localStorage.getItem(KEY)).state, sw = saved.nodes.find(n => n.id === 'worker');
    eq('このブラウザへの保存も全体の配置と layerPos', [sw.x, sw.y, sw.layerPos], [610, 230, { jobs: { x: 1140, y: 180 } }]);
    document.querySelector('#layerBar [data-lv-id="req"]').click();
    eq('2 つのレイヤーを重ねると全体の配置', [[...layerView.active].sort(), at('api'), MAT, lbPos()], [['jobs', 'req'], [610, 145], null, null]);
    soloLayer('jobs');
    document.querySelector('#layerBar [data-lv="base"]').click();
    eq('共通も見せても jobs だけなら jobs の配置', [layerView.showBase, at('api')], [true, [610, 180]]);
    soloLayer('jobs');

    // 3. Moving in the layer's view goes to its positions; elsewhere to the shared ones
    drag('storage', 40, 40);
    eq('jobs の表示で動かした箱は jobs の配置に入り、全体の配置は変わらない', [at('storage'), cNode('storage').x, cNode('storage').y, lpOf(cNode('storage'), 'jobs')],
      [[1480, 305], 1210, 230, { x: 1480, y: 305 }]);
    ok('右の欄が、jobs では全体の配置と違う所に置いていると言う', (panel.querySelector('.lp-own')?.textContent || '').includes('「非同期の処理」のレイヤーでは'), panel.textContent);
    setAllLayers();
    eq('すべてを表示に戻ると全体の配置', [at('storage'), at('api')], [[1210, 230], [610, 145]]);
    soloLayer('jobs');
    eq('jobs に戻ると、動かした所', at('storage'), [1480, 305]);
    undoKey();
    eq('Ctrl+Z で jobs の配置も戻る', [at('storage'), lpOf(cNode('storage'), 'jobs')], [[1440, 265], { x: 1440, y: 265 }]);
    esc(); fresh(); press(nodeAtC('storage'));
    panel.querySelector('[data-act="posReset"]').click();
    eq('右の欄の「全体の配置に戻す」で、その箱だけ jobs の配置から外れる', [at('storage'), lpOf(cNode('storage'), 'jobs'), lpCount('jobs')], [[1210, 230], undefined, 14]);
    undoKey();
    eq('それも Ctrl+Z で戻る', [at('storage'), lpCount('jobs')], [[1440, 265], 15]);
    setAllLayers();
    drag('web', 0, -20);
    eq('すべてを表示で動かすと全体の配置が変わり、layerPos は付かない', [at('web'), cNode('web').layerPos], [[610, 40], undefined]);
    undoKey();
    soloLayer('jobs');
    drag('mail', 0, -150);
    eq('jobs の表示で重ねた箱 (どこにも置いていない所から) も jobs の配置に入る', lpOf(cNode('mail'), 'jobs'), { x: 1140, y: 190 });
    const dt = diffText();
    ok('変更点: jobs の配置でグループが変わった箱', dt.includes('- **メール送信 API**: 非同期の処理 の配置で置き場所 外部→非同期'), dt);
    ok('変更点: jobs の配置での変更後のグループの中身', dt.includes('### 変更後のグループの中身 (非同期の処理 の配置)') && dt.includes('- 非同期: worker、queue、メール送信 API'), dt);
    undoKey();
    eq('元に戻すと変更点も無い', diffText(), T('diffNone'));

    // 4. Auto-route and Layout L→R in the layer's view arrange that layer only
    const sharedPts = () => canonical().edges.map(e => [e.id, e.pts || null]);
    const shared0 = sharedPts(), notify0 = S.edges.find(e => e.id === 'e-notify').pts || null;
    drag('mail', 300, 0);
    document.getElementById('bRoute').click();
    eq('jobs の表示で「配線を整える」: 全体の pts は変えない', sharedPts(), shared0);
    ok('jobs の線は jobs の配置に新しい関節を持つ', JSON.stringify(lpOf(canonical().edges.find(e => e.id === 'e-notify'), 'jobs')) !== JSON.stringify({ pts: notify0 || [] }),
      JSON.stringify(canonical().edges.find(e => e.id === 'e-notify').layerPos));
    eq('jobs の線は直交で、箱を貫通しない', checkOrthoAndNoPen(shownJobs()), { nonOrtho: 0, pen: 0 });
    eq('見えていない線 (req) には jobs の配置を付けない', canonical().edges.filter(e => (e.layers || []).includes('req') && lpOf(e, 'jobs')).map(e => e.id), []);
    undoKey(); undoKey();
    const sharedNodes = canonical().nodes.map(n => [n.id, n.x, n.y]);
    document.getElementById('bLR').click();
    eq('jobs の表示で「左→右に並べ直す」: 全体の配置は変えない', canonical().nodes.map(n => [n.id, n.x, n.y]), sharedNodes);
    eq('見えていない箱 (web・cdn・cache・ブラウザ) には jobs の配置を付けない', ['web', 'cdn', 'cache', 'user'].map(id => lpOf(cNode(id), 'jobs')), [undefined, undefined, undefined, undefined]);
    undoKey();
    eq('Ctrl+Z で jobs の配置が戻る', [at('api'), at('queue')], [[610, 180], [910, 180]]);

    // 5. Drop the layer's positions (the layer bar), copies, deleting the layer
    document.querySelector('#layerBar [data-lp="reset"]').click();
    eq('「全体の配置に戻す」で jobs の配置が全部消え、全体の配置で描く', [lpCount('jobs'), at('api'), lbPos() && textOf(lbPos())], [0, [610, 145], 'このレイヤーの配置 0']);
    ok('数が 0 の間は「全体の配置に戻す」を押せない', document.querySelector('#layerBar [data-lp="reset"]').disabled);
    undoKey();
    eq('Ctrl+Z で jobs の配置が戻る', [lpCount('jobs'), at('api')], [15, [610, 180]]);
    esc(); fresh(); press(nodeAtC('queue')); key('d', { ctrl: true });
    const copy = canonical().nodes[canonical().nodes.length - 1];
    eq('jobs の表示で複製した箱は layerPos を持たず、複製した所が全体の配置になる', [copy.layerPos, copy.x, copy.y], [undefined, 940, 210]);
    undoKey();
    deleteLayer('jobs');
    ok('レイヤーを消すと、そのレイヤーの配置も消える', !JSON.stringify(canonical()).includes('"jobs"') && MAT === null);
    undoKey();
    eq('Ctrl+Z でレイヤーも配置も戻る', [S.layers.length, lpCount('jobs')], [2, 15]);

    // 6. Hide: what is hidden takes no room; groups without a rect in the layer wrap what they show
    soloLayer('req');
    setHiddenMode('hide');
    eq('req だけ + 完全に隠す: 枠を決めていないグループは見えている箱に合わせて縮む', [grect('g-edge'), grect('g-app'), grect('g-data')],
      [[280, 20, 230, 125], [580, 20, 230, 210], [1180, 20, 230, 210]]);
    eq('見える箱の無いグループ (非同期・外部) は描かない', [...document.querySelectorAll('#cv rect.ghead')].map(r => r.dataset.g), ['g-edge', 'g-app', 'g-data']);
    const fr = contentBox(S, layerView);
    eq('画像の範囲も描いた物だけ (下は縮めた枠の下 + 30px)', [fr.y, fr.y + fr.h], [-10, 260]);
    drag('api', 0, 50);
    eq('縮めた枠は、見えている箱を動かすと付いてくる', grect('g-app'), [580, 20, 230, 260]);
    eq('付いてきた枠はレイヤーの配置に入らず、動かした箱だけが入る', [lpOf(cGroup('g-app'), 'req'), lpOf(cNode('api'), 'req')], [undefined, { x: 610, y: 195 }]);
    undoKey();
    esc();
    const hd = groupHead('g-app');
    dragTo(hd, { x: hd.x + 30 * view.k, y: hd.y });
    eq('縮めた枠を動かすと、その枠がレイヤーの配置に入る', lpOf(cGroup('g-app'), 'req'), { x: 610, y: 20, w: 230, h: 210 });
    undoKey();
    setHiddenMode('dim');
    eq('薄く表示では枠を縮めない', grect('g-app'), [580, 20, 230, 295]);
    soloLayer('jobs');
    setHiddenMode('hide');
    document.getElementById('bImg').click();
    ok('「画像を出す」は jobs の配置で、見えている物だけの範囲', imgCur.fr.x === 550 && imgCur.fr.y === 110 && imgCur.svg.includes('data-n="queue"') && !imgCur.svg.includes('data-n="web"'), JSON.stringify(imgCur.fr));
    ok('「画像を出す」の情報欄に、どのレイヤーの配置かが出る', document.getElementById('imgInfo').textContent.includes('配置: 非同期の処理 のレイヤーの配置。'), document.getElementById('imgInfo').textContent);
    closeImage();
    fit();
    ok('「全体を表示」は描いた物が収まるように合わせる', wholeInView());
    setLang('en');
    eq('English: the layer bar says "This layer\'s positions"', lbPos() && textOf(lbPos()), 'This layer\'s positions 15');
    setLang('ja');
    setAllLayers();
    setHiddenMode('dim');
  }

  // Standalone index.html (?lang=ja): the samples it does not carry come from examples/ of this repository on GitHub (main
  // for a page that is not deployed). <head> replaces window.fetch like hashGh does: window.__ghFiles maps the
  // raw.githubusercontent.com URL of every examples/*.json to its text ('network' fails like being offline, a missing one
  // answers 404), window.__fetches records each call, and window.__examples holds examples/*.json.
  async function samples() {
    setLang('ja');
    const RAWS = 'https://raw.githubusercontent.com/pollenjp/pjpd/main/examples/';
    const files = window.__ghFiles, calls = window.__fetches, sel = document.getElementById('sSample');
    const pick = id => { sel.value = id; sel.dispatchEvent(new Event('change')); return sampleLoad; };
    const nb = id => nodeById(id), below = (a, b) => a.y + a.h <= b.y;
    eq('Opening the page asks nothing from the network', calls.length, 0);
    eq('The dropdown lists the samples, the default first', [...sel.options].map(o => o.value),
      ['', 'webapp', 'webapp-layers', 'webapp-steps', 'webapp-layer-pos', 'webapp-before', 'webapp-after', 'ecommerce-layers', 'network-site', 'aws-iam', 'gcp-vaultwarden', 'matrix-gcp', 'k8s-platform']);
    eq('…which correspond to the EN and JA pairs of examples/', SAMPLES.flatMap(s => [s.id, s.id + '.ja']).sort(), Object.keys(window.__examples || {}).sort());
    eq('Every sample starts with "editor" as Export JSON writes it, both EN and JA in the page too',
      [...Object.entries(window.__examples || {}), ['webapp.en (page)', SAMPLES[0].data.en], ['webapp.ja (page)', SAMPLES[0].data.ja]]
        .filter(([, d]) => Object.keys(d)[0] !== 'editor' || JSON.stringify(d.editor) !== JSON.stringify(EDITOR)).map(([k]) => k), []);
    eq('The Japanese default sample is on screen (?lang=ja) and chosen in the dropdown',
      [META.id, META.title, nb('user').label, sel.value, sel.disabled],
      ['example-webapp', '架空の Web アプリ', 'ブラウザ', 'webapp', false]);
    eq('A copy opened as a file reads the language-matched file from the main branch of this repository',
      [SAMPLE_SRC, sampleUrl('network-site'), sampleUrl('network-site', 'en'), sampleUrl('network-site', 'ja')],
      ['pollenjp/pjpd/main', RAWS + 'network-site.ja.json', RAWS + 'network-site.json', RAWS + 'network-site.ja.json']);
    eq('The dropdown says where the samples come from', sel.title, I18N.ja.sampleTip);

    const loading = pick('network-site');
    eq('While a sample comes from GitHub, the dropdown is off and says so', [sel.disabled, sel.options[0].textContent, sel.value], [true, T('sampleBusy'), '']);
    eq('…and the diagram on screen stays until it arrives', META.id, 'example-webapp');
    eq('A second choice meanwhile is ignored', (sel.dispatchEvent(new Event('change')), calls.length), 1);
    await loading;
    eq('The sample opens as a new diagram once it arrives', [META.id, S.nodes.length, S.groups.length, S.layers.map(l => l.id), sel.value, sel.disabled, sel.options[0].textContent],
      ['example-network-site', 15, 4, ['wire', 'vpn'], 'network-site', false, T('samplePlaceholder')]);
    eq('The request carries no credentials and no referrer', [calls[0].url, calls[0].opt.credentials, calls[0].opt.referrerPolicy], [RAWS + 'network-site.ja.json', 'omit', 'no-referrer']);
    ok('The network sample is a tree from top to bottom, routed from bottoms to tops',
      S.direction === 'tb' && S.edges.every(e => below(nb(e.from), nb(e.to))) && S.edges.every(e => e.pts && e.pts.length ? e.pts[0].y > nb(e.from).y + nb(e.from).h - 1 : true)
      && checkOrthoAndNoPen(S).nonOrtho === 0 && checkOrthoAndNoPen(S).pen === 0, JSON.stringify(checkOrthoAndNoPen(S)));
    eq('Its diff baseline is the sample as read', diffText(), T('diffNone'));
    await pick('webapp');
    await pick('network-site');
    eq('A sample read once opens again from the copy', [META.id, calls.length], ['example-network-site', 1]);

    // Offline, and a file that is not there: the error says why, and the diagram on screen stays
    files[RAWS + 'webapp-layers.ja.json'] = 'network';
    await pick('webapp-layers');
    const e1 = takeError() || '';
    ok('Without the network: the error names the sample, the address and where the samples come from',
      e1.includes(T('sampleFail', sampleName(SAMPLES.find(x => x.id === 'webapp-layers'))).trim()) && e1.includes(T('ghNetwork', RAWS + 'webapp-layers.ja.json')) && e1.includes(T('sampleHint').trim()), e1);
    eq('…and the diagram on screen stays, chosen in the dropdown', [META.id, sel.value, sel.disabled], ['example-network-site', 'network-site', false]);
    delete files[RAWS + 'webapp-steps.ja.json'];
    await pick('webapp-steps');
    const e2 = takeError() || '';
    ok('A file that GitHub does not have answers 404', e2.includes(T('ghNotFound', RAWS + 'webapp-steps.ja.json')), e2);
    eq('…and the diagram on screen stays', META.id, 'example-network-site');
    files[RAWS + 'webapp-layers.ja.json'] = JSON.stringify(window.__examples['webapp-layers.ja']);
    await pick('webapp-layers');
    eq('Back online, the sample opens', [META.id, errDlg().open], ['example-webapp-layers', false]);
    for (const [sid, eid, prov, minKeys] of [
      ['gcp-vaultwarden', 'example-gcp-vaultwarden', 'gcp/', 12],
      ['matrix-gcp', 'example-matrix-gcp', 'gcp/', 13],
      ['k8s-platform', 'example-k8s-platform', 'k8s/', 14],
    ]) {
      await pick(sid);
      const nKeys = S.nodes.filter(n => n.iconKey && n.iconKey.startsWith(prov)).length;
      const gKeys = Object.values(GROUP_KINDS).filter(g => g.iconKey && g.iconKey.startsWith(prov)).length;
      ok(`${sid}: opens cleanly as a 2D pre-routed diagram with ${prov}* iconKeys and fallback SVG icons`,
        META.id === eid && nKeys + gKeys >= minKeys && S.steps && S.steps.length >= 4
        && checkOrthoAndNoPen(S).nonOrtho === 0 && checkOrthoAndNoPen(S).pen === 0
        && document.querySelectorAll('#cv g.node image.nicon').length === S.nodes.length,
        JSON.stringify({ id: META.id, nKeys, gKeys, ortho: checkOrthoAndNoPen(S) }));
    }

    // Auto-follow on LANG switch while viewing an unedited sample (preserving step/view), cache reuse, offline safety,
    // and non-destructive protection when edited or viewing external JSON.
    goStep(2);
    setLang('en');
    await sampleLoad;
    eq('Switching LANG to EN on an unedited sample fetches and opens its English pair while preserving step position',
      [META.id, META.title, stepView.cur, sel.value, calls[calls.length - 1].url],
      ['example-k8s-platform', 'Sample Kubernetes App Platform (Web/API, Async Workers, Stateful DB, RBAC & NetworkPolicy)', 2, 'k8s-platform', RAWS + 'k8s-platform.json']);
    eq('The names of the samples follow the language', [...sel.options].slice(-5).map(o => o.textContent), [
      'Site Network (Tree Layout)',
      'AWS Account and IAM Permissions (Nested Boundaries)',
      'Vaultwarden on Google Cloud (With Cost Breakdown)',
      'Matrix on Google Cloud (With Cost Breakdown)',
      'Kubernetes App Platform (RBAC & NetworkPolicy)'
    ]);
    ok('The LOCAL ONLY tooltip says that choosing a sample reads a file from GitHub (en and ja)',
      I18N.en.safeBody.includes('choose a sample') && I18N.en.safeBody.includes('raw.githubusercontent.com') && I18N.ja.safeBody.includes('見本を選んだとき') && I18N.ja.safeBody.includes('raw.githubusercontent.com'),
      I18N.en.safeBody);
    const callsBeforeCachedToggle = calls.length;
    setLang('ja');
    await sampleLoad;
    eq('Switching LANG back to JA swaps synchronously from cache without extra network requests',
      [META.title, stepView.cur, calls.length],
      ['架空の Kubernetes アプリ基盤 (Web/API・非同期 Worker・Stateful DB・RBAC / NetworkPolicy)', 2, callsBeforeCachedToggle]);

    // Network failure during LANG auto-follow leaves the current diagram intact without breaking or popping an error modal
    await pick('webapp-layers');
    files[RAWS + 'webapp-layers.json'] = 'network';
    setLang('en');
    await sampleLoad;
    eq('Offline failure on LANG auto-follow preserves the current diagram untouched',
      [META.id, META.title, S.nodes.length, errDlg().open, sel.value],
      ['example-webapp-layers', '架空の Web アプリ (レイヤー見本)', 10, false, 'webapp-layers']);
    files[RAWS + 'webapp-layers.json'] = JSON.stringify(window.__examples['webapp-layers']);
    setLang('ja');
    setLang('en');
    await sampleLoad;
    eq('Once back online, LANG auto-follow swaps to the English sample',
      [META.title, nb('user').label, sel.value],
      ['Sample Web App (With Layers)', 'Browser', 'webapp-layers']);

    // Editing a single node protects the diagram from being overwritten on LANG switch
    push();
    nb('api').label = 'Edited API Node';
    renderAll();
    const callsBeforeEditedToggle = calls.length;
    setLang('ja');
    await sampleLoad;
    eq('Once edited, switching LANG updates UI chrome only and never overwrites user edits',
      [LANG, nb('api').label, META.title, sel.value, calls.length],
      ['ja', 'Edited API Node', 'Sample Web App (With Layers)', 'webapp-layers', callsBeforeEditedToggle]);

    // Untouched auto-save of the default sample in the other language does not trigger a false stale notice on reload,
    // while actual user edits are preserved and flagged normally.
    await pick('webapp');
    setLang('ja');
    const rawEnInit = sampleInitialState(SAMPLES[0].data.en, true);
    const enBase = fingerprint(JSON.stringify(rawEnInit));
    const enInit = withLayers(rawEnInit);
    localStorage.setItem('pjpd:example-webapp', JSON.stringify({ v: 2, base: enBase, state: enInit }));
    STANDALONE = true;
    loadSavedState();
    eq('Untouched EN auto-save in localStorage is recognized on JA standalone startup without stale mismatch',
      [savedBase === BASE, nb('user').label], [true, 'ブラウザ']);
    const enEdited = clone(enInit);
    enEdited.nodes[0].label = 'Saved User Edit';
    localStorage.setItem('pjpd:example-webapp', JSON.stringify({ v: 2, base: enBase, state: enEdited }));
    loadSavedState();
    eq('Genuine user edits in the other language remain preserved with their original base',
      [savedBase === enBase, savedBase !== BASE, nb('user').label], [true, true, 'Saved User Edit']);
    await pick('webapp');

    // External JSON is also never replaced on LANG switch
    loadDocument({ id: 'ext-custom', title: 'External Custom Diagram', nodes: [{ id: 'x', label: 'Keep Me', kind: 'service', x: 0, y: 0 }] }, { mode: 'new', restoreSaved: false });
    setLang('en');
    await sampleLoad;
    eq('External JSON is never replaced on LANG switch',
      [META.id, META.title, nb('x').label, sel.value, calls.length],
      ['ext-custom', 'External Custom Diagram', 'Keep Me', '', callsBeforeEditedToggle]);

    eq('Every request went to examples/ of this repository on raw.githubusercontent.com', calls.filter(c => !c.url.startsWith(RAWS)).map(c => c.url), []);
    setLang('ja');
    eq('No native alert', alerts(), []);
  }

  // index.html as the GitHub Pages workflow deploys it (the repository and commit written into SAMPLE_SRC), with the same
  // fake fetch as samples.
  async function samplesStamped() {
    const SRC = 'example/fork/0123456789abcdef0123456789abcdef01234567', RAWS = 'https://raw.githubusercontent.com/' + SRC + '/examples/';
    eq('The deployed page reads the language-matched samples of its own commit',
      [SAMPLE_SRC, sampleUrl('webapp-layers'), sampleUrl('webapp-layers', 'en')],
      [SRC, RAWS + 'webapp-layers.ja.json', RAWS + 'webapp-layers.json']);
    const sel = document.getElementById('sSample');
    sel.value = 'webapp-layers'; sel.dispatchEvent(new Event('change')); await sampleLoad;
    eq('…and opens the JA sample from there', [META.id, META.title, window.__fetches.map(c => c.url)],
      ['example-webapp-layers', '架空の Web アプリ (レイヤー見本)', [RAWS + 'webapp-layers.ja.json']]);
    setLang('en'); await sampleLoad;
    eq('…and auto-follows LANG to the EN sample at the same stamped commit', [META.title, window.__fetches.map(c => c.url)],
      ['Sample Web App (With Layers)', [RAWS + 'webapp-layers.ja.json', RAWS + 'webapp-layers.json']]);
  }

  // An HTML built by scripts/build.sh (examples/webapp-layers.json): it carries every sample (window.__examples holds
  // examples/*.json to compare), and choosing one never goes to the network.
  async function samplesBuilt() {
    setLang('ja');
    const calls = [], sel = document.getElementById('sSample'), ex = window.__examples || {};
    window.fetch = url => { calls.push(String(url)); return Promise.reject(new TypeError('Failed to fetch')); };
    eq('The built HTML carries every examples/*.json as it is, in byte order of the file names', Object.keys(BUNDLED || {}).map(k => [k, JSON.stringify(BUNDLED[k]) === JSON.stringify(ex[k])]),
      Object.keys(ex).map(k => k + '.json').sort().map(f => [f.slice(0, -5), true]));
    eq('The dropdown says that the samples are in this HTML', sel.title, T('sampleTipBundled'));
    sel.value = 'network-site'; sel.dispatchEvent(new Event('change'));
    eq('A sample opens at once in the active language, without the network',
      [META.id, META.title, sel.disabled, calls],
      ['example-network-site', '架空の拠点のネットワーク (木の形)', false, []]);
    await sampleLoad;
    eq('…as a tree from top to bottom, routed', [S.direction, S.edges.some(e => e.pts && e.pts.length), sel.value], ['tb', true, 'network-site']);
    setLang('en');
    eq('In a built HTML, switching LANG on an unedited sample swaps immediately offline',
      [META.title, nodeById('inet').label, sel.value, calls],
      ['Sample Site Network (Tree Layout)', 'Internet', 'network-site', []]);
    setLang('ja');
    eq('Switching LANG back to JA swaps immediately back to the bundled Japanese sample',
      [META.title, nodeById('inet').label, sel.value, calls],
      ['架空の拠点のネットワーク (木の形)', 'インターネット', 'network-site', []]);
    delete BUNDLED['webapp-after.ja'];
    sel.value = 'webapp-after'; sel.dispatchEvent(new Event('change')); await sampleLoad;
    const e1 = takeError() || '';
    ok('A sample that the HTML does not carry says so, without the network', e1.includes(T('sampleNotBundled', sampleName(SAMPLES.find(x => x.id === 'webapp-after')))) && !e1.includes(T('sampleHint').trim()) && calls.length === 0, e1);
    eq('…and the diagram on screen stays', META.id, 'example-network-site');
  }

  // Layouts tb and tree: on examples/network-site.json (layout tree, roots inet and remote, VLAN groups, layers wire and
  // vpn), and on small diagrams read with normalize().
  function layouts() {
    setLang('ja');
    const nb = id => nodeById(id), gb = id => S.groups.find(g => g.id === id);
    const below = (a, b) => a.y + a.h <= b.y;
    const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const pairs = arr => arr.flatMap((a, i) => arr.slice(i + 1).map(b => [a, b]));
    const inGroup = (n, g) => n.x >= g.x && n.y >= g.y && n.x + n.w <= g.x + g.w && n.y + n.h <= g.y + g.h;
    const raw = id => DATA.nodes.find(n => n.id === id);

    // 1. The network sample as read
    eq('The network sample is laid out as a tree, top to bottom', [META.id, S.direction, META.roots], ['example-network-site', 'tb', ['inet', 'remote']]);
    eq('Every line runs from a box down to a box below it', S.edges.filter(e => !below(nb(e.from), nb(e.to))).map(e => e.id), []);
    eq('The roots stand in the top row, in the order of "roots"', [nb('inet').y, nb('remote').y, nb('inet').x < nb('remote').x], [20, 20, true]);
    eq('No two boxes overlap', pairs(S.nodes).filter(([a, b]) => overlap(a, b)).map(([a, b]) => a.id + '×' + b.id), []);
    eq('No two groups overlap', pairs(S.groups).filter(([a, b]) => overlap(a, b)).map(([a, b]) => a.id + '×' + b.id), []);
    eq('Each box of a group (VLAN) sits inside it and in no other group', S.nodes.filter(n => raw(n.id).group && (!inGroup(n, gb(raw(n.id).group)) || S.groups.some(g => g.id !== raw(n.id).group && overlap(n, g)))).map(n => n.id), []);
    eq('A box in no group stays out of every group', S.nodes.filter(n => !raw(n.id).group && S.groups.some(g => overlap(n, g))).map(n => n.id), []);
    ok('Inside a group a parent stands above its children: gw1 → sw1 → hv1 and ap1 side by side',
      below(nb('gw1'), nb('sw1')) && below(nb('sw1'), nb('hv1')) && nb('hv1').y === nb('ap1').y && nb('hv1').x < nb('ap1').x);
    ok('A group hangs below the box it hangs from: VLAN 20 (under hv1, the left one) first, then VLAN 30 and VLAN 40',
      below(gb('g-mgmt'), gb('g-srv')) && gb('g-srv').y === gb('g-work').y && gb('g-work').y === gb('g-home').y && gb('g-srv').x < gb('g-work').x && gb('g-work').x < gb('g-home').x,
      JSON.stringify(S.groups));
    eq('The top row of a group starts right of its title (lines coming down into it miss the title)', S.groups.filter(g => {
      const ns = S.nodes.filter(n => inGroup(n, g)), y0 = Math.min(...ns.map(n => n.y));
      return ns.some(n => n.y === y0 && n.x < g.x + groupTitleW(g));
    }).map(g => g.id), []);
    eq('No bends until routed', S.edges.filter(e => e.pts).length, 0);

    // 2. Auto-route goes top to bottom, and the labels keep clear
    autoRouteEdges(S);
    render();
    const ends = e => { const p = edgePoly(e, nb(e.from), nb(e.to), null); return [p[0], p[p.length - 1]]; };
    eq('Auto-route: a line leaves its box by the bottom and enters the box below by the top',
      S.edges.filter(e => { const [a, b] = ends(e); return a.y !== nb(e.from).y + nb(e.from).h || b.y !== nb(e.to).y; }).map(e => e.id), []);
    eq('Auto-route: lines stay orthogonal and out of the boxes', checkOrthoAndNoPen(S), { nonOrtho: 0, pen: 0 });
    const dom = domLabelBoxes(), inner = b => ({ x0: b.x0 + 1, y0: b.y0 + 1, x1: b.x1 - 1, y1: b.y1 - 1 });
    eq('Labels stay off the boxes and each other', [labelsOnNodes(dom, S.nodes), labelsOnLabels(dom)], [[], []]);
    eq('Labels stay off the other lines', dom.flatMap(l => S.edges.filter(e => e.id !== l.id).filter(e => {
      const p = edgePoly(e, nb(e.from), nb(e.to), null);
      return p.slice(1).some((q, i) => segInBox(p[i], q, inner(l.box)));
    }).map(e => `${l.id} "${l.text}" × ${e.id}`)), []);
    eq('Labels stay off the group frames', dom.filter(l => S.groups.some(g => [[g.x, g.y, g.x + g.w, g.y], [g.x, g.y + g.h, g.x + g.w, g.y + g.h], [g.x, g.y, g.x, g.y + g.h], [g.x + g.w, g.y, g.x + g.w, g.y + g.h]]
      .some(([x0, y0, x1, y1]) => boxesHit(inner(l.box), { x0, y0, x1, y1 })))).map(l => `${l.id} "${l.text}"`), []);
    eq('Lines do not cross the group titles', S.edges.filter(e => { const p = edgePoly(e, nb(e.from), nb(e.to), null);
      return S.groups.some(g => { const t = textExtent(g.label, GTITLE_FONT), B = { x0: g.x + 10, y0: g.y + 18 - t.a + 3, x1: g.x + 10 + t.l + t.r - 6, y1: g.y + 18 + t.d - 3 };
        return p.slice(1).some((q, i) => segInBox(p[i], q, B)); }); }).map(e => e.id), []);

    // 3. Export JSON and --write-json keep the direction
    const ex = exportData();
    eq('Export JSON writes "editor" first, layout keep, then direction tb and the roots', [Object.keys(ex), ex.layout, ex.direction, ex.roots],
      [['editor', 'id', 'title', 'source', 'kinds', 'layers', 'layout', 'direction', 'roots', 'groups', 'nodes', 'edges'], 'keep', 'tb', ['inet', 'remote']]);
    const back = normalize(clone(ex), makeKinds(ex.kinds));
    eq('Read back, it keeps the positions, bends and direction', [back.direction, JSON.stringify(back.nodes.map(n => [n.x, n.y])) === JSON.stringify(S.nodes.map(n => [n.x, n.y])), JSON.stringify(back.edges.map(e => e.pts)) === JSON.stringify(S.edges.map(e => e.pts))],
      ['tb', true, true]);
    const small = { id: 'p', layout: 'tree', roots: ['a'], nodes: [{ id: 'a', kind: 'net' }, { id: 'b', kind: 'net' }, { id: 'c', kind: 'net' }], edges: [['a', 'b'], ['a', 'c']] };
    const C1 = autoRouteEdges(normalize(clone(small), KINDS)), w1 = patchRoutes(small, C1, null);
    eq('--write-json of a tree: positions and bends, layout keep and direction tb right after it',
      [Object.keys(w1.data), w1.data.layout, w1.data.direction, w1.what], [['id', 'layout', 'direction', 'roots', 'nodes', 'edges'], 'keep', 'tb', ['positions (layout keep)', 'pts']]);
    eq('…and once written, a second run writes nothing', patchRoutes(w1.data, autoRouteEdges(normalize(clone(w1.data), KINDS)), null), null);

    // 4. Reading: errors, tb, tree, and lr as before
    throwsWith('layout は lr・tb・tree・keep のどれか', () => normalize({ layout: 'grid', nodes: [{ id: 'x', kind: 'net' }] }, KINDS), '"lr"・"tb"・"tree"・"keep"');
    throwsWith('roots は箱の id の配列', () => normalize({ layout: 'tree', roots: 'x', nodes: [{ id: 'x', kind: 'net' }] }, KINDS), 'roots は箱の id の配列');
    throwsWith('roots の箱は nodes に要る', () => normalize({ layout: 'tree', roots: ['nope'], nodes: [{ id: 'x', kind: 'net' }] }, KINDS), 'roots の「nope」は nodes にありません');
    throwsWith('direction は lr か tb', () => normalize({ direction: 'rl', nodes: [{ id: 'x', kind: 'net', x: 0, y: 0 }] }, KINDS), 'direction は "lr" か "tb"');
    const N = ids => ids.map(id => ({ id, kind: 'net' })), at = (st, id) => st.nodes.find(n => n.id === id), grp = (st, id) => st.groups.find(g => g.id === id);
    const tbSt = normalize({ layout: 'tb', groups: [{ id: 'top', label: '画面の側' }, { id: 'mid', label: 'API' }, { id: 'low', label: 'データ' }],
      nodes: [{ id: 'u', kind: 'net' }, { id: 'a', kind: 'net', group: 'top' }, { id: 'b', kind: 'net', group: 'top' }, { id: 'c', kind: 'net', group: 'mid' }, { id: 'd', kind: 'net', group: 'low' }],
      edges: [['u', 'a'], ['a', 'c'], ['b', 'c'], ['c', 'd']] }, KINDS);
    ok('tb: groups are rows from top to bottom in the order written, all as wide as the widest',
      below(grp(tbSt, 'top'), grp(tbSt, 'mid')) && below(grp(tbSt, 'mid'), grp(tbSt, 'low')) && new Set(tbSt.groups.map(g => g.w + ',' + g.x)).size === 1, JSON.stringify(tbSt.groups));
    ok('tb: the nodes of a group stand side by side in the order written, right of the title',
      at(tbSt, 'a').y === at(tbSt, 'b').y && at(tbSt, 'a').x < at(tbSt, 'b').x && inGroup(at(tbSt, 'a'), grp(tbSt, 'top')) && inGroup(at(tbSt, 'b'), grp(tbSt, 'top')) && at(tbSt, 'a').x >= grp(tbSt, 'top').x + groupTitleW(grp(tbSt, 'top')));
    ok('tb: nodes in no group make a row above the groups', below(at(tbSt, 'u'), grp(tbSt, 'top')));
    eq('tb: goes top to bottom', tbSt.direction, 'tb');
    const tree = d => normalize(Object.assign({ layout: 'tree' }, d), KINDS);
    const t1 = tree({ nodes: N(['a', 'b', 'c']), edges: [['a', 'b'], ['b', 'c'], ['a', 'c']] });
    ok('tree: a line that skips a level does not pull a box up (c hangs from b, the deeper parent)', below(at(t1, 'a'), at(t1, 'b')) && below(at(t1, 'b'), at(t1, 'c')));
    const t2 = tree({ nodes: N(['r', 'x', 'y', 'z']), edges: [['r', 'z'], ['r', 'x'], ['r', 'y']] });
    ok('tree: children side by side in the order of the nodes, the parent in the middle above them',
      at(t2, 'x').x < at(t2, 'y').x && at(t2, 'y').x < at(t2, 'z').x && at(t2, 'r').x === at(t2, 'y').x && at(t2, 'x').y === at(t2, 'z').y && below(at(t2, 'r'), at(t2, 'x')));
    const t3 = tree({ nodes: N(['p', 'q', 'p1', 'q1']), edges: [['p', 'p1'], ['q', 'q1']] });
    ok('tree: two trees stand side by side, tops in line', at(t3, 'p').y === at(t3, 'q').y && at(t3, 'p1').x < at(t3, 'q1').x && below(at(t3, 'q'), at(t3, 'q1')));
    const t4 = tree({ nodes: N(['c1', 'c2', 'c3']), edges: [['c1', 'c2'], ['c2', 'c3'], ['c3', 'c1']] });
    ok('tree: a cycle that nothing leads into starts at its first box, cut where it comes back', below(at(t4, 'c1'), at(t4, 'c2')) && below(at(t4, 'c2'), at(t4, 'c3')));
    const t5 = tree({ roots: ['top'], nodes: N(['top', 'mid', 'leaf']), edges: [['top', 'mid'], ['leaf', 'mid']] });
    ok('tree: with roots, a child written "child → parent" still hangs below its parent', below(at(t5, 'top'), at(t5, 'mid')) && below(at(t5, 'mid'), at(t5, 'leaf')));
    const t6 = tree({ nodes: N(['top', 'mid', 'leaf']), edges: [['top', 'mid'], ['leaf', 'mid']] });
    eq('tree: without roots, every box that no line points to is a root', at(t6, 'top').y, at(t6, 'leaf').y);
    const t7 = normalize({ layout: 'tree', layers: [{ id: 'w', label: 'wire' }, { id: 'o', label: 'overlay' }], nodes: N(['r', 'a', 'b']),
      edges: [{ from: 'r', to: 'a', layers: ['w'] }, { from: 'r', to: 'b', layers: ['w'] }, { from: 'a', to: 'b', layers: ['o'] }] }, KINDS);
    eq('tree: the lines of the first layer shape the tree; a later layer does not reshape it', at(t7, 'a').y, at(t7, 'b').y);
    const t8 = tree({ groups: [{ id: 'G', label: 'グループ' }], nodes: [{ id: 'r', kind: 'net' }, { id: 'g1', kind: 'net', group: 'G' }, { id: 'g2', kind: 'net', group: 'G' }, { id: 'o', kind: 'net' }],
      edges: [['r', 'g1'], ['g1', 'o'], ['r', 'g2']] });
    ok('tree: a group is one block, with what hangs from its boxes below it', below(at(t8, 'r'), t8.groups[0]) && inGroup(at(t8, 'g1'), t8.groups[0]) && inGroup(at(t8, 'g2'), t8.groups[0]) && below(t8.groups[0], at(t8, 'o')));
    const t9 = tree({ groups: [{ id: 'E', label: '空のグループ' }], nodes: N(['a']) });
    ok('tree: a group with no boxes gets a place of its own', !overlap(t9.groups[0], at(t9, 'a')) && t9.groups[0].w >= 230);
    const t10 = tree({ nodes: N(['solo']) });
    eq('tree: a single box stands at the top left', [at(t10, 'solo').x, at(t10, 'solo').y], [40, 20]);
    const t11 = tree({ nodes: N(['a', 'b', 'c']), edges: [['a', 'a']] });
    ok('tree: boxes without lines stand side by side in the top row (a line to itself does not count)',
      ['a', 'b', 'c'].every(id => at(t11, id).y === 20) && at(t11, 'a').x < at(t11, 'b').x && at(t11, 'b').x < at(t11, 'c').x);
    const t12 = tree({ groups: [{ id: 'A', label: 'A' }, { id: 'B', label: 'B' }], nodes: [] });
    ok('tree: groups without boxes do not overlap', !overlap(t12.groups[0], t12.groups[1]));
    const tb2 = normalize({ layout: 'tb', nodes: N(['p', 'q']), edges: [['p', 'q']] }, KINDS);
    ok('tb: without groups, the boxes make one row', at(tb2, 'p').y === at(tb2, 'q').y && at(tb2, 'p').x < at(tb2, 'q').x);
    const tb3 = normalize({ layout: 'tb', groups: [{ id: 'G', label: 'G' }, { id: 'H', label: 'H' }], nodes: [{ id: 'g', kind: 'net', group: 'G' }] }, KINDS);
    ok('tb: a group without boxes still gets its row', below(grp(tb3, 'G'), grp(tb3, 'H')) && grp(tb3, 'H').h >= 120);
    const lr = normalize(clone(BUNDLED['webapp']), makeKinds(BUNDLED['webapp'].kinds)), lrAt = id => { const n = at(lr, id); return [n.x, n.y]; };
    eq('lr is laid out as before, without a direction', [lrAt('user'), lrAt('lb'), lrAt('web'), [grp(lr, 'g-web').x, grp(lr, 'g-web').y, grp(lr, 'g-web').w, grp(lr, 'g-web').h], 'direction' in lr],
      [[40, 145], [280, 140], [550, 60], [520, 20, 230, 295], false]);

    // 5. The Layout buttons (shared positions), Ctrl+Z
    const undo = () => { blur(); key('z', { ctrl: true }); };
    document.getElementById('bLR').click();
    eq('Layout L→R lays it out left to right and takes the direction back to lr', ['direction' in S, gb('g-mgmt').y === gb('g-srv').y], [false, true]);
    undo();
    eq('Ctrl+Z brings back the tree and its direction', [S.direction, below(gb('g-mgmt'), gb('g-srv'))], ['tb', true]);
    document.getElementById('bTB').click();
    ok('Layout T→B stacks the groups as rows in reading order, the boxes in no group above them',
      S.direction === 'tb' && below(gb('g-mgmt'), gb('g-srv')) && below(gb('g-srv'), gb('g-work')) && below(gb('g-work'), gb('g-home'))
      && ['inet', 'onu', 'remote'].every(id => nb(id).y === nb('inet').y && below(nb(id), gb('g-mgmt'))), JSON.stringify(S.groups));
    document.getElementById('bTree').click();
    ok('Layout Tree lays it out as a tree again, from the roots of the JSON', S.direction === 'tb' && nb('inet').y === nb('remote').y && S.edges.every(e => below(nb(e.from), nb(e.to))));
    setLang('en');
    eq('The buttons follow the language', ['bLR', 'bTB', 'bTree'].map(id => document.getElementById(id).textContent), ['Layout L→R', 'Layout T→B', 'Layout Tree']);
    setLang('ja');
    eq('…in Japanese too', ['bLR', 'bTB', 'bTree'].map(id => document.getElementById(id).textContent), ['左→右に並べ直す', '上→下に並べ直す', '木の形に並べ直す']);

    // 6. In a layer shown alone, Layout Tree arranges what it shows into that layer's positions
    const shared = () => JSON.stringify(canonical().nodes.map(n => [n.id, n.x, n.y]));
    const before = shared();
    soloLayer('vpn');
    setHiddenMode('hide');
    document.getElementById('bTree').click();
    eq('In the vpn layer alone, Layout Tree arranges only what it shows', shownPart(S, layerView).nodes.map(n => n.id).sort(), ['gw1', 'pc1', 'remote', 'vm-dns', 'vm-web']);
    ok('…as a tree of that layer\'s lines: remote → gw1 → the three it reaches', below(nb('remote'), nb('gw1')) && ['vm-web', 'vm-dns', 'pc1'].every(id => below(nb('gw1'), nb(id))));
    eq('…into the layer\'s own positions; the shared positions stay', [shared() === before, ['remote', 'gw1', 'vm-web', 'vm-dns', 'pc1'].every(id => !!canonical().nodes.find(n => n.id === id).layerPos?.vpn)], [true, true]);
    undo();
    eq('Ctrl+Z takes the layer\'s positions away again', canonical().nodes.filter(n => n.layerPos).map(n => n.id), []);
    setHiddenMode('dim');
    setAllLayers();
  }

  // ---- Folding the panels: the grips (half-round, with a triangle) and the locks of the description panel and the side panel ----
  // fold, foldSaved and foldPhone run on scripts/fixtures/detail.json, foldSteps on scripts/fixtures/steps.json.
  const FOLD_KEY_T = 'pjpd/panels';
  const gEl = id => document.getElementById(id);
  const tabOf = p => gEl(p === 'detail' ? 'foldDetail' : 'foldEdit');
  const lockOf = p => gEl(p === 'detail' ? 'lockDetail' : 'lockEdit');
  const gripOf = p => gEl(p === 'detail' ? 'gripDetail' : 'gripEdit');
  const expanded = p => tabOf(p).getAttribute('aria-expanded');
  const waiting = p => gripOf(p).classList.contains('waiting');
  const editShown = () => getComputedStyle(panel).display !== 'none';
  const savedFold = () => JSON.parse(localStorage.getItem(FOLD_KEY_T) || 'null');
  const vbW = () => +cv.getAttribute('viewBox').split(' ')[2];
  const vbOk = () => Math.abs(vbW() - rectOf(cv).width / view.k) < 1;
  const overlap = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  const gripRect = p => { const a = rectOf(tabOf(p)), b = rectOf(lockOf(p)); return { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }; };

  async function fold() {
    setLang('ja');
    const cvW0 = rectOf(cv).width, json0 = JSON.stringify(exportData());
    // 1. The grips at the start
    eq('つまみ: 説明のある図では 2 つとも出る', [gripOf('detail').hidden, gripOf('edit').hidden, shown(tabOf('detail')), shown(tabOf('edit'))], [false, false, true, true]);
    eq('つまみはボタンで、開いているかを aria-expanded、lock を aria-pressed で示す',
      [tabOf('detail').tagName, expanded('detail'), expanded('edit'), lockOf('detail').getAttribute('aria-pressed'), lockOf('edit').getAttribute('aria-pressed'),
        tabOf('detail').getAttribute('aria-controls'), tabOf('edit').getAttribute('aria-controls')],
      ['BUTTON', 'false', 'true', 'false', 'false', 'detailPanel', 'panel']);
    eq('つまみと lock の名前 (title と aria-label)', [tabOf('detail').getAttribute('aria-label'), tabOf('edit').title, lockOf('detail').getAttribute('aria-label'), lockOf('edit').title],
      ['説明の欄を出す', '編集の欄を畳む', '説明の欄の lock: 箱や線を押しても説明の欄を出さない (つまみで出す)', '編集の欄の lock: 選んでも編集の欄を出さない (つまみで出す)']);
    eq('最初は何も覚えていない', savedFold(), null);

    // 2. Folding the description panel
    clickNode('txt');
    eq('説明の欄が開くと、つまみは ▶ (畳む)', [dOpen(), expanded('detail'), tabOf('detail').title], [true, 'true', '説明の欄を畳む']);
    let rc = rectOf(cv), rd = rectOf(tabOf('detail')), re = rectOf(tabOf('edit'));
    ok('説明のつまみは図と説明の欄の境に、編集のつまみは編集の欄の左の端に付き、高さをずらす',
      Math.abs(rd.right - rc.right) < 1 && Math.abs(re.right - rectOf(panel).left) < 1 && !overlap(gripRect('detail'), gripRect('edit')) && rd.top < re.top,
      JSON.stringify({ rc, rd, re, panel: rectOf(panel) }));
    ok('つまみは半丸 (左の角が丸い)', parseFloat(getComputedStyle(tabOf('detail')).borderTopLeftRadius) >= rd.height / 2 - 1, getComputedStyle(tabOf('detail')).borderTopLeftRadius);
    tabOf('detail').click();
    eq('つまみで畳む: 欄が消え、選んだ箱と中身は残る', [dOpen(), sel, expanded('detail'), detailFor], [false, { t: 'n', id: 'txt' }, 'false', { t: 'n', id: 'txt' }]);
    ok('畳むと図が広がり、viewBox も合う', Math.abs(rectOf(cv).width - cvW0) < 1 && vbOk(), `${cvW0} → ${rectOf(cv).width}`);
    eq('畳んだ中に説明があるので、つまみに印が付き、名前でも分かる', [waiting('detail'), tabOf('detail').getAttribute('aria-label')], [true, '説明の欄を出す (説明あり)']);
    eq('畳んだことを覚える', savedFold(), { detail: { fold: true, lock: false }, edit: { fold: false, lock: false } });
    tabOf('detail').click();
    eq('もう一度押すと同じ説明が出る', [dOpen(), document.getElementById('detailTitle').textContent, expanded('detail'), waiting('detail')], [true, 'テキストの説明', 'true', false]);
    tabOf('detail').click();
    clickNode('html');
    eq('lock なし: 畳んだ後に説明のある箱を押すと、今までどおり開く', [dOpen(), detailFor, savedFold().detail.fold], [true, { t: 'n', id: 'html' }, false]);

    // 3. ✕ / Esc stay "close the description", apart from folding
    blur(); key('Escape');
    eq('Esc は今までどおり説明を閉じる (畳むのとは別: 次に押すとまた開く)', [dOpen(), sel, savedFold().detail.fold], [false, { t: 'n', id: 'html' }, false]);
    eq('閉じても選んだ箱に説明があれば、つまみに印', [expanded('detail'), waiting('detail')], ['false', true]);
    clickNode('txt');
    gEl('detailClose').click();
    eq('✕ も今までどおり', [dOpen(), detailFor, savedFold().detail.fold], [false, null, false]);
    esc();

    // 4. The lock of the description panel
    clickNode('txt');
    eq('欄の頭にも lock がある (名前つき・押されていない)', [shown(gEl('detailLock')), gEl('detailLock').getAttribute('aria-pressed'), gEl('detailLock').getAttribute('aria-label')],
      [true, 'false', '説明の欄の lock: 箱や線を押しても説明の欄を出さない (つまみで出す)']);
    gEl('detailLock').click();
    eq('欄の頭の lock とつまみの lock は同じ設定', [gEl('detailLock').getAttribute('aria-pressed'), lockOf('detail').getAttribute('aria-pressed'), savedFold().detail.lock], ['true', 'true', true]);
    tabOf('detail').click();
    esc();
    clickNode('html');
    eq('lock 中: 畳んだ後に説明のある箱を押しても出てこない', [dOpen(), sel, expanded('detail')], [false, { t: 'n', id: 'html' }, 'false']);
    eq('…つまみに「説明あり」の印', [waiting('detail'), tabOf('detail').title], [true, '説明の欄を出す (説明あり)']);
    tabOf('detail').click();
    eq('…つまみを押すと、その箱の説明が開く', [dOpen(), detailFor, document.getElementById('detailTitle').textContent], [true, { t: 'n', id: 'html' }, 'HTML の説明']);
    clickNode('txt');
    eq('lock 中でも、欄が出ているうちは押した箱の説明に替わる', [dOpen(), detailFor], [true, { t: 'n', id: 'txt' }]);
    clickNode('plain');
    eq('説明の無い箱を押すと閉じ', [dOpen(), waiting('detail')], [false, false]);
    clickNode('txt');
    eq('…その後は lock で出てこない (印だけ)', [dOpen(), waiting('detail')], [false, true]);
    tabOf('detail').click(); tabOf('detail').click();
    eq('つまみで出して、また畳む', [dOpen(), savedFold().detail], [false, { fold: true, lock: true }]);
    panel.querySelector('[data-act="showDetail"]').click();
    eq('編集の欄の「説明の欄で見る」は lock 中・畳んだときも出す', [dOpen(), detailFor, savedFold().detail.fold], [true, { t: 'n', id: 'txt' }, false]);
    lockOf('detail').click();
    eq('つまみの lock を押すと外れる', [lockOf('detail').getAttribute('aria-pressed'), gEl('detailLock').getAttribute('aria-pressed'), savedFold().detail.lock], ['false', 'false', false]);
    esc(); esc();

    // 5. The grip with nothing to show: an empty panel that says what will show up in it
    eq('何も選ばず閉じているとき、つまみは ◀ で印なし', [dOpen(), expanded('detail'), waiting('detail')], [false, 'false', false]);
    tabOf('detail').click();
    eq('…押すと、何が出るかを書いた空の欄が出る', [dOpen(), document.getElementById('detailTitle').textContent, textOf(document.getElementById('detailBody'))],
      [true, '説明', '説明のある箱か線を押すと、ここに説明が出ます。']);
    clickNode('txt');
    eq('…箱を押すとその説明に替わる', [dOpen(), detailFor], [true, { t: 'n', id: 'txt' }]);
    fresh(); press(emptyPoint());
    eq('…空いた所を押すと空の欄に戻る (つまみで出した欄は残る)', [dOpen(), document.getElementById('detailTitle').textContent], [true, '説明']);
    blur(); key('Escape');
    eq('…Esc で閉じる', dOpen(), false);
    tabOf('detail').click(); tabOf('detail').click();
    eq('…つまみでも畳める (畳んだことを覚える)', [dOpen(), savedFold().detail.fold], [false, true]);
    tabOf('detail').click();
    gEl('detailClose').click();
    eq('…✕ でも閉じる', [dOpen(), savedFold().detail.fold], [false, false]);

    // 6. The side panel
    const cvW1 = rectOf(cv).width;
    clickNode('plain');
    tabOf('edit').click();
    eq('編集のつまみで畳む: 編集の欄が消える', [editShown(), expanded('edit'), tabOf('edit').title, savedFold().edit], [false, 'false', '編集の欄を出す (選んでいる物あり)', { fold: true, lock: false }]);
    ok('…図が右の端まで広がり、viewBox も合う', rectOf(cv).width > cvW1 + 250 && Math.abs(rectOf(cv).right - viewW()) < 1 && vbOk(), `${cvW1} → ${rectOf(cv).width}`);
    ok('…つまみは窓の右の端に付く', Math.abs(rectOf(tabOf('edit')).right - viewW()) < 1 && inView(tabOf('edit')), JSON.stringify(rectOf(tabOf('edit'))));
    eq('…選んでいる物があるので印', waiting('edit'), true);
    renderAll();
    eq('選択が変わらなければ畳んだまま', editShown(), false);
    esc();
    eq('何も選んでいなければ印なし', waiting('edit'), false);
    clickNode('plain');
    eq('lock なし: 畳んだ後に選ぶと編集の欄が出てくる', [editShown(), expanded('edit'), savedFold().edit.fold], [true, 'true', false]);
    tabOf('edit').click();
    lockOf('edit').click();
    eq('編集の lock', [lockOf('edit').getAttribute('aria-pressed'), savedFold().edit], ['true', { fold: true, lock: true }]);
    clickNode('txt');
    eq('lock 中: 選んでも出てこない (説明の欄は別の設定なので開く)', [editShown(), waiting('edit'), dOpen()], [false, true, true]);
    ok('説明の欄が出て編集の欄を畳むと、編集のつまみは説明の欄の右の端 (窓の右の端) に付く',
      Math.abs(rectOf(tabOf('edit')).right - viewW()) < 1 && Math.abs(rectOf(dPanel()).right - viewW()) < 1 && !overlap(gripRect('detail'), gripRect('edit')),
      JSON.stringify({ e: rectOf(tabOf('edit')), d: rectOf(dPanel()) }));
    tabOf('detail').click();
    ok('両方畳むと、2 つのつまみは同じ端に高さをずらして並び、重ならない',
      Math.abs(rectOf(tabOf('edit')).right - viewW()) < 1 && Math.abs(rectOf(tabOf('detail')).right - viewW()) < 1 && !overlap(gripRect('detail'), gripRect('edit'))
        && Math.abs(rectOf(cv).right - viewW()) < 1 && vbOk(),
      JSON.stringify({ d: gripRect('detail'), e: gripRect('edit') }));
    eq('両方畳んだことを覚える', savedFold(), { detail: { fold: true, lock: false }, edit: { fold: true, lock: true } });
    tabOf('edit').click();
    eq('lock 中でも、つまみを押せば出る', [editShown(), panel.querySelector('[data-f="label"]')?.value], [true, 'テキストの説明']);
    ok('編集の欄が出ても、2 つのつまみは重ならない', !overlap(gripRect('detail'), gripRect('edit')), JSON.stringify({ d: gripRect('detail'), e: gripRect('edit') }));

    // 7. Nothing goes into the diagram JSON; English names
    eq('書き出す JSON は畳む・lock で変わらない', JSON.stringify(exportData()) === json0, true);
    setLang('en');
    eq('English names', [tabOf('detail').title, tabOf('edit').getAttribute('aria-label'), lockOf('detail').title, lockOf('edit').getAttribute('aria-label')],
      ['Show the description panel (a description is waiting)', 'Fold the edit panel', 'Lock the description panel: clicking a node or an edge does not show it (use the grip)',
        'Lock the edit panel: selecting does not show it (use the grip)']);
    setLang('ja');
    esc(); esc();
  }

  // Opened with folded panels and locks saved in localStorage (put in by test.sh).
  function foldSaved() {
    setLang('ja');
    eq('覚えた状態で開く: 編集の欄は畳んで lock、説明の欄は lock', [editShown(), expanded('edit'), lockOf('edit').getAttribute('aria-pressed'), lockOf('detail').getAttribute('aria-pressed')],
      [false, 'false', 'true', 'true']);
    ok('…図が窓の右の端まで広がる', Math.abs(rectOf(cv).right - viewW()) < 1 && vbOk(), JSON.stringify(rectOf(cv)));
    clickNode('txt');
    eq('…箱を押しても、どちらの欄も出ない (印だけ)', [editShown(), dOpen(), waiting('edit'), waiting('detail')], [false, false, true, true]);
    ok('No canvas-only state leaked into the saved edits', !Object.keys(localStorage).some(k => k.startsWith('pjpd:') && /fold/.test(localStorage.getItem(k))), Object.keys(localStorage).join());
  }

  // Steps and folding: the step text goes with the description panel; its lock is for clicks on nodes only.
  function foldSteps() {
    setLang('ja');
    eq('手順のある図ではつまみが出る (説明は api にだけ)', gripOf('detail').hidden, false);
    key('ArrowRight');
    eq('手順 1 の本文が出る', [dOpen(), sBtn('stepTextBtn').getAttribute('aria-pressed')], [true, 'true']);
    tabOf('detail').click();
    eq('つまみで手順の本文も一緒に畳む', [dOpen(), waiting('detail'), sBtn('stepTextBtn').getAttribute('aria-pressed')], [false, true, 'false']);
    key('ArrowRight');
    eq('畳んだまま手順を進めても出てこない (印は残る)', [textOf(sBtn('stepCount')), dOpen(), waiting('detail')], ['2 / 4', false, true]);
    sBtn('stepTextBtn').click();
    eq('「本文」ボタンで手順の本文が出る (畳むのが外れる)', [dOpen(), document.getElementById('detailTitle').textContent, sBtn('stepTextBtn').getAttribute('aria-pressed'), savedFold().detail.fold],
      [true, 'API を呼ぶ', 'true', false]);
    lockOf('detail').click();
    sBtn('stepTextBtn').click();
    sBtn('stepTextBtn').click();
    eq('lock は手順の本文には効かない (「本文」ボタンのまま)', dOpen(), true);
    tabOf('detail').click();
    key('ArrowLeft');
    clickNode('api');
    eq('lock 中に畳むと、説明のある箱を押しても手順を戻しても出てこない', [textOf(sBtn('stepCount')), dOpen(), waiting('detail')], ['1 / 4', false, true]);
    tabOf('detail').click();
    eq('…つまみを押すと、選んだ箱の説明が出る', [dOpen(), document.getElementById('detailTitle').textContent], [true, 'api']);
    gEl('detailClose').click();
    eq('…✕ で手順の本文に戻る', [dOpen(), document.getElementById('detailTitle').textContent], [true, 'ページを開く']);
    lockOf('detail').click();
    esc(); esc();
  }

  // Phone width (500px window pinned to 375px): the grips sit side by side on the bottom edge of the canvas row and point
  // down to fold, up to show.
  function foldPhone() {
    document.documentElement.style.width = '375px';
    window.dispatchEvent(new Event('resize'));
    fit();
    const sticksOut = () => [...document.querySelectorAll('#app > *, #detailPanel *, .fold-grip *')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).width > 0 && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    eq('Pinned to a phone width', Math.round(viewW()), 375);
    const wrap = () => rectOf(document.getElementById('canvasWrap'));
    clickNode('txt');
    ok('Phone: both grips sit on the bottom edge of the canvas row, side by side, on screen',
      ['detail', 'edit'].every(p => Math.abs(rectOf(tabOf(p)).bottom - wrap().bottom) < 1 && inView(tabOf(p)) && inView(lockOf(p)) && shown(tabOf(p)))
        && !overlap(gripRect('detail'), gripRect('edit')) && gripRect('detail').right <= gripRect('edit').left,
      JSON.stringify({ d: gripRect('detail'), e: gripRect('edit'), wrap: wrap() }));
    ok('Phone: the grips are drawn above the description', tabOf('detail').contains(document.elementFromPoint(rectOf(tabOf('detail')).left + 24, rectOf(tabOf('detail')).bottom - 6)));
    eq('Phone: nothing sticks out to the right', sticksOut(), []);
    const h0 = wrap().height;
    tabOf('edit').click();
    ok('Phone: folding the side panel gives its row to the canvas', !editShown() && wrap().height > h0 + 200 && Math.abs(wrap().bottom - window.innerHeight) < 1, `${h0} → ${wrap().height}`);
    tabOf('detail').click();
    ok('Phone: with both folded the canvas shows and the grips stay on screen', !dOpen() && ['detail', 'edit'].every(p => inView(tabOf(p)) && Math.abs(rectOf(tabOf(p)).bottom - window.innerHeight) < 1),
      JSON.stringify({ d: gripRect('detail'), e: gripRect('edit') }));
    eq('Phone: folded, nothing sticks out to the right', sticksOut(), []);
    tabOf('edit').click(); tabOf('detail').click();
    eq('Phone: the grips bring both back', [editShown(), dOpen()], [true, true]);
    document.documentElement.style.width = '';
  }

  // Edge kinds, edge descriptions, badges, icons, the "code" description format and the legend
  // (scripts/fixtures/expressive.json, run with a NetLog: no *.probe.invalid host may show up in it, while the page's own
  // control request must).
  async function expressive() {
    setLang('ja');
    new Image().src = 'http://expressive-control.invalid/c.png';
    const n = id => nodeById(id), ed = id => S.edges.find(x => x.id === id);
    const gOf = id => document.querySelector(`#cv [data-e="${id}"]`), lnOf = id => gOf(id).querySelector('path.ln');
    const styleOf = id => lnOf(id).getAttribute('style') || '';
    const markerOf = (id, end) => { const u = lnOf(id).getAttribute('marker-' + end); return u ? document.getElementById(u.slice(5, -1)) : null; };
    const shapeOf = m => m ? (m.firstElementChild.getAttribute('d') || m.firstElementChild.tagName) : null;
    const hex = c => { const d = document.createElement('div'); d.style.color = c; document.body.appendChild(d); const v = getComputedStyle(d).color; d.remove(); return v; };
    const strokeOf = id => hex(lnOf(id).style.stroke);
    const lblOf = id => gOf(id) && gOf(id).querySelector('text');
    const onLine = id => { const e = ed(id), p = edgePoly(e, n(e.from), n(e.to), null), a = p[0], b = p[1]; return toClient((a.x + b.x) / 2, (a.y + b.y) / 2); };
    const pressEdge = id => { fresh(); press(onLine(id)); };
    const pressLabel = id => { fresh(); press(centerOf(lblOf(id))); };
    const undo = () => { blur(); key('z', { ctrl: true }); };
    const errsOf = d => { try { const errs = [], k = makeKinds(d.kinds, errs), ek = makeEdgeKinds(d.edgeKinds, errs); normalize(d, k, { edgeKinds: ek, errs }); return []; } catch (x) { return [].concat(x); } };
    const errHas = (name, d, part) => { const es = errsOf(d); ok(name, es.some(m => m.includes(part)), es.join(' / ')); };
    const AB = { nodes: [{ id: 'a' }, { id: 'b' }] };

    // 1. Reading and checking
    eq('線の種類を読む (既定: 実線・1.5px・始まりの印なし・終わりは矢印)', EDGE_KINDS.unused, { name: '使わない種類', color: null, dark: null, line: 'solid', width: 1.5, start: 'none', end: 'arrow' });
    eq('線の種類の値', [EDGE_KINDS.allow.width, EDGE_KINDS.deny.line, EDGE_KINDS.deny.end, EDGE_KINDS.sync.start, EDGE_KINDS.attach.line], [2, 'dashed', 'cross', 'arrow', 'dotted']);
    eq('線は種類と説明を持つ (無いものは持たない)', [ed('e-trust').kind, ed('e-trust').detailFormat, 'kind' in ed('e-call'), 'detail' in ed('e-call'), ed('e-allow').detail.startsWith('読み取り')], ['trust', 'code', false, false, true]);
    eq('札は文字列と {text, color} のまま', n('app').badges, ['MFA', { text: '公開', color: '#dc2626' }, { text: '暗号化', color: '#fde68a' }]);
    eq('アイコン: 箱のもの (SVG) と種類のもの (SVG・PNG の data: URI)', [n('role').icon.startsWith('<svg'), KINDS.svc.icon.startsWith('<svg'), KINDS.store.icon.startsWith('data:image/png'), 'icon' in KINDS.user], [true, true, true, false]);
    const plain = normalize({ nodes: [{ id: 'a', kind: 'svc', x: 0, y: 0 }, { id: 'b', kind: 'svc', x: 300, y: 0 }], edges: [['a', 'b', 'x']] }, KINDS);
    eq('新しい欄の無い箱と線は前と同じ形 (保存の base が変わらない)', [Object.keys(plain.nodes[0]), Object.keys(plain.edges[0])],
      [['id', 'label', 'sub', 'kind', 'x', 'y', 'w', 'h', 'status', 'note'], ['id', 'from', 'to', 'label', 'dashed', 'status', 'note']]);
    errHas('知らない線の種類は誤り', { ...AB, edgeKinds: { allow: {} }, edges: [{ from: 'a', to: 'b', kind: 'nope' }] }, '線「e0」の種類「nope」は edgeKinds にありません (使える種類: allow)');
    errHas('edgeKinds の無い図で線の種類を書くのも誤り', { ...AB, edges: [{ from: 'a', to: 'b', kind: 'allow' }] }, '(使える種類: なし)');
    errHas('edgeKinds が配列なら誤り', { ...AB, edgeKinds: [] }, 'edgeKinds (線の種類) は');
    errHas('線の種類がオブジェクトでなければ誤り', { ...AB, edgeKinds: { x: 'red' } }, '線の種類「x」は { … } のオブジェクト');
    errHas('線の種類の色が読めなければ誤り', { ...AB, edgeKinds: { x: { color: 'url(#a)' } } }, '線の種類「x」の color「url(#a)」が色として読めません');
    errHas('線の種類の line は 3 つのどれか', { ...AB, edgeKinds: { x: { line: 'wavy' } } }, '線の種類「x」の line は "solid"・"dashed"・"dotted"');
    errHas('線の種類の width は 0.5〜6 の数', { ...AB, edgeKinds: { x: { width: 9 } } }, '線の種類「x」の width は 0.5 から 6');
    errHas('…文字列の数も誤り', { ...AB, edgeKinds: { x: { width: '2' } } }, '線の種類「x」の width');
    errHas('線の種類の印は決まった名前', { ...AB, edgeKinds: { x: { end: 'star' } } }, '線の種類「x」の end は "arrow"・"open"・"cross"・"circle"・"diamond"・"bar"・"none"');
    errHas('札が配列でなければ誤り', { nodes: [{ id: 'a', badges: 'MFA' }] }, '箱「a」の badges (札) は');
    errHas('文字の無い札は誤り', { nodes: [{ id: 'a', badges: [{ color: '#fff' }] }] }, '箱「a」の badges (札) は');
    errHas('空の札は誤り', { nodes: [{ id: 'a', badges: [' '] }] }, '箱「a」の badges (札) は');
    errHas('札の色が読めなければ誤り', { nodes: [{ id: 'a', badges: [{ text: 'x', color: 'url(#a)' }] }] }, '箱「a」の札の color「url(#a)」');
    errHas('外の URL のアイコンは誤り (読みに行かない)', { nodes: [{ id: 'a', icon: 'https://example.com/i.svg' }] }, '箱「a」の icon は');
    errHas('javascript: のアイコンも誤り', { nodes: [{ id: 'a', icon: 'javascript:alert(1)' }] }, '箱「a」の icon は');
    errHas('種類のアイコンも検証する', { kinds: { k: { icon: 'http://example.com/i.png' } }, nodes: [{ id: 'a', kind: 'k' }] }, '種類「k」の icon は');
    errHas('線の説明の形式も検証する', { ...AB, edges: [{ from: 'a', to: 'b', detail: 'x', detailFormat: 'md' }] }, '線「e0」の detailFormat は "text"・"html"・"code"');
    errHas('線の説明は文字列', { ...AB, edges: [{ from: 'a', to: 'b', detail: 1 }] }, '線「e0」の detail (説明) は文字列');
    errHas('legend は true か false', { ...AB, legend: 'yes' }, 'legend (凡例) は true か false');
    eq('誤りはまとめて出す', errsOf({ edgeKinds: { x: { line: 'wavy' } }, nodes: [{ id: 'a', icon: 'x' }], legend: 1 }).length, 3);
    eq('data: の画像と SVG のマークアップだけをアイコンにする', ['<svg viewBox="0 0 1 1"></svg>', '<?xml version="1.0"?><svg></svg>', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/webp;base64,AA',
      'data:text/html,<svg></svg>', '<div><svg></svg></div>', 'https://example.com/a.png', '<svg>', ''].map(okIcon), [true, true, true, true, false, false, false, false, false]);
    const t0 = performance.now(), evil = ['<!---->'.repeat(30) + 'x', '<!--'.repeat(5000) + 'x', '<!-- a --'.repeat(3000), '<svg>' + '<!--'.repeat(5000)].map(okIcon), took = performance.now() - t0;
    ok('アイコンの検査は細工した文字列でも速い (コメントの繰り返しで遅くならない)', took < 200 && evil.every(v => v === false), `${Math.round(took)}ms ${JSON.stringify(evil)}`);
    eq('コメントの後の SVG はアイコン', okIcon('<!-- a --><!-- b --> <svg viewBox="0 0 1 1"></svg>'), true);

    // 2. Edges of a kind on screen
    eq('種類の線は種類の色と太さ', [strokeOf('e-allow'), lnOf('e-allow').style.strokeWidth], [hex('#047857'), '2px']);
    eq('…レイヤーの色より種類の色', ed('e-allow').layers, ['iam']);
    const mAllow = markerOf('e-allow', 'end');
    eq('種類の線の矢じりは px で、線の太さに合わせる (2px なら 16px)', [mAllow.getAttribute('markerUnits'), mAllow.getAttribute('markerWidth'), shapeOf(mAllow), markerOf('e-allow', 'start')], ['userSpaceOnUse', '16', 'M0,0 L10,5 L0,10 z', null]);
    eq('拒否: 破線と ✕ の印', [/stroke-dasharray:6 4/.test(styleOf('e-deny')), shapeOf(markerOf('e-deny', 'end'))], [true, 'M2,2 L8,8 M8,2 L2,8']);
    eq('信頼: 破線と開いた矢じり', [/stroke-dasharray:6 4/.test(styleOf('e-trust')), shapeOf(markerOf('e-trust', 'end'))], [true, 'M1,1 L9,5 L1,9']);
    eq('付与: dashed:true は種類の点線より先 (破線)、印は丸', [/stroke-dasharray:6 4/.test(styleOf('e-attach')), shapeOf(markerOf('e-attach', 'end'))], [true, 'circle']);
    eq('複製: 両端に矢じり', [shapeOf(markerOf('e-sync', 'start')), shapeOf(markerOf('e-sync', 'end'))], ['M0,0 L10,5 L0,10 z', 'M0,0 L10,5 L0,10 z']);
    eq('種類の無い線は前のまま (style なし、既定の矢じり)', [lnOf('e-call').getAttribute('style'), lnOf('e-call').getAttribute('marker-end'), gOf('e-call').classList.contains('ek')], [null, 'url(#arr)', false]);
    const dotted = edgeKindLook({ status: 'keep' }, EDGE_KINDS.attach, { pal: { edge: '#000', dark: false } });
    eq('点線は丸い点で、2px 以上の太さ', [dotted.dash, dotted.cap, dotted.width], ['0 5', 'round', 2]);
    ed('e-deny').status = 'new'; render();
    eq('印 (新) の線は印の色で、2.2px 以上', [strokeOf('e-deny'), lnOf('e-deny').style.strokeWidth, shapeOf(markerOf('e-deny', 'end'))], [hex(cssv('--s-new')), '2.2px', 'M2,2 L8,8 M8,2 L2,8']);
    ed('e-deny').status = 'remove'; render();
    eq('印 (消) の線は 3 4 の破線', /stroke-dasharray:3 4/.test(styleOf('e-deny')), true);
    ed('e-deny').status = 'keep'; render();
    pressEdge('e-allow');
    eq('選んだ種類の線は選択の色で、2.5px 以上', [sel, strokeOf('e-allow'), lnOf('e-allow').style.strokeWidth], [{ t: 'e', id: 'e-allow' }, hex(cssv('--accent')), '2.5px']);
    fresh(); press(emptyPoint());
    eq('空いた所を押すと線の選択が外れる', sel, null);
    setTheme('dark');
    eq('暗いテーマでは種類の dark の色', strokeOf('e-allow'), hex('#34d399'));
    setTheme('system');

    // 3. Badges and icons
    const bdg = [...document.querySelectorAll('[data-n="app"] text.bdg')];
    eq('札は箱の中に、書いた順に並ぶ', bdg.map(t => t.textContent), ['MFA', '公開', '暗号化']);
    eq('札の文字は札の色に合わせて白か黒', bdg.map(t => hex(t.style.fill)), [hex('#ffffff'), hex('#ffffff'), hex('#1e293b')]);
    const app = n('app'), bRects = [...document.querySelectorAll('[data-n="app"] rect.bdg')].map(r => r.getBBox());
    ok('札は箱の下端に沿い、箱からはみ出さない', bRects.every(b => b.y + b.height <= app.y + app.h - 3.5 && b.y >= app.y && b.x >= app.x && b.x + b.width <= app.x + app.w), JSON.stringify(bRects));
    const many = nodeParts({ x: 0, y: 0, w: 120, h: 90, badges: ['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee'] }, null), ys = many.badges.map(x => x.y);
    ok('入りきらない札は上の行へ折り返し、書いた順に上の行から並ぶ', new Set(ys).size >= 2 && ys.every((y, i) => i === 0 || y >= ys[i - 1]) && many.badges.every(x => x.x >= 6 && x.x + x.w <= 114 && x.y + BADGE_H <= 86) && many.ty < 45,
      JSON.stringify(many));
    const appLabel = document.querySelector('[data-n="app"] text[font-weight="700"]');
    ok('札のある箱は文字を上へ寄せる', +appLabel.getAttribute('y') < app.y + app.h / 2, appLabel.getAttribute('y'));
    const roleImg = document.querySelector('[data-n="role"] image.nicon'), appImg = document.querySelector('[data-n="app"] image.nicon'), bucketImg = document.querySelector('[data-n="bucket"] image.nicon');
    eq('アイコンは画像 (data: の URI) として描く', [roleImg.getAttribute('href').startsWith('data:image/svg+xml;charset=utf-8,'), bucketImg.getAttribute('href').startsWith('data:image/png;base64,')], [true, true]);
    ok('xmlns の無い SVG には名前空間を足す', decodeURIComponent(appImg.getAttribute('href').split(',').slice(1).join(',')).startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox'), appImg.getAttribute('href'));
    eq('アイコンの SVG はページの DOM に入らない', document.querySelectorAll('#cv [data-n] svg, #cv [data-n] rect[fill="#2563eb"]').length, 0);
    const role = n('role'), rb = roleImg.getBBox(), roleLabel = document.querySelector('[data-n="role"] text[font-weight="700"]');
    ok('アイコンは箱の左に、文字はその右に寄る', rb.x >= role.x && rb.x + rb.width < role.x + 50 && +roleLabel.getAttribute('x') > role.x + role.w / 2, JSON.stringify([rb, roleLabel.getAttribute('x')]));
    ok('説明の 📄 の印もアイコンの右', dMark('role').getBBox().x >= rb.x + rb.width, JSON.stringify(dMark('role').getBBox()));
    const user = n('user'), userLabel = document.querySelector('[data-n="user"] text[font-weight="700"]');
    eq('アイコンも札も無い箱は前の置き方 (文字は真ん中)', [+userLabel.getAttribute('x'), +userLabel.getAttribute('y')], [user.x + user.w / 2, user.y + user.h / 2 + 4]);

    // 4. Descriptions of edges
    eq('説明のある線のラベルに 📄 が付き、押せる', [lblOf('e-allow').textContent, gOf('e-allow').classList.contains('has-detail'), getComputedStyle(lblOf('e-allow')).pointerEvents, gOf('e-call').classList.contains('has-detail')],
      ['s3:GetObject 📄', true, 'auto', false]);
    pressEdge('e-allow');
    eq('説明のある線を押すと説明の欄が開く', [sel, dOpen(), document.getElementById('detailTitle').textContent, document.getElementById('detailFmt').textContent],
      [{ t: 'e', id: 'e-allow' }, true, 'app-role → bucket (s3:GetObject)', 'テキスト']);
    eq('テキストの説明の URL はリンク', [...document.querySelectorAll('#detailBody a')].map(a => [a.href, a.target]), [['https://docs.example.com/policy', '_blank']]);
    esc();
    eq('Esc で線の説明を閉じる (選択は残る)', [dOpen(), sel], [false, { t: 'e', id: 'e-allow' }]);
    esc();
    pressLabel('e-deny');
    const f = dFrame();
    eq('ラベルを押しても線を選んで開く。HTML の説明は閉じた枠だけ', [sel, !!f, f && f.getAttribute('sandbox'), f && f.getAttribute('csp')], [{ t: 'e', id: 'e-deny' }, true, DETAIL_SANDBOX.join(' '), DETAIL_CSP]);
    pressLabel('e-trust');
    const code = document.querySelector('#detailBody pre.dp-code');
    eq('コードの説明: JSON は字下げして色分け', [document.getElementById('detailFmt').textContent, !!code && code.textContent.includes('\n  "Statement": ['), code && code.querySelectorAll('.ck').length > 0, code && [...code.querySelectorAll('.c-allow')].map(s => s.textContent)],
      ['コード', true, true, ['"Allow"']]);
    eq('…本文は HTML として読まない (要素は span だけ)', [...new Set([...code.querySelectorAll('*')].map(x => x.localName))], ['span']);
    eq('コードの説明は書いた字面のまま字下げする (数の桁・重複したキー・空の {} [] も)', detailCodeEl('{"n":12345678901234567890,"d":1.50,"k":1,"k":2,"e":{},"a":[],"s":"\\u0041"}').textContent,
      '{\n  "n": 12345678901234567890,\n  "d": 1.50,\n  "k": 1,\n  "k": 2,\n  "e": {},\n  "a": [],\n  "s": "\\u0041"\n}');
    pressEdge('e-call');
    eq('説明の無い線を押すと説明の欄は閉じる', [sel, dOpen()], [{ t: 'e', id: 'e-call' }, false]);
    // The grip and the lock of the description panel work for edges as for nodes
    const gripD = document.getElementById('gripDetail'), tabD = document.getElementById('foldDetail'), lockD = document.getElementById('lockDetail');
    const allNodes = S.nodes;
    S.nodes = allNodes.map(x => { const { detail, ...rest } = x; return rest; }); renderGrips();
    const gripForEdges = !gripD.hidden;
    S.nodes = allNodes; renderGrips();
    eq('説明の欄のつまみは、線にだけ説明がある図でも出る', gripForEdges, true);
    lockD.click();
    pressEdge('e-allow');
    eq('lock 中: 説明のある線を押しても説明の欄は出ず、つまみに点が付く', [sel, dOpen(), gripD.classList.contains('waiting'), tabD.getAttribute('aria-label')],
      [{ t: 'e', id: 'e-allow' }, false, true, '説明の欄を出す (説明あり)']);
    tabD.click();
    eq('…つまみを押すと、その線の説明が開く', [dOpen(), detailFor, document.getElementById('detailTitle').textContent], [true, { t: 'e', id: 'e-allow' }, 'app-role → bucket (s3:GetObject)']);
    tabD.click();
    eq('つまみで畳んでも、線の説明は残る', [dOpen(), detailFor, gripD.classList.contains('waiting')], [false, { t: 'e', id: 'e-allow' }, true]);
    lockD.click();
    pressLabel('e-trust');
    eq('lock なし: 畳んだ後に説明のある線を押すと、欄が出てその線の説明になる', [dOpen(), detailFor, JSON.parse(localStorage.getItem('pjpd/panels')).detail],
      [true, { t: 'e', id: 'e-trust' }, { fold: false, lock: false }]);
    pressEdge('e-call');
    clickNode('role');
    const roleCode = document.querySelector('#detailBody pre.dp-code');
    eq('箱のコードの説明: Effect の Allow と Deny を色分け', [roleCode && [...roleCode.querySelectorAll('.c-allow, .c-deny')].map(s => s.className + ' ' + s.textContent)], [['cs c-allow "Allow"', 'cs c-deny "Deny"']]);
    esc();
    clickNode('replica');
    const raw = document.querySelector('#detailBody pre.dp-code');
    eq('JSON として読めないコードは、そのまま等幅で', [raw && raw.classList.contains('dp-raw'), raw && raw.textContent, raw && raw.children.length], [true, 'Version: 2012-10-17\n# not JSON', 0]);
    esc(); esc(); fit();

    // 5. The side panel: an edge's kind and description, a node's badges
    pressEdge('e-call');
    const kindSel = panel.querySelector('select[data-f="kind"]');
    eq('線の横の欄に種類の select ((なし) と edgeKinds)', [...kindSel.options].map(o => [o.value, o.textContent]),
      [['', '(なし)'], ['allow', '許可'], ['deny', '拒否'], ['trust', '信頼 (AssumeRole)'], ['attach', '付与'], ['sync', '複製'], ['unused', '使わない種類']]);
    kindSel.focus(); kindSel.value = 'deny'; kindSel.dispatchEvent(new Event('change', { bubbles: true }));
    eq('種類を選ぶと線が変わる', [ed('e-call').kind, shapeOf(markerOf('e-call', 'end'))], ['deny', 'M2,2 L8,8 M8,2 L2,8']);
    const kindSel2 = panel.querySelector('select[data-f="kind"]');
    blur(); kindSel2.focus(); kindSel2.value = ''; kindSel2.dispatchEvent(new Event('change', { bubbles: true }));
    eq('(なし) で kind を外す', 'kind' in ed('e-call'), false);
    undo();
    eq('Ctrl+Z で戻る', ed('e-call').kind, 'deny');
    undo();
    eq('…もう一度で種類の無い線', 'kind' in ed('e-call'), false);
    pressEdge('e-call');
    const fmtSel = panel.querySelector('select[data-f="detailFormat"]'), ta = panel.querySelector('textarea[data-f="detail"]');
    eq('線の説明の編集 (形式はテキスト・HTML・コード)', [[...fmtSel.options].map(o => o.value), panel.textContent.includes('説明 (線を押すと図の右に開く)')], [['text', 'html', 'code'], true]);
    ta.focus(); typeIn(ta, '{"a": 1}');
    eq('書くと線に説明が入り、ラベルに 📄', [ed('e-call').detail, lblOf('e-call').textContent], ['{"a": 1}', 'HTTPS 📄']);
    fmtSel.focus(); fmtSel.value = 'code'; fmtSel.dispatchEvent(new Event('change', { bubbles: true }));
    eq('形式をコードにすると等幅、説明もコードの説明', [ed('e-call').detailFormat, ta.classList.contains('mono'), panel.querySelector('.detail-hint').textContent], ['code', true, T('detailHintCode')]);
    panel.querySelector('[data-act="showDetail"]').click();
    eq('「説明の欄で見る」で線の説明を開く', [dOpen(), !!document.querySelector('#detailBody pre.dp-code .cn')], [true, true]);
    undo(); undo();
    eq('線の説明も Ctrl+Z で戻る', ['detail' in ed('e-call'), 'detailFormat' in ed('e-call')], [false, false]);
    esc(); esc(); fit();
    clickNode('app');
    const bIn = panel.querySelector('input[data-f="badges"]');
    eq('箱の横の欄に札 (、で区切る)', bIn.value, 'MFA, 公開, 暗号化');
    bIn.focus(); typeIn(bIn, '暗号化、外部 ,MFA');
    eq('書いた札: 前からある札は色を残し、新しい札は文字列', n('app').badges, [{ text: '暗号化', color: '#fde68a' }, '外部', 'MFA']);
    typeIn(bIn, '暗号化、外, MFA');
    typeIn(bIn, '暗号化、外部, MFA, 公開');
    eq('打ちながら消して戻した札も、入力を始めたときの色に戻る', n('app').badges, [{ text: '暗号化', color: '#fde68a' }, '外部', 'MFA', { text: '公開', color: '#dc2626' }]);
    typeIn(bIn, ' ');
    eq('空にすると札を外す', 'badges' in n('app'), false);
    undo();
    eq('札も Ctrl+Z で戻る', n('app').badges, ['MFA', { text: '公開', color: '#dc2626' }, { text: '暗号化', color: '#fde68a' }]);
    esc(); esc();

    // 6. Export Diff, Export JSON, saved edits
    ed('e-trust').kind = 'allow'; n('app').badges = ['MFA']; n('user').icon = '<svg viewBox="0 0 2 2"></svg>'; ed('e-call').detail = '説明';
    S.edges.push({ id: 'e-new', from: 'app', to: 'replica', label: '', dashed: false, status: 'new', note: '', kind: 'deny' });
    const diff = diffText();
    ok('変更点: 線の種類の変更・札・アイコン・線の説明・足した線の種類', ['種類 信頼 (AssumeRole)→許可', '札 MFA、公開、暗号化→MFA', '**利用者**: アイコンを足した', '利用者 → app (HTTPS): 説明を足した', '- app → replica [種類: 拒否]'].every(s => diff.includes(s)), diff);
    const x = exportData();
    eq('JSON を出す: edgeKinds と、線の種類・説明、箱の札・アイコン', [JSON.stringify(x.edgeKinds) === JSON.stringify(DATA.edgeKinds), x.edges.find(e => e.id === 'e-trust').kind, x.edges.find(e => e.id === 'e-allow').detail.startsWith('読み取り'),
      x.nodes.find(v => v.id === 'app').badges, x.nodes.find(v => v.id === 'user').icon, 'legend' in x], [true, 'allow', true, ['MFA'], '<svg viewBox="0 0 2 2"></svg>', false]);
    save();
    const saved = JSON.parse(localStorage.getItem(KEY)).state;
    eq('ブラウザの保存も種類・札・アイコンを持つ', [saved.edges.find(e => e.id === 'e-new').kind, saved.nodes.find(v => v.id === 'app').badges, !!saved.nodes.find(v => v.id === 'user').icon], ['deny', ['MFA'], true]);
    loadDocument(clone(x), { mode: 'new', restoreSaved: false });
    eq('出した JSON を読み直すと同じ JSON', JSON.stringify(exportData()), JSON.stringify(x));

    // 7. The legend
    const legendNames = () => [...document.querySelectorAll('#legendBody text')].map(t => t.textContent);
    loadDocument(clone(window.__expressive), { mode: 'new', restoreSaved: false });
    eq('凡例: 線の種類を使う図では既定で出す', [document.getElementById('legendBox').hidden, bLegend.classList.contains('on'), bLegend.getAttribute('aria-pressed')], [false, true, 'true']);
    eq('凡例に並ぶのは、描いている箱の種類・線の種類・色のあるレイヤー (使わない種類は出さない)', legendNames(), ['利用者', 'サービス', '保管', '許可', '拒否', '信頼 (AssumeRole)', '付与', '複製', '権限']);
    bLegend.click();
    eq('「凡例」で隠し、図ごとに覚える', [document.getElementById('legendBox').hidden, JSON.parse(localStorage.getItem(VIEW_KEY)).legend], [true, false]);
    bLegend.click();
    eq('もう一度で出す', [document.getElementById('legendBox').hidden, JSON.parse(localStorage.getItem(VIEW_KEY)).legend], [false, true]);
    legendClose.click();
    eq('✕ でも隠す', document.getElementById('legendBox').hidden, true);
    bLegend.click();
    soloLayer('iam'); setHiddenMode('hide');
    eq('凡例はレイヤーで描いているものだけ', legendNames(), ['サービス', '保管', '許可', '権限']);
    setHiddenMode('dim'); setAllLayers();
    ed('e-call').status = 'change'; render();
    eq('印 (新・変・消) を使えば凡例に入る', legendNames().slice(-1), ['変える']);
    ed('e-call').status = 'keep'; render();
    const fr = contentBox(S), svg0 = imageSvg(S, fr), svg1 = imageSvg(S, fr, null, null, true), of = imageFrame(S, fr, null, true);
    const vb = s => new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('svg').getAttribute('viewBox');
    eq('画像: 凡例なしは前と同じ枠、凡例ありは下に足す', [svg0.includes('class="legend"'), vb(svg0) === `${fr.x} ${fr.y} ${fr.w} ${fr.h}`, svg1.includes('<g class="legend"'), of.y === fr.y && of.h > fr.h && of.w >= fr.w, vb(svg1) === `${of.x} ${of.y} ${of.w} ${of.h}`],
      [false, true, true, true, true]);
    ok('画像の凡例は英語の書き出しで英語の題', imageSvg(S, fr, { all: true, lang: 'en' }, null, true).includes('>Legend</text>') && svg1.includes('>凡例</text>'));
    ok('画像の凡例の線の種類には印も描く', /<g class="legend"[\s\S]*M2,2 L8,8 M8,2 L2,8[\s\S]*<\/g>/.test(svg1));
    document.getElementById('bImg').click();
    const lgBox = document.getElementById('imgLegend');
    eq('「画像を出す」の「凡例を入れる」は画面の凡例と同じで始まる', [lgBox.checked, document.getElementById('imgInfo').textContent.includes('凡例の分、図の下に'), imgCur.fr.h > fr.h], [true, true, true]);
    lgBox.checked = false; lgBox.dispatchEvent(new Event('change'));
    eq('外すと凡例の無い画像になる', [imgCur.fr.h, imgCur.svg.includes('class="legend"')], [fr.h, false]);
    closeImage();
    const png = await svgToCanvas(svg1, of.w, of.h).then(c => c.toDataURL('image/png').length, er => 'error ' + er.message);
    ok('アイコンと凡例の入った画像を PNG にできる (canvas が汚れない)', typeof png === 'number' && png > 1000, png);
    loadDocument(Object.assign(clone(window.__expressive), { legend: false }), { mode: 'new', restoreSaved: false });
    eq('JSON の legend: false は既定で隠す。JSON を出すにも残る', [document.getElementById('legendBox').hidden, exportData().legend, legendOn()], [true, false, false]);
    loadDocument(Object.assign(clone(sampleDataOf(SAMPLES[0])), { legend: true }), { mode: 'new', restoreSaved: false });
    eq('線の種類を使わない図でも legend: true なら出す', [document.getElementById('legendBox').hidden, legendNames().slice(0, 2)], [false, ['利用者', '入口']]);
    loadDocument(clone(sampleDataOf(SAMPLES[0])), { mode: 'new', restoreSaved: false });
    eq('線の種類を使わない図は既定で凡例を出さない (前の見た目のまま)', [document.getElementById('legendBox').hidden, bLegend.classList.contains('on')], [true, false]);
    setLang('en');
    eq('The button follows the language', [bLegend.textContent, legendClose.getAttribute('aria-label')], ['Legend', 'Hide the legend']);
    setLang('ja');

    // 8. Auto-routing: a mark at the start keeps a straight run there too; kinds without one route as before
    const hb = (id, x, y) => ({ id, label: id, sub: '', kind: 'svc', x, y, w: 170, h: 60, status: 'keep', note: '' });
    const diag = kind => { const st = { groups: [], nodes: [hb('a', 0, 0), hb('b', 320, 160)], edges: [{ id: 'd', from: 'a', to: 'b', label: '', dashed: false, status: 'keep', note: '', ...(kind ? { kind } : {}) }] }; autoRouteEdges(st); return st; };
    loadDocument(clone(window.__expressive), { mode: 'new', restoreSaved: false });
    const both = diag('sync'), firstRun = st => { const e = st.edges[0], p = edgePoly(e, st.nodes[0], st.nodes[1], null); return Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y); };
    ok('両端に印のある線: 始まりにも矢じりより長い直線 (ARROW_MIN 以上)', firstRun(both) >= ARROW_MIN && headRun(both, both.edges[0]).run >= ARROW_MIN,
      JSON.stringify([firstRun(both), headRun(both, both.edges[0]).run, firstRun(diag(null))]));
    eq('始まりに印の無い種類の線は、種類の無い線と同じ経路', routesOf(diag('allow')), routesOf(diag(null)));
    // Passing edge near a start marker (bidirectional arrow kind 'sync') must keep clear of the start arrowBox too
    const startMarkSt = {
      groups: [],
      nodes: [
        hb('top', 240, 20), hb('a', 240, 160), hb('bot', 240, 300),
        hb('b', 520, 160),
        { id: 'wl1', label: 'WL1', sub: '', kind: 'svc', x: 20, y: 120, w: 140, h: 50, status: 'keep', note: '' },
        { id: 'wl2', label: 'WL2', sub: '', kind: 'svc', x: 20, y: 210, w: 140, h: 50, status: 'keep', note: '' }
      ],
      edges: [
        { id: 'sm_sync', from: 'a', to: 'b', label: '', dashed: false, status: 'keep', note: '', kind: 'sync' },
        { id: 'sm_l1', from: 'wl1', to: 'a', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'sm_l2', from: 'wl2', to: 'a', label: '', dashed: false, status: 'keep', note: '' },
        { id: 'sm_pass', from: 'top', to: 'bot', label: '', dashed: false, status: 'keep', note: '' }
      ]
    };
    autoRouteEdges(startMarkSt);
    const smPassE = startMarkSt.edges.find(e => e.id === 'sm_pass');
    const smPassPoly = edgePoly(smPassE, startMarkSt.nodes.find(n => n.id === 'top'), startMarkSt.nodes.find(n => n.id === 'bot'), null);
    ok('始点マーカー回避テスト: sm_pass が実際に a の右辺 (始点マーカー側) を通過する', smPassPoly.every(p => p.x >= 410), JSON.stringify(smPassPoly));
    eq('始点マーカー (双方向矢印) の脇を通る別エッジが始点 arrowBox に侵入しない',
      [checkOrthoAndNoPen(startMarkSt), borderHugs(startMarkSt), shortHeadRuns(startMarkSt, ARROW_MIN), markerHits(startMarkSt)],
      [{ nonOrtho: 0, pen: 0 }, [], [], []]);
    autoRouteEdges(S);
    eq('見本の図も自動配線の後、直交で箱を貫通しない', checkOrthoAndNoPen(S), { nonOrtho: 0, pen: 0 });
  }

  // Nested groups (groups[].parent for the layouts, nesting read from the positions) and group kinds (groupKinds,
  // groups[].kind) (scripts/fixtures/nested.json, also as window.__nested to load it again with other layouts).
  async function nested() {
    setLang('ja');
    const g = id => S.groups.find(x => x.id === id), n = id => nodeById(id);
    const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    const parents = () => { const p = groupParents(S.groups); return Object.fromEntries(S.groups.map(x => [x.id, p.get(x.id) ? p.get(x.id).id : null])); };
    const homes = () => Object.fromEntries(S.nodes.map(x => { const c = containing(x, S); return [x.id, c ? c.id : null]; }));
    const WANT = { acct: null, reg: 'acct', vpc: 'reg', pub: 'vpc', priv: 'vpc', iam: 'acct' };
    const HOME = { user: null, alb: 'pub', app: 'priv', db: 'priv', s3: 'reg', role: 'iam' };
    // Every group below the title of its outer group, groups with the same outer group apart, and no two nodes on each other.
    const tidyNest = () => {
      const p = groupParents(S.groups), bad = [];
      S.groups.forEach(x => { const o = p.get(x.id); if (o && x.y < o.y + 28) bad.push('title:' + x.id); });
      S.groups.forEach((a, i) => S.groups.forEach((b, j) => { if (j > i && p.get(a.id) === p.get(b.id) && !apart(a, b)) bad.push(a.id + '/' + b.id); }));
      S.nodes.forEach((a, i) => S.nodes.forEach((b, j) => { if (j > i && !apart(a, b)) bad.push(a.id + '/' + b.id); }));
      return bad;
    };
    const gEl = id => document.querySelector(`#cv .ghead[data-g="${id}"]`).parentNode;
    const body = id => gEl(id).querySelector('rect.gbody'), titleOf = id => gEl(id).querySelector('text');
    const head = id => toClient(g(id).x + g(id).w / 2, g(id).y + 12);
    const undo = () => { blur(); key('z', { ctrl: true }); };
    const load = layout => { loadDocument({ ...clone(window.__nested), layout }, { mode: 'new', restoreSaved: false }); fit(); };

    // 1. Reading and the layouts
    eq('入れ子: parent は自動配置にだけ使い、状態には残さない', S.groups.filter(x => 'parent' in x).map(x => x.id), []);
    eq('境界の種類を読む (グループの kind)', S.groups.map(x => x.kind || null), ['account', 'region', 'vpc', 'subnet', 'subnet', null]);
    for (const layout of ['lr', 'tb', 'tree']) {
      if (layout !== 'lr') load(layout);
      eq(`${layout}: parent のとおりに入れ子になる`, parents(), WANT);
      eq(`${layout}: 箱はそれぞれのグループに入る`, homes(), HOME);
      eq(`${layout}: 外の枠の題の下に入り、兄弟の枠と箱は重ならない`, tidyNest(), []);
      if (layout === 'tb') {
        const mid = (o, c) => Math.abs((o.x - c.x) - (c.x + c.w - o.x - o.w)) <= 1;
        eq('tb: 隣の枠の幅にそろえて広げた枠でも、箱は真ん中', [mid(n('alb'), g('pub')), mid(n('role'), g('iam'))], [true, true]);
      }
    }
    load('lr');
    const flat = { ...clone(window.__nested), groupKinds: undefined, groups: window.__nested.groups.map(({ parent, kind, ...x }) => x) };
    loadDocument(flat, { mode: 'new', restoreSaved: false });
    eq('parent の無い図は前と同じ並べ方 (グループは横に並ぶ)', [parents(), S.groups.every(x => x.y === 20)], [Object.fromEntries(S.groups.map(x => [x.id, null])), true]);
    load('lr');

    // 2. Errors
    const errsOf = d => { try { const errs = [], k = makeKinds(d.kinds, errs), ek = makeEdgeKinds(d.edgeKinds, errs), gk = makeGroupKinds(d.groupKinds, errs); normalize(d, k, { edgeKinds: ek, groupKinds: gk, errs }); return []; } catch (x) { return [].concat(x); } };
    const errHas = (name, d, part) => { const es = errsOf(d); ok(name, es.some(m => m.includes(part)), es.join(' / ')); };
    const N = [{ id: 'a' }];
    errHas('知らない parent は誤り', { nodes: N, groups: [{ id: 'g', parent: 'x' }] }, 'グループ「g」の parent「x」は groups にありません');
    errHas('自分を parent にするのは誤り', { nodes: N, groups: [{ id: 'g', parent: 'g' }] }, 'グループ「g」の parent が自分自身です');
    errHas('parent の輪は誤り', { nodes: N, groups: [{ id: 'g', parent: 'h' }, { id: 'h', parent: 'g' }] }, 'グループ「g」の parent をたどると自分に戻ります');
    errHas('知らない境界の種類は誤り', { nodes: N, groups: [{ id: 'g', kind: 'zone' }], groupKinds: { vpc: {} } }, 'グループ「g」の種類「zone」は groupKinds にありません (使える種類: vpc)');
    errHas('groupKinds はオブジェクト', { nodes: N, groupKinds: [] }, 'groupKinds (境界の種類) は');
    errHas('境界の種類もオブジェクト', { nodes: N, groupKinds: { a: 1 } }, '境界の種類「a」は { … } のオブジェクト');
    errHas('境界の種類の色', { nodes: N, groupKinds: { a: { fill: 'url(#a)' } } }, '境界の種類「a」の fill「url(#a)」が色として読めません');
    errHas('境界の種類の線種', { nodes: N, groupKinds: { a: { line: 'wavy' } } }, '境界の種類「a」の line は');
    errHas('境界の種類のアイコンも SVG か data: だけ', { nodes: N, groupKinds: { a: { icon: 'https://icons.example.com/a.svg' } } }, '境界の種類「a」の icon は');
    eq('座標で置く図 (keep) の parent は確かめるだけ', errsOf({ layout: 'keep', nodes: [{ id: 'a', x: 0, y: 0 }], groups: [{ id: 'g', x: 0, y: 0, parent: 'h' }, { id: 'h', x: 0, y: 0 }] }), []);

    // 3. Drawing: outer groups first; the frames, fills, lines, titles and icons of the kinds
    const order = [...document.querySelectorAll('#cv .ghead')].map(h => h.dataset.g);
    ok('外の枠から順に描く', ['acct', 'reg', 'vpc', 'pub'].every((id, i, a) => !i || order.indexOf(a[i - 1]) < order.indexOf(id)) && order.indexOf('vpc') < order.indexOf('priv') && order.indexOf('acct') < order.indexOf('iam'), order.join(','));
    eq('種類の枠: 色・太さ・線種・塗り (種類の無い枠は今のまま)', ['acct', 'reg', 'vpc', 'pub', 'iam'].map(id => body(id).getAttribute('style')),
      ['stroke:#be185d;stroke-width:1.5;stroke-dasharray:none', 'stroke:#0369a1;stroke-width:1.5;stroke-dasharray:4 3', 'stroke:#6d28d9;stroke-width:1.5;stroke-dasharray:none;fill:#f5f3ff',
        'stroke:#4d7c0f;stroke-width:2;stroke-dasharray:0 3.5;stroke-linecap:round;fill:#f7fee7', null]);
    const icon = gEl('acct').querySelector('image.gicon');
    eq('種類のアイコンは左上に画像で描き、題はその右へ', [!!icon && icon.getAttribute('href').startsWith('data:image/svg+xml'), +titleOf('acct').getAttribute('x') - g('acct').x, +titleOf('reg').getAttribute('x') - g('reg').x, !!gEl('reg').querySelector('image')],
      [true, 30, 10, false]);
    eq('題の色も種類の色', [titleOf('vpc').getAttribute('style'), titleOf('iam').getAttribute('style')], ['fill:#6d28d9', null]);
    ok('アイコンの分だけ、題の幅も広く測る', groupTitleW(g('acct')) >= groupTitleW({ label: g('acct').label }) + GICON, String(groupTitleW(g('acct'))));
    setTheme('dark');
    eq('暗い表示: dark と fillDark (fillDark の無い種類は、表示の既定の塗り)', [body('vpc').getAttribute('style'), body('pub').getAttribute('style')],
      ['stroke:#a78bfa;stroke-width:1.5;stroke-dasharray:none;fill:#1e1633', 'stroke:#4d7c0f;stroke-width:2;stroke-dasharray:0 3.5;stroke-linecap:round']);
    setTheme('system');
    const svg = new DOMParser().parseFromString(imageSvg(S, contentBox(S)), 'image/svg+xml'), rects = [...svg.querySelectorAll('g.grp')].map(x => x.querySelector('rect'));
    eq('画像も外の枠から、種類の色・線種・塗りで描く', [svg.querySelector('parsererror'), rects.map(r => [r.getAttribute('stroke'), r.getAttribute('stroke-dasharray'), r.getAttribute('fill')])],
      [null, [['#be185d', null, '#f8fafc'], ['#0369a1', '4 3', '#f8fafc'], ['#94a3b8', '4 3', '#f8fafc'], ['#6d28d9', null, '#f5f3ff'], ['#4d7c0f', '0 3.5', '#f7fee7'], ['#4d7c0f', '0 3.5', '#f7fee7']]]);
    eq('画像のアイコンと題', [svg.querySelectorAll('g.grp image').length, +svg.querySelector('g.grp text').getAttribute('x') - g('acct').x], [1, 30]);

    // 4. The legend and the side panel
    eq('境界の種類を使う図は凡例を既定で出し、描いた種類だけ並べる', [legendOn(), legendItems(S, curLv()).filter(i => i.t === 'g').map(i => i.name)], [true, ['アカウント', 'リージョン', 'VPC', 'サブネット']]);
    fresh(); press(head('vpc'));
    eq('選んだ枠は強調の色 (種類の色で上書きしない)', [sel, body('vpc').getAttribute('style')], [{ t: 'g', id: 'vpc' }, 'stroke-dasharray:none;fill:#f5f3ff']);
    const kindSel = panel.querySelector('select[data-f="kind"]');
    eq('横の欄で境界の種類を選べる', [!!kindSel && [...kindSel.options].map(o => o.value), kindSel && kindSel.value], [['', 'account', 'region', 'vpc', 'subnet', 'unused'], 'vpc']);
    kindSel.focus(); kindSel.value = 'region'; kindSel.dispatchEvent(new Event('change', { bubbles: true }));
    const kindSel2 = panel.querySelector('select[data-f="kind"]');
    blur(); kindSel2.focus(); kindSel2.value = ''; kindSel2.dispatchEvent(new Event('change', { bubbles: true }));
    eq('(なし) で kind を外す', ['kind' in g('vpc'), body('vpc').getAttribute('style')], [false, null]);
    undo();
    eq('Ctrl+Z で戻る', g('vpc').kind, 'region');
    undo();
    eq('…もう一度で元の種類', g('vpc').kind, 'vpc');
    esc();

    // 5. Dragging a group takes the groups and nodes in it along
    const before = Object.fromEntries([...S.groups, ...S.nodes].map(o => [o.id, [o.x, o.y]]));
    const moved = id => { const o = g(id) || n(id); return [o.x - before[id][0], o.y - before[id][1]]; };
    const h0 = head('vpc');
    fresh(); dragTo(h0, { x: h0.x + 50 * view.k, y: h0.y + 30 * view.k });
    eq('VPC の枠を動かすと、中の枠と箱も同じだけ動く', ['vpc', 'pub', 'priv', 'alb', 'app', 'db'].map(moved), Array(6).fill([50, 30]));
    eq('…外の枠とほかの箱は動かない', ['acct', 'reg', 'iam', 's3', 'role', 'user'].map(moved), Array(6).fill([0, 0]));
    undo();
    eq('Ctrl+Z で戻る', moved('pub'), [0, 0]);

    // 6. G in nested groups
    esc();
    fresh(); press(nodeAtC('app')); fresh(); press(nodeAtC('db'), { shift: true });
    key('g');
    const w1 = S.groups[S.groups.length - 1];
    eq('同じ枠の箱を G で囲むと、その枠の中に新しい枠', [parents()[w1.id], homes().app, homes().db, parents().priv], ['priv', w1.id, w1.id, 'vpc']);
    esc();
    fresh(); press(nodeAtC('alb')); fresh(); press(nodeAtC('app'), { shift: true });
    key('g');
    const w2 = S.groups[S.groups.length - 1], p2 = parents();
    eq('別の枠の箱を G で囲むと、共通の枠の中で、箱のある枠を丸ごと囲む', [p2[w2.id], p2.pub, p2.priv, p2[w1.id], p2.vpc, p2.reg], ['vpc', w2.id, w2.id, 'priv', 'reg', 'acct']);
    eq('…外の枠は余白を残して広がる', [w2.x - g('vpc').x >= 30, w2.y - g('vpc').y >= 40, g('vpc').x + g('vpc').w - (w2.x + w2.w) >= 30, g('vpc').y + g('vpc').h - (w2.y + w2.h) >= 25], [true, true, true, true]);
    undo(); undo();
    eq('Ctrl+Z で戻る', [S.groups.length, parents()], [6, WANT]);
    esc();

    // 7. The layout buttons keep the nesting on screen
    document.getElementById('bTB').click();
    eq('「上→下に並べ直す」も入れ子のまま', [parents(), homes(), tidyNest()], [WANT, HOME, []]);
    document.getElementById('bTree').click();
    eq('「木の形に並べ直す」も入れ子のまま', [parents(), homes(), tidyNest()], [WANT, HOME, []]);
    undo(); undo();
    load('lr');
    document.getElementById('bTree').click();
    eq('lr で並べた図ですぐ「木の形に並べ直す」を押しても入れ子のまま', [parents(), homes(), tidyNest(), [...S.groups, ...S.nodes].every(o => Number.isFinite(o.x) && Number.isFinite(o.y))],
      [WANT, HOME, [], true]);
    undo();

    // 8. Export Diff and Export JSON
    load('lr');
    g('pub').kind = 'vpc';
    const pb = g('pub');n('app').x = pb.x + 30;n('app').y = n('alb').y + n('alb').h + 25;
    const io = g('iam'), dx = g('acct').x + g('acct').w + 100 - io.x;io.x += dx;n('role').x += dx;
    S.groups.push({ id: 'zone', label: 'zone', x: g('vpc').x + 5, y: g('vpc').y + 5, w: 20, h: 20, note: '' });
    renderAll();
    const t = diffText();
    ok('変更点: 入れ子の置き場所は「外 › 内」', t.includes('置き場所 account-a › region-1 › vpc-1 › private→account-a › region-1 › vpc-1 › public'), t);
    ok('変更点: 境界の種類の変更', t.includes('- public — 種類 サブネット→VPC'), t);
    ok('変更点: 外の枠の変更', t.includes('- IAM — 外の枠 account-a→(グループの外)'), t);
    ok('変更点: 足した枠の置き場所', t.includes('- 足した: **zone** — 置き場所: account-a › region-1 › vpc-1'), t);
    ok('変更点: 変更後のグループの中身は外の枠の下に字下げ', t.includes('\n- account-a: (空)\n  - region-1: bucket\n    - vpc-1: (空)\n      - public: alb、app\n      - private: db\n      - zone: (空)\n- IAM: role'), t);
    const ex = exportData();
    eq('JSON を出す: groupKinds と枠の種類 (parent は書かない)', [JSON.stringify(ex.groupKinds) === JSON.stringify(window.__nested.groupKinds), ex.groups.map(x => x.kind || null), ex.groups.some(x => 'parent' in x)],
      [true, ['account', 'region', 'vpc', 'vpc', 'subnet', null, null], false]);
    load('lr');
    eq('読み直した入れ子の図には変更点が無い', diffText(), T('diffNone'));
  }

  // Legacy localStorage key fallback: preferences and saved edits stored under arch-diagram-editor:* / pjp-arch-editor:* /
  // arch-diagram-editor/panels / arch-diagram-editor/allowed-scripts are read when the new pjpd:* / pjpd/* keys are absent,
  // and subsequent writes go to the new keys.
  function legacyStorage() {
    eq('Theme falls back to arch-diagram-editor:theme', [THEME, document.documentElement.dataset.theme], ['dark', 'dark']);
    eq('Language falls back to arch-diagram-editor:lang', [LANG, document.documentElement.lang], ['ja', 'ja']);
    eq('Toolbar open state falls back to arch-diagram-editor:toolbar', toolbarOpen, true);
    eq('Panel fold/lock falls back to arch-diagram-editor/panels',
      [editShown(), expanded('edit'), lockOf('edit').getAttribute('aria-pressed'), lockOf('detail').getAttribute('aria-pressed')],
      [false, 'false', 'true', 'true']);
    eq('Diagram saved state falls back to arch-diagram-editor:<name>', [KEY, S.nodes.map(n => n.id), document.getElementById('notice').hidden], ['pjpd:detail-test', ['legacy-node'], false]);
    eq('Diagram view state falls back to arch-diagram-editor:<name>:view', [layerView.hiddenMode, stepView.mode, legendView], ['hide', 'cur', true]);

    // pjp-arch-editor:<name> fallback (when both pjpd: and arch-diagram-editor: are absent)
    localStorage.removeItem(KEY);
    localStorage.removeItem('arch-diagram-editor:detail-test');
    localStorage.setItem('pjp-arch-editor:detail-test', JSON.stringify({ v: 2, base: 'deadbeef', state: { groups: [], nodes: [{ id: 'older-node', label: 'older edit', sub: '', kind: 'service', x: 0, y: 0, w: 170, h: 60, status: 'new', note: '' }], edges: [], layers: [] } }));
    loadSavedState();
    eq('Diagram saved state falls back to pjp-arch-editor:<name>', S.nodes.map(n => n.id), ['older-node']);

    // allowed-scripts fallback from arch-diagram-editor/allowed-scripts, and clearing removes both keys
    const runHtml = INITIAL.nodes.find(n => n.id === 'run').detail;
    localStorage.setItem('arch-diagram-editor/allowed-scripts', JSON.stringify([[diagramName(META), detailHash(runHtml)]]));
    eq('Script permissions fall back to arch-diagram-editor/allowed-scripts', scriptsAllowed(runHtml), true);
    allowScripts(runHtml, false);
    eq('Revoking the last script permission clears both new and legacy keys',
      [scriptsAllowed(runHtml), localStorage.getItem('pjpd/allowed-scripts'), localStorage.getItem('arch-diagram-editor/allowed-scripts')],
      [false, null, null]);
    allowScripts(runHtml, true);
    eq('Granting a script permission writes to pjpd/allowed-scripts',
      JSON.parse(localStorage.getItem('pjpd/allowed-scripts') || '[]'),
      [[diagramName(META), detailHash(runHtml)]]);

    // Writes go to the new pjpd:* / pjpd/* keys
    setTheme('light');
    setLang('en');
    saveFold();
    save();
    saveLayerView();
    eq('Theme, language, panels, state and view write to new pjpd keys',
      [localStorage.getItem('pjpd:theme'), localStorage.getItem('pjpd:lang'), JSON.parse(localStorage.getItem('pjpd/panels') || 'null'), !!localStorage.getItem('pjpd:detail-test'), !!localStorage.getItem('pjpd:detail-test:view')],
      ['light', 'en', { detail: { fold: false, lock: true }, edit: { fold: true, lock: true } }, true, true]);

    // Collapsing the toolbar clears both pjpd:toolbar and arch-diagram-editor:toolbar so legacy state does not return
    document.getElementById('bExpand').click();
    eq('Collapsing toolbar clears both new and legacy toolbar keys',
      [toolbarOpen, localStorage.getItem('pjpd:toolbar'), localStorage.getItem('arch-diagram-editor:toolbar')],
      [false, null, null]);
  }

  // compare.html opened with only legacy arch-diagram-editor:lang / :theme keys in localStorage
  function compareLegacy() {
    eq('compare.html picks up legacy arch-diagram-editor:lang and :theme',
      [document.documentElement.lang, THEME, document.documentElement.dataset.theme, document.title],
      ['ja', 'dark', 'dark', 'pJPD — 構成図を見比べる']);
    setLang('en');
    setTheme('light');
    eq('compare.html writes updated language and theme to pjpd:lang and pjpd:theme',
      [localStorage.getItem('pjpd:lang'), localStorage.getItem('pjpd:theme'), document.title, document.documentElement.dataset.theme],
      ['en', 'light', 'pJPD — Compare Diagrams', 'light']);
  }

  // Official icon pack (.zip / .svg) local loader, iconKey matching, priority, export policy, and NetLog zero-network test.
  async function iconPack() {
    setLang('ja');
    // Control request to prove Chromium NetLog is recording traffic for this run.
    new Image().src = 'http://iconpack-control.invalid/c.png';

    // Helper: build a real PKZIP binary Uint8Array in the browser (method 0 Stored or method 8 Deflate, with optional forged uncompSize).
    const crcTable = (() => {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
      }
      return t;
    })();
    const crc32 = u8 => {
      let c = 0xffffffff;
      for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const deflateRaw = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const buildZip = async entries => {
      const enc = new TextEncoder(), locals = [], cds = [];
      let offset = 0;
      for (const ent of entries) {
        const nameBytes = enc.encode(ent.name);
        const raw = typeof ent.body === 'string' ? enc.encode(ent.body) : ent.body;
        const method = ent.method === 8 ? 8 : 0;
        const comp = method === 8 ? await deflateRaw(raw) : raw;
        const crc = crc32(raw);
        const repUncomp = ent.fakeUncompSize != null ? ent.fakeUncompSize : raw.length;
        const lh = new Uint8Array(30 + nameBytes.length + comp.length);
        const ldv = new DataView(lh.buffer);
        ldv.setUint32(0, 0x04034b50, true);
        ldv.setUint16(4, 20, true);
        ldv.setUint16(6, 0x0800, true);
        ldv.setUint16(8, method, true);
        ldv.setUint32(14, crc, true);
        ldv.setUint32(18, comp.length, true);
        ldv.setUint32(22, repUncomp, true);
        ldv.setUint16(26, nameBytes.length, true);
        lh.set(nameBytes, 30);
        lh.set(comp, 30 + nameBytes.length);
        locals.push(lh);

        const cd = new Uint8Array(46 + nameBytes.length);
        const cdv = new DataView(cd.buffer);
        cdv.setUint32(0, 0x02014b50, true);
        cdv.setUint16(4, 20, true);
        cdv.setUint16(6, 20, true);
        cdv.setUint16(8, 0x0800, true);
        cdv.setUint16(10, method, true);
        cdv.setUint32(16, crc, true);
        cdv.setUint32(20, comp.length, true);
        cdv.setUint32(24, repUncomp, true);
        cdv.setUint16(28, nameBytes.length, true);
        cdv.setUint32(42, offset, true);
        cd.set(nameBytes, 46);
        cds.push(cd);
        offset += lh.length;
      }
      const cdSize = cds.reduce((a, b) => a + b.length, 0);
      const eocd = new Uint8Array(22);
      const edv = new DataView(eocd.buffer);
      edv.setUint32(0, 0x06054b50, true);
      edv.setUint16(8, entries.length, true);
      edv.setUint16(10, entries.length, true);
      edv.setUint32(12, cdSize, true);
      edv.setUint32(16, offset, true);
      const total = new Uint8Array(offset + cdSize + 22);
      let p = 0;
      for (const b of [...locals, ...cds, eocd]) { total.set(b, p); p += b.length; }
      return total;
    };
    const mkSvg = tag => `<svg viewBox="0 0 16 16"><desc>${tag}</desc><circle cx="8" cy="8" r="6" fill="#2563eb"/></svg>`;
    const decodeHref = href => {
      if (!href) return '';
      if (href.startsWith('data:image/svg+xml;base64,')) return new TextDecoder().decode(Uint8Array.from(atob(href.slice(26)), c => c.charCodeAt(0)));
      if (href.startsWith('data:image/svg+xml')) return decodeURIComponent(href.slice(href.indexOf(',') + 1));
      return href;
    };
    const nodeDescOf = id => {
      const img = document.querySelector(`#cv [data-n="${id}"] image.nicon`);
      return decodeHref(img && img.getAttribute('href'));
    };
    const grpDescOf = id => {
      const head = document.querySelector(`#cv .ghead[data-g="${id}"]`);
      const img = head && head.parentNode.querySelector('image.gicon');
      return decodeHref(img && img.getAttribute('href'));
    };

    // 1. iconKey validation & zero impact on diagrams without iconKey
    eq('okIconKey checks safe "<provider>/<name>" format', [
      okIconKey('gcp/cloud-run'),
      okIconKey('k8s/c-m'),
      okIconKey('aws/ec2'),
      okIconKey('azure/key-vault'),
      okIconKey(''),
      okIconKey('gcp/'),
      okIconKey('/pod'),
      okIconKey('gcp/../pod'),
      okIconKey('GCP/CloudRun'),
      okIconKey('https://example.com/a.svg'),
      okIconKey(123),
    ], [true, true, true, true, false, false, false, false, false, false, false]);

    const errsOf = d => {
      try {
        const errs = [], k = makeKinds(d.kinds, errs), ek = makeEdgeKinds(d.edgeKinds, errs), gk = makeGroupKinds(d.groupKinds, errs);
        normalize(d, k, { edgeKinds: ek, groupKinds: gk, errs });
        return [];
      } catch (x) { return [].concat(x); }
    };
    ok('Empty node iconKey fails validation', errsOf({ nodes: [{ id: 'a', iconKey: '' }] }).some(m => m.includes('iconKey')));
    ok('URL in kind iconKey fails validation', errsOf({ kinds: { s: { iconKey: 'https://evil.invalid/x.svg' } }, nodes: [{ id: 'a', kind: 's' }] }).some(m => m.includes('iconKey')));
    ok('Traversal in groupKind iconKey fails validation', errsOf({ groupKinds: { g: { iconKey: 'gcp/../x' } }, groups: [{ id: 'g1', kind: 'g' }], nodes: [{ id: 'a' }] }).some(m => m.includes('iconKey')));

    const plainNorm = normalize({ nodes: [{ id: 'a', kind: 'service', x: 0, y: 0 }] }, makeKinds(null));
    eq('Node without iconKey stores no iconKey property (fingerprint preserved)', 'iconKey' in plainNorm.nodes[0], false);

    // 2. Load a test diagram using GCP, AWS, Azure, and K8s iconKeys (with DIY fallback icons)
    await clearIconPack();
    const doc = {
      editor: EDITOR,
      id: 'icon-pack-test',
      title: 'Icon Pack Test Diagram',
      layout: 'keep',
      legend: true,
      kinds: {
        compute: { name: 'Compute', color: '#dbeafe', iconKey: 'gcp/compute-engine', icon: mkSvg('diy-kind-compute') },
        k8sWork: { name: 'K8s Workload', color: '#e0f2fe', icon: mkSvg('diy-kind-k8s') },
        plain: { name: 'Plain', color: '#f1f5f9' }
      },
      groupKinds: {
        vpc: { name: 'VPC', color: '#7c3aed', line: 'solid', iconKey: 'gcp/vpc', icon: mkSvg('diy-group-vpc') },
        awsVpc: { name: 'AWS VPC', color: '#c2410c', line: 'solid', iconKey: 'aws/vpc', icon: mkSvg('diy-group-awsvpc') }
      },
      groups: [
        { id: 'g1', label: 'Google VPC', kind: 'vpc', x: 20, y: 20, w: 540, h: 320 },
        { id: 'g2', label: 'AWS VPC', kind: 'awsVpc', x: 600, y: 20, w: 540, h: 320 }
      ],
      nodes: [
        { id: 'run', label: 'Cloud Run', kind: 'compute', iconKey: 'gcp/cloud-run', icon: mkSvg('diy-node-run'), x: 40, y: 70, w: 210, h: 64 },
        { id: 'dns', label: 'Cloud DNS', kind: 'compute', iconKey: 'gcp/cloud-dns', icon: mkSvg('diy-node-dns'), x: 280, y: 70, w: 210, h: 64 },
        { id: 'gce', label: 'GCE Inherited', kind: 'compute', x: 40, y: 160, w: 210, h: 64 },
        { id: 'iap', label: 'Cloud IAP', kind: 'compute', iconKey: 'gcp/identity-aware-proxy', x: 280, y: 160, w: 210, h: 64 },
        { id: 'net', label: 'Networking Cat', kind: 'compute', iconKey: 'gcp/networking', x: 40, y: 245, w: 210, h: 64 },
        { id: 'ec2', label: 'EC2', kind: 'plain', iconKey: 'aws/ec2', icon: mkSvg('diy-node-ec2'), x: 620, y: 70, w: 210, h: 64 },
        { id: 'aks', label: 'AKS', kind: 'plain', iconKey: 'azure/aks', icon: mkSvg('diy-node-aks'), x: 860, y: 70, w: 210, h: 64 },
        { id: 'dep', label: 'Deployment', kind: 'k8sWork', iconKey: 'k8s/deploy', x: 620, y: 160, w: 210, h: 64 },
        { id: 'cm', label: 'Controller Mgr', kind: 'k8sWork', iconKey: 'k8s/c-m', x: 860, y: 160, w: 210, h: 64 },
        { id: 'ing', label: 'Ingress', kind: 'k8sWork', iconKey: 'k8s/ing', x: 620, y: 245, w: 210, h: 64 },
        { id: 'custom', label: 'Custom Override', kind: 'compute', icon: mkSvg('diy-custom-only'), x: 860, y: 245, w: 210, h: 64 }
      ],
      edges: [['run', 'dns', 'HTTPS'], ['ec2', 'dep', 'RPC']]
    };
    loadDocument(clone(doc), { mode: 'new', restoreSaved: false });

    // Without pack loaded: falls back to DIY SVGs
    eq('Unloaded pack: node with iconKey+icon shows DIY node icon', nodeDescOf('run').includes('diy-node-run'), true);
    eq('Unloaded pack: node with iconKey only falls back to kind icon', nodeDescOf('iap').includes('diy-kind-compute'), true);
    eq('Unloaded pack: node without iconKey inherits kind icon', nodeDescOf('gce').includes('diy-kind-compute'), true);
    eq('Unloaded pack: groupKind with iconKey shows DIY group icon', grpDescOf('g1').includes('diy-group-vpc'), true);

    // 3. GCP Legacy + Category + Core ZIPs (Stored & Deflate, __MACOSX / ._* / non-SVG ignored, Core > Category > Legacy)
    const legacyZip = await buildZip([
      { name: '__MACOSX/cloud_run/._cloud_run.svg', body: mkSvg('bad-macosx'), method: 0 },
      { name: 'cloud_run/._cloud_run.svg', body: mkSvg('bad-appledouble'), method: 0 },
      { name: 'cloud_run/cloud_run.png', body: new Uint8Array([0x89, 0x50, 0x4e, 0x47]), method: 0 },
      { name: 'README.txt', body: 'not an svg', method: 0 },
      { name: 'cloud_run/cloud_run.svg', body: mkSvg('gcp-legacy-run'), method: 0 },
      { name: 'cloud_dns/cloud_dns.svg', body: '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n' + mkSvg('gcp-legacy-dns'), method: 8 },
      { name: 'virtual_private_cloud/virtual_private_cloud.svg', body: mkSvg('gcp-legacy-vpc'), method: 8 },
      { name: 'identity-aware_proxy/identity-aware_proxy.svg', body: mkSvg('gcp-legacy-iap'), method: 8 },
      { name: 'compute_engine/compute_engine.svg', body: mkSvg('gcp-legacy-gce'), method: 0 }
    ]);
    const catZip = await buildZip([
      { name: 'Category Icons/Networking/SVG/Networking-512-color-rgb.svg', body: mkSvg('gcp-cat-networking'), method: 8 }
    ]);
    // Core ZIP also carries an SVG probing external hosts in every way (NetLog verifies zero external requests!)
    const probeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><desc>gcp-core-run</desc>`
      + `<style>@import "http://zip-css.probe.invalid/a.css"; circle{fill:url(http://zip-fill.probe.invalid/p)}</style>`
      + `<script href="http://zip-script.probe.invalid/s.js"><\/script>`
      + `<image href="http://zip-img.probe.invalid/i.png" width="16" height="16"/>`
      + `<use href="http://zip-use.probe.invalid/u.svg#x"/>`
      + `<foreignObject width="16" height="16"><iframe xmlns="http://www.w3.org/1999/xhtml" src="http://zip-frame.probe.invalid/"></iframe></foreignObject>`
      + `<circle cx="8" cy="8" r="6" fill="#1a73e8"/></svg>`;
    const coreZip = await buildZip([
      { name: 'Unique Icons/Cloud Run/SVG/CloudRun-512-mono.svg', body: mkSvg('gcp-core-run-mono'), method: 0 },
      { name: 'Unique Icons/Cloud Run/SVG/CloudRun-512-color-rgb.svg', body: probeSvg, method: 8 },
      { name: 'Unique Icons/Compute Engine/SVG/ComputeEngine-512-color-rgb.svg', body: mkSvg('gcp-core-gce'), method: 8 }
    ]);

    await loadIconPackFiles([new File([legacyZip], 'legacy.zip', { type: 'application/zip' })]);
    eq('After legacy.zip: Cloud Run, Cloud DNS (with DOCTYPE stripped), IAP, GCE kind, and VPC groupKind all match', [
      nodeDescOf('run').includes('gcp-legacy-run'),
      nodeDescOf('dns').includes('gcp-legacy-dns') && !nodeDescOf('dns').includes('DOCTYPE'),
      nodeDescOf('iap').includes('gcp-legacy-iap'),
      nodeDescOf('gce').includes('gcp-legacy-gce'),
      grpDescOf('g1').includes('gcp-legacy-vpc'),
      nodeDescOf('custom').includes('diy-custom-only'),
    ], [true, true, true, true, true, true]);

    await loadIconPackFiles([
      new File([catZip], 'category.zip', { type: 'application/zip' }),
      new File([coreZip], 'core.zip', { type: 'application/zip' })
    ]);
    eq('After merging category.zip + core.zip: Core overrides Legacy (color > mono), Legacy DNS stays, Category Networking matches', [
      nodeDescOf('run').includes('gcp-core-run'),
      nodeDescOf('gce').includes('gcp-core-gce'),
      nodeDescOf('dns').includes('gcp-legacy-dns'),
      nodeDescOf('net').includes('gcp-cat-networking'),
    ], [true, true, true, true]);

    // Reloading legacy.zip AFTER core.zip must NOT downgrade Core icons!
    await loadIconPackFiles([new File([legacyZip], 'legacy.zip', { type: 'application/zip' })]);
    eq('Core > Legacy holds regardless of load order (reloading legacy.zip keeps Core icon)', nodeDescOf('run').includes('gcp-core-run'), true);

    // 4. AWS, Azure, Kubernetes ZIP + standalone .svg drop
    const multiVendorZip = await buildZip([
      { name: 'Architecture-Service-Icons/Arch_Compute/32/Arch_Amazon-EC2_32.svg', body: mkSvg('aws-ec2-32'), method: 0 },
      { name: 'Architecture-Service-Icons/Arch_Compute/64/Arch_Amazon-EC2_64.svg', body: mkSvg('aws-ec2-64'), method: 8 },
      { name: 'Arch-Group-Icons/Virtual-private-cloud-VPC_32.svg', body: mkSvg('aws-group-vpc'), method: 8 },
      { name: 'Azure_Public_Service_Icons/containers/10023-icon-service-Kubernetes-Services.svg', body: mkSvg('azure-aks-icon'), method: 8 },
      { name: 'community-main/icons/svg/resources/labeled/deploy.svg', body: mkSvg('k8s-deploy-labeled'), method: 0 },
      { name: 'community-main/icons/svg/resources/unlabeled/deploy.svg', body: mkSvg('k8s-deploy-unlabeled'), method: 8 },
      { name: 'community-main/icons/svg/control_plane_components/unlabeled/c-m.svg', body: mkSvg('k8s-cm-unlabeled'), method: 8 },
      { name: 'entity-attack/gcp/cloud-sql.svg', body: '<!DOCTYPE svg [<!ENTITY a "12345">]><svg viewBox="0 0 16 16"><desc>&a;</desc></svg>', method: 0 }
    ]);
    // Drag-and-drop the multi-vendor .zip and a standalone ing.svg onto window!
    const dt = new DataTransfer();
    dt.items.add(new File([multiVendorZip], 'vendors.zip', { type: 'application/zip' }));
    dt.items.add(new File([mkSvg('k8s-ing-single')], 'ing.svg', { type: 'image/svg+xml' }));
    const dropEv = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    window.dispatchEvent(dropEv);
    await iconPackLoad;

    eq('AWS (64 > 32 & Arch-Group-Icons), Azure (numbered icon-service-*), K8s (unlabeled > labeled & c-m & standalone ing.svg) all match', [
      nodeDescOf('ec2').includes('aws-ec2-64'),
      grpDescOf('g2').includes('aws-group-vpc'),
      nodeDescOf('aks').includes('azure-aks-icon'),
      nodeDescOf('dep').includes('k8s-deploy-unlabeled'),
      nodeDescOf('cm').includes('k8s-cm-unlabeled'),
      nodeDescOf('ing').includes('k8s-ing-single'),
      packIconOf('gcp/cloud-sql'),
    ], [true, true, true, true, true, true, null]);

    // Verify no SVG markup from packs ever entered the page DOM (only <image href="data:...">)
    eq('Pack SVGs are rendered strictly via <image href="data:..."> and never injected into DOM', [
      document.querySelectorAll('#cv desc, #cv script, #cv foreignObject, #legendBody desc').length,
      [...document.querySelectorAll('#cv image')].every(im => (im.getAttribute('href') || '').startsWith('data:image/')),
    ], [0, true]);

    // 5. ZIP bomb guard (forged small header size, oversized deflate stream > 2MB)
    const bigZeros = new Uint8Array(2500000); // > 2 MiB of zeros compresses to ~2.5 KB
    const bombZip = await buildZip([
      { name: 'cloud_dns/cloud_dns.svg', body: bigZeros, method: 8, fakeUncompSize: 128 }
    ]);
    await loadIconPackFiles([new File([bombZip], 'bomb.zip', { type: 'application/zip' })]);
    ok('Forged-header ZIP bomb is stopped by streaming byte limit and shows error dialog', errDialog.open && errText.textContent.length > 0, errText.textContent);
    closeError();
    eq('Existing loaded icons survive a rejected ZIP', nodeDescOf('run').includes('gcp-core-run'), true);

    // 6. Export Image (SVG & PNG) vs Export JSON (default non-embedding vs optional base64 embedding)
    const fr = contentBox(S);
    const outSvg = imageSvg(S, fr, null, null, true);
    ok('Export Image SVG embeds the active pack icons on nodes, groups, and legend',
      outSvg.includes(encodeURIComponent('gcp-core-run')) && outSvg.includes(encodeURIComponent('gcp-legacy-vpc')) && outSvg.includes(encodeURIComponent('gcp-core-gce')));
    const pngLen = await svgToCanvas(outSvg, fr.w, fr.h).then(c => c.toDataURL('image/png').length, er => 'err:' + er.message);
    ok('Export Image PNG rasterizes cleanly with pack icons applied', typeof pngLen === 'number' && pngLen > 1000, String(pngLen));

    // Export JSON modal: default leaves vendor icons out!
    document.getElementById('bJson').click();
    const embedChk = document.getElementById('mEmbedIcons');
    ok('Export JSON modal shows unchecked embed-pack-icons checkbox by default',
      !!embedChk && !embedChk.checked && !document.getElementById('mJsonBar').hidden);
    const defaultExportText = document.getElementById('mText').value;
    const defaultExport = JSON.parse(defaultExportText);
    eq('Default Export JSON preserves iconKey and original DIY icon without redistributing pack SVGs', [
      defaultExport.nodes.find(n => n.id === 'run').iconKey,
      defaultExport.nodes.find(n => n.id === 'run').icon.includes('diy-node-run'),
      defaultExport.nodes.find(n => n.id === 'iap').icon,
      defaultExportText.includes('gcp-core-run'),
      defaultExportText.includes('data:image/svg+xml;base64,'),
    ], ['gcp/cloud-run', true, undefined, false, false]);

    // Check "Embed active pack icons in JSON"
    embedChk.checked = true;
    embedChk.dispatchEvent(new Event('change', { bubbles: true }));
    const embeddedText = document.getElementById('mText').value;
    const embeddedExport = JSON.parse(embeddedText);
    const embRunIcon = embeddedExport.nodes.find(n => n.id === 'run').icon;
    const embIapIcon = embeddedExport.nodes.find(n => n.id === 'iap').icon;
    const embKindIcon = embeddedExport.kinds.compute.icon;
    const embGrpIcon = embeddedExport.groupKinds.vpc.icon;
    eq('Checked Export JSON embeds matched pack icons as data:image/svg+xml;base64,... while keeping iconKey', [
      embeddedExport.nodes.find(n => n.id === 'run').iconKey,
      embRunIcon.startsWith('data:image/svg+xml;base64,') && decodeHref(embRunIcon).includes('gcp-core-run'),
      embIapIcon.startsWith('data:image/svg+xml;base64,') && decodeHref(embIapIcon).includes('gcp-legacy-iap'),
      embKindIcon.startsWith('data:image/svg+xml;base64,') && decodeHref(embKindIcon).includes('gcp-core-gce'),
      embGrpIcon.startsWith('data:image/svg+xml;base64,') && decodeHref(embGrpIcon).includes('gcp-legacy-vpc'),
      embeddedExport.nodes.find(n => n.id === 'custom').icon.includes('diy-custom-only'),
    ], ['gcp/cloud-run', true, true, true, true, true]);
    document.getElementById('mClose').click();

    // 7. Icon Pack modal UI, bilingual labels, and Clear button
    const bIcons = document.getElementById('bIcons');
    ok('Toolbar Icon Pack button is highlighted while icons are loaded', bIcons.classList.contains('on'));
    bIcons.click();
    const iconModal = document.getElementById('iconModal');
    eq('Clicking Icon Pack opens #iconModal showing provider breakdown', [
      iconModal.style.display,
      ['gcp', 'aws', 'azure', 'k8s'].every(p => document.getElementById('ipStatus').textContent.includes(p)),
    ], ['flex', true]);
    setLang('en');
    ok('Icon Pack modal updates to English', document.getElementById('ipTitle').textContent.includes('Icon Pack'));
    setLang('ja');
    document.getElementById('ipClearBtn').click();
    await iconPackLoad;
    eq('Clearing Icon Pack reverts diagram immediately back to DIY fallback icons', [
      bIcons.classList.contains('on'),
      nodeDescOf('run').includes('diy-node-run'),
      nodeDescOf('gce').includes('diy-kind-compute'),
      grpDescOf('g1').includes('diy-group-vpc'),
    ], [false, true, true, true]);
    document.getElementById('ipClose').click();
    eq('Closing Icon Pack modal hides it', iconModal.style.display, 'none');

    // Offline reload of embeddedExport works even with empty icon pack!
    loadDocument(clone(embeddedExport), { mode: 'new', restoreSaved: false });
    eq('Embedded base64 JSON renders pack icons offline even after clearing the pack',
      nodeDescOf('run').includes('gcp-core-run') && grpDescOf('g1').includes('gcp-legacy-vpc'), true);
  }

  const suites = { interact, tricky, stale, broken, layers, labels, standalone, header, compare, compareLegacy, comparePhone, hashGzip, hashSaved, hashFile, hashBuilt, hashGh, detail, detailPhone, steps, stepsHash, stepsStale, stepsPhone, layerPos, samples, samplesStamped, samplesBuilt, layouts, fold, foldSaved, foldSteps, foldPhone, expressive, nested, legacyStorage, iconPack };
  // Keep a 1ms timer active while the suite runs so Chromium's --virtual-time-budget does not jump to expiry in a single
  // idle step while awaiting non-network thread-pool tasks (File/Blob readers, CompressionStream/DecompressionStream, IDB).
  const keepVirtualTime = setInterval(() => {}, 1);
  window.addEventListener('load', () => setTimeout(async () => {
    try {
      if (typeof fit === 'function' && document.getElementById('app') && !document.getElementById('app').hidden) fit();
      await suites[window.ARCH_TEST]();
    } catch (e) {
      ok('No test runner exception', false, e && (e.stack || e));
    } finally {
      finish();
      clearInterval(keepVirtualTime);
    }
  }, 300));
})();
