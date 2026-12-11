// Headless Chromium test suite for arch-diagram-editor.
// Injected before </body> by scripts/test.sh and executed with --dump-dom.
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
  const ALL_TOOLS = ['bAdd', 'bGroup', 'bConnect', 'bDup', 'bDel', 'sep', 'bUndo', 'bFit', 'bLR', 'bRoute', 'bAutoRoute', 'sep',
    'bDiff', 'bImg', 'bJson', 'bLoad', 'bReset', 'sep', 'bLayer', 'sSample'];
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
    eq('保存のキーは図の id から作る', KEY, 'arch-diagram-editor:example-webapp');
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    ok('保存の形は {v:2, base, state}', saved && saved.v === 2 && saved.base === BASE && saved.state.nodes.length === INITIAL.nodes.length, JSON.stringify(saved)?.slice(0, 120));
    eq('元の図のままなら変更点は無い', diffText(), '元の図から変更はありません。');
    const g = id => S.groups.find(x => x.id === id);
    ok('グループは JSON の順に左→右', g('g-web').x < g('g-async').x && g('g-async').x < g('g-data').x, S.groups.map(x => x.x).join(','));
    ok('箱は group のグループの中', inside(nodeById('api'), g('g-web')) && inside(nodeById('worker'), g('g-async')) && inside(nodeById('search'), g('g-data')));
    ok('グループの中は JSON の順に上→下', nodeById('web').y < nodeById('api').y);
    ok('グループの外の箱はグループより左', nodeById('lb').x + nodeById('lb').w < g('g-web').x);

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
    eq('保存のキーは図の id から作る', KEY, 'arch-diagram-editor:tricky-test');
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
    eq('検査する図: examples の 5 枚と縦に並んだ図', cases.map(c => c.name).sort(),
      ['ecommerce-layers', 'label-column', 'webapp', 'webapp-after', 'webapp-before', 'webapp-layers']);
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
    });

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

  function standalone() {
    // 1. Standalone startup without embedded JSON
    eq('Standalone mode starts without #load-error', document.getElementById('load-error'), null);
    eq('Standalone flag is true', STANDALONE, true);
    eq('App container is visible', document.getElementById('app').hidden, false);
    eq('Default sample is ecommerce-layers (13 nodes, 4 groups, 21 edges, 4 layers)',
      [META.id, S.nodes.length, S.groups.length, S.edges.length, S.layers.length],
      ['example-ecommerce-layers', 13, 4, 21, 4]);
    ok('Default sample starts pre-routed orthogonally without node penetration',
      S.edges.some(e => e.pts && e.pts.length > 0) && checkOrthoAndNoPen(S).nonOrtho === 0 && checkOrthoAndNoPen(S).pen === 0,
      JSON.stringify(checkOrthoAndNoPen(S)));

    // 2. Bilingual UI via the LANG menu in the top-right corner (EN <-> JA)
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const langItem = code => langMenu.querySelector(`[data-lang="${code}"]`);
    setLang('en');
    eq('English mode sets html lang="en" and the LANG button shows LANG: EN',
      [document.documentElement.lang, textOf(langBtn), document.getElementById('bLoad').textContent],
      ['en', 'LANG: EN', 'Load JSON']);
    ok('LANG button sits in the top-right corner of the header',
      rectOf(langBtn).right > viewW() - 40 && rectOf(langBtn).bottom <= rectOf(hdrEl()).top + 50, JSON.stringify(rectOf(langBtn)));
    soloLayer('flow');
    eq('English context endpoint tag is END',
      document.querySelector('[data-n="web"] text.ctx-tag-t')?.textContent, 'END');
    nodeById('order').status = 'change';
    renderAll();
    ok('English diff Markdown uses English headings', diffText().startsWith('## Architecture Diagram Changes'), diffText().slice(0, 60));

    langBtn.click();
    eq('Clicking LANG opens the menu with the current language checked and focused',
      [langMenu.hidden, langBtn.getAttribute('aria-expanded'), langItem('en').getAttribute('aria-checked'), langItem('ja').getAttribute('aria-checked'), document.activeElement === langItem('en')],
      [false, 'true', 'true', 'false', true]);
    eq('LANG menu lists English and 日本語', [...langMenu.querySelectorAll('[data-lang]')].map(textOf), ['English', '日本語']);
    keyOn(langItem('en'), 'ArrowDown');
    eq('ArrowDown in the menu moves focus to 日本語', document.activeElement === langItem('ja'), true);
    keyOn(langItem('ja'), 'Enter');
    eq('Enter on 日本語 switches to Japanese, persists it, closes the menu and refocuses LANG',
      [LANG, document.documentElement.lang, localStorage.getItem(LANG_KEY), langMenu.hidden, langBtn.getAttribute('aria-expanded'), document.activeElement === langBtn, textOf(langBtn), document.getElementById('bLoad').textContent],
      ['ja', 'ja', 'ja', true, 'false', true, 'LANG: JA', 'JSON を読む']);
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

    // 3. Built-in sample switcher
    const selSample = document.getElementById('sSample');
    eq('Sample dropdown has 5 samples + placeholder', selSample.options.length, 6);
    selSample.value = 'webapp-layers';
    selSample.dispatchEvent(new Event('change'));
    eq('Switching to webapp-layers updates diagram', [META.id, S.nodes.length, S.layers.length], ['example-webapp-layers', 10, 3]);
    selSample.value = 'webapp-after';
    selSample.dispatchEvent(new Event('change'));
    eq('Switching to webapp-after updates diagram', [META.id, S.nodes.length, S.layers.length], ['example-webapp-after', 11, 0]);
    selSample.value = 'ecommerce-layers';
    selSample.dispatchEvent(new Event('change'));
    eq('Switching back to ecommerce-layers restores 4-layer diagram', [META.id, S.nodes.length, S.layers.length], ['example-ecommerce-layers', 13, 4]);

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
      edges: [['cn1', 'cn2', 'gRPC']]
    };
    document.getElementById('mText').value = JSON.stringify(customDoc);
    document.getElementById('mOk').click();
    eq('Loading as new diagram switches META, KEY, nodes, and closes modal',
      [document.getElementById('modal').style.display, META.id, META.title, KEY, S.nodes.length],
      ['none', 'custom-loaded', 'Custom Loaded Architecture', 'arch-diagram-editor:custom-loaded', 2]);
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
    eq('Expanded toolbar is remembered', localStorage.getItem('arch-diagram-editor:toolbar'), 'open');
    bEx.click();
    eq('Collapse: back to a single line', [bEx.getAttribute('aria-expanded'), Math.round(rectOf(hdrEl()).height), rectOf(tbo).height, localStorage.getItem('arch-diagram-editor:toolbar')],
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
    ok('Badge sits next to LANG in the top-right corner', rectOf(badge).right <= rectOf(langBtn).left && rectOf(langBtn).left - rectOf(badge).right < 20);
    eq('Tooltip is hidden at first', shown(tip), false);
    badgeWrap.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    ok('Hovering the badge shows the tooltip inside the window', shown(tip) && inView(tip), JSON.stringify(rectOf(tip)));
    const bx = rectOf(badge).left + rectOf(badge).width / 2, gapYs = [], blockedXs = [];
    for (let y = rectOf(badge).top + 2; y < rectOf(tip).top + 4; y++) { const hit = document.elementFromPoint(bx, y); if (!hit || !badgeWrap.contains(hit)) gapYs.push(Math.round(y)); }
    eq('The pointer can move from the badge down into the tooltip without leaving it', gapYs, []);
    for (let x = rectOf(langBtn).left + 2; x < rectOf(langBtn).right - 2; x += 4) { if (!langBtn.contains(document.elementFromPoint(x, rectOf(langBtn).bottom - 2))) blockedXs.push(Math.round(x)); }
    eq('LANG stays clickable while the tooltip is open', blockedXs, []);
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
    // Runs with ?lang=ja and the expanded toolbar remembered in localStorage. Headless Chromium will not make the window
    // narrower than 500px (where the mobile media queries already apply), so pin the page itself to a phone width.
    document.documentElement.style.width = '375px';
    window.dispatchEvent(new Event('resize'));
    const tb = document.getElementById('toolbar'), tbo = document.getElementById('toolbarOverflow'), bEx = document.getElementById('bExpand');
    const langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    const badge = document.getElementById('bSafe'), tip = document.getElementById('safeTip');
    const sticksOut = () => [...document.querySelectorAll('#app > *, header *')]
      .filter(x => !x.closest('svg') && getComputedStyle(x).visibility !== 'hidden' && rectOf(x).right > viewW() + 0.5)
      .map(x => x.id || x.className || x.tagName);
    eq('Pinned to a phone width', Math.round(viewW()), 375);
    eq('Japanese UI shows LANG: JA', textOf(langBtn), 'LANG: JA');
    eq('The remembered expanded toolbar is open at start', [bEx.hidden, bEx.getAttribute('aria-expanded')], [false, 'true']);
    eq('Phone width: nothing sticks out to the right (expanded)', sticksOut(), []);
    ok('Phone width: expand button, badge and LANG stay on screen without overlapping',
      inView(bEx) && inView(badge) && inView(langBtn) && rectOf(bEx).right <= rectOf(badge).left && rectOf(badge).right <= rectOf(langBtn).left,
      JSON.stringify([bEx, badge, langBtn].map(x => [Math.round(rectOf(x).left), Math.round(rectOf(x).right)])));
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
    langBtn.click();
    ok('LANG menu fits on a phone screen', !langMenu.hidden && inView(langMenu), JSON.stringify(rectOf(langMenu)));
    keyOn(document.activeElement, 'Escape');
    const hintEl = document.getElementById('hint');
    eq('Idle hint (mouse tips) is hidden on a phone', shown(hintEl), false);
    key('e');
    ok('Connect-mode hint is shown on a phone', shown(hintEl) && hintEl.textContent === T('hintConnectSrc'), hintEl.textContent);
    key('e');
  }

  function compare() {
    // Runs on a compare.html generated by export.sh --compare, opened without ?lang= and with Japanese saved in
    // localStorage (the saved choice is part of the language detection, which stays as it was).
    const LANG_KEY = 'arch-diagram-editor:lang';
    const hdr = hdrEl(), langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    eq('The old EN/JA toggle button is gone', document.getElementById('bLang'), null);
    ok('compare.html has the LANG menu button and its menu', !!langBtn && !!langMenu);
    if (!langBtn || !langMenu) return;
    const langItem = code => langMenu.querySelector(`[data-lang="${code}"]`);
    const bAuto = document.getElementById('bAuto'), picksEl = document.getElementById('picks'), stage = document.getElementById('stage');
    const curPick = () => [...picksEl.children].findIndex(b => b.classList.contains('on'));
    const autoOn = () => bAuto.classList.contains('on');
    const checkShown = code => getComputedStyle(langItem(code).querySelector('svg')).visibility === 'visible';
    const topRight = () => rectOf(langBtn).right > viewW() - 40 && rectOf(langBtn).top - rectOf(hdr).top < 20;

    eq('Saved Japanese is picked up: html lang="ja", Japanese title and LANG: JA',
      [document.documentElement.lang, document.title, textOf(langBtn), bAuto.textContent], ['ja', '構成図を見比べる', 'LANG: JA', '自動で切り替える']);
    eq('LANG is a menu button for the language menu',
      [langBtn.getAttribute('aria-haspopup'), langBtn.getAttribute('aria-expanded'), langBtn.getAttribute('aria-controls'), langMenu.getAttribute('role'), langMenu.hidden],
      ['menu', 'false', 'langMenu', 'menu', true]);
    ok('LANG button sits in the top-right corner of the header', topRight(), JSON.stringify(rectOf(langBtn)));
    ok('Wide window: the whole header stays on one row', rectOf(hdr).height < 60, JSON.stringify(rectOf(hdr)));

    langBtn.click();
    eq('Clicking LANG opens the menu with the current language checked and focused',
      [langMenu.hidden, langBtn.getAttribute('aria-expanded'), langItem('en').getAttribute('aria-checked'), langItem('ja').getAttribute('aria-checked'), document.activeElement === langItem('ja')],
      [false, 'true', 'false', 'true', true]);
    eq('LANG menu lists English and 日本語 as radio items',
      [...langMenu.querySelectorAll('[data-lang]')].map(b => [textOf(b), b.getAttribute('role')]), [['English', 'menuitemradio'], ['日本語', 'menuitemradio']]);
    eq('Only the current language shows the check mark', [checkShown('en'), checkShown('ja')], [false, true]);
    ok('Opened menu stays on screen below LANG', shown(langMenu) && inView(langMenu) && rectOf(langMenu).top >= rectOf(langBtn).bottom,
      JSON.stringify(rectOf(langMenu)));
    const pick0 = curPick(), auto0 = autoOn();
    keyOn(document.activeElement, 'ArrowRight');
    eq('→ inside the menu does not switch images or stop auto-switch', [curPick(), autoOn(), langMenu.hidden], [pick0, auto0, false]);
    keyOn(document.activeElement, 'ArrowUp');
    eq('ArrowUp in the menu moves focus to English', document.activeElement === langItem('en'), true);
    keyOn(langItem('en'), 'Enter');
    eq('Enter on English switches to English, persists it, closes the menu and refocuses LANG',
      [document.documentElement.lang, document.title, localStorage.getItem(LANG_KEY), langMenu.hidden, langBtn.getAttribute('aria-expanded'), document.activeElement === langBtn, textOf(langBtn), bAuto.textContent],
      ['en', 'Compare Architecture Diagrams', 'en', true, 'false', true, 'LANG: EN', 'Auto-switch']);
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
    // Runs on the generated compare.html with ?lang=ja in a 500px window, where the narrow-screen layout (760px or less)
    // applies. Headless Chromium keeps the window at least 500px wide, so pin the page itself to phone widths.
    const hdr = hdrEl(), title = document.getElementById('cTitle'), langBtn = document.getElementById('bLangMenu'), langMenu = document.getElementById('langMenu');
    ok('compare.html has the LANG menu button and its menu', !!langBtn && !!langMenu);
    if (!langBtn || !langMenu) return;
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
      ok(`${label}: LANG stays in the top-right corner`,
        rectOf(langBtn).right > viewW() - 40 && rectOf(langBtn).top - rectOf(hdr).top < 20, JSON.stringify(rectOf(langBtn)));
      ok(`${label}: the title shares the first row with LANG`, rectOf(title).top < rectOf(langBtn).bottom && rectOf(title).right <= rectOf(langBtn).left,
        JSON.stringify([rectOf(title), rectOf(langBtn)]));
      ok(`${label}: the tools start below LANG and get the full width`,
        tools.every(x => rectOf(x).top >= rectOf(langBtn).bottom - 0.5) && Math.abs(rectOf(toolsBox).right - (rectOf(hdr).right - pad)) < 1,
        JSON.stringify({ tools: rectOf(toolsBox), lang: rectOf(langBtn) }));
      eq(`${label}: nothing in the header sticks out to the right`, sticksOut(), []);
      eq(`${label}: LANG overlaps no other header item`, [title, ...tools].filter(x => overlaps(rectOf(x), rectOf(langBtn))).map(x => x.id || x.textContent), []);
      eq(`${label}: every header button keeps its label on one line`,
        [...hdr.querySelectorAll('button')].filter(b => shown(b) && rectOf(b).height > 34).map(b => textOf(b)), []);
      langBtn.click();
      ok(`${label}: the LANG menu fits on screen`, !langMenu.hidden && inView(langMenu), JSON.stringify(rectOf(langMenu)));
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

  // ---- URL fragment (#load= / #file=) suites ----
  // scripts/test.sh opens these pages with a fragment and replaces window.alert (in <head>) to collect messages into window.__alerts.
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
    eq('#load= (gzip) opens the diagram as a new diagram', [META.id, META.title, S.nodes.map(n => n.id), KEY], [INCOMING_ID, 'URL で渡した図', ['u1', 'u2'], 'arch-diagram-editor:' + INCOMING_ID]);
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
    ok('Broken base64url shows the load error', alerts().length === 1 && alerts()[0].includes(T('loadFailUrl').trim()) && alerts()[0].includes(T('hashB64')), alerts().join(' | '));
    eq('Broken payload keeps the current diagram', META.id, before);
    ok('Fragment is removed after a failure', hashGone(), location.href);
    await navHash('#load=' + b64u(new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3, 4, 5, 6])));
    ok('Truncated gzip shows the gzip error', (alerts()[1] || '').includes(T('hashGzip', '').trim()), alerts().join(' | '));
    await navHash('#load=' + plainPayload('{"nodes": [oops'));
    ok('Invalid JSON text shows the parse error', (alerts()[2] || '').includes(T('errParse', '').trim()), alerts().join(' | '));
    await navHash('#load=' + plainPayload({ id: 'bad', nodes: [{ id: 'a' }, { id: 'a' }], edges: [['a', 'zz']] }));
    const a3 = alerts()[3] || '';
    ok('Schema errors are listed like Load JSON (duplicate id, unknown node)', a3.includes('zz') && a3.split('\n').length >= 3, a3);
    eq('Schema errors keep the current diagram', META.id, before);
    await navHash('#load=');
    ok('Empty #load= shows an error', (alerts()[4] || '').includes(T('hashEmpty')), alerts().join(' | '));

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

  // Standalone index.html opened with ?lang=ja#file=<encoded Windows path>
  async function hashFile() {
    await hashLoad;
    const WANT = 'C:\\Users\\me\\Diagrams\\my diagram#1.json';
    const bar = document.getElementById('fileBar'), help = document.getElementById('fbHelp');
    eq('#file= shows the file bar with the path', [bar.hidden, document.getElementById('fbPath').textContent, document.getElementById('fbTitle').textContent], [false, WANT, T('fbTitle')]);
    eq('#file= does not load anything by itself', META.id, SAMPLES[0].data.id);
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

  const suites = { interact, tricky, stale, broken, layers, labels, standalone, header, compare, comparePhone, hashGzip, hashSaved, hashFile, hashBuilt };
  window.addEventListener('load', () => setTimeout(async () => {
    try {
      if (typeof fit === 'function' && document.getElementById('app') && !document.getElementById('app').hidden) fit();
      await suites[window.ARCH_TEST]();
    } catch (e) {
      ok('No test runner exception', false, e && (e.stack || e));
    }
    finish();
  }, 300));
})();
