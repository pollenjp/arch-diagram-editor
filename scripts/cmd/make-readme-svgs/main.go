// Command make-readme-svgs generates or checks animated hero SVGs for README.md and README.ja.md.
//
//   - CSS @keyframes only (GitHub renders README SVGs inside <img> with strict CSP; no JS or SMIL).
//   - Explicit light background so the diagram reads identically on GitHub's light and dark themes.
//   - Under prefers-reduced-motion: reduce (and in static viewers), animations are disabled and the
//     base styles show the key frame: PCB-style orthogonal routing with the Order Flow layer active
//     and context endpoint nodes highlighted.
//   - Use --check in CI to verify committed SVGs and README alt texts match this generator.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	uiFont = `"Segoe UI", "Yu Gothic UI", Meiryo, "Hiragino Sans", "Noto Sans CJK JP", ` +
		`"Noto Sans JP", system-ui, sans-serif`

	svgWidth   = 880
	svgHeight  = 440
	nodeHeight = 52
	groupTopY  = 96
	groupH     = 286
)

type langTexts struct {
	lang     string
	file     string
	readme   string
	desc     string
	title    string
	bRoute   string
	bLoad    string
	langCode string
	lbTitle  string
	lbAll    string
	lbAuth   string
	lbFlow   string
	lbAPI    string
	lbObs    string
	gEdge    string
	gCore    string
	gAsync   string
	gData    string
	nCDNSub  string
	nGWSub   string
	nWebSub  string
	nOrdSub  string
	nIdPSub  string
	nQSub    string
	nWrkSub  string
	nDBSub   string
	nPaySub  string
	nSIEMSub string
	ctxTag   string
	dropPill string
	step1    string
	step2    string
	step3    string
}

var languages = []langTexts{
	{
		lang:   "en",
		file:   "readme-hero.en.svg",
		readme: "README.md",
		desc: "Animated preview of arch-diagram-editor running locally in a browser: " +
			"a 4-layer E-Commerce architecture diagram is loaded from local JSON with PCB-style " +
			"orthogonal auto-routing, then filtered to the Order Flow layer so inactive nodes dim " +
			"and connected base nodes highlight with END endpoint tags, before returning to the full view.",
		title:    "Architecture Diagram Editor — E-Commerce Platform",
		bRoute:   "Auto-route",
		bLoad:    "Load JSON",
		langCode: "EN",
		lbTitle:  "Layers:",
		lbAll:    "All",
		lbAuth:   "Auth & RBAC",
		lbFlow:   "Order Flow",
		lbAPI:    "API Calls",
		lbObs:    "Observability",
		gEdge:    "Edge & Gateway",
		gCore:    "Core Services",
		gAsync:   "Async & Workers",
		gData:    "Data & External",
		nCDNSub:  "Edge Cache",
		nGWSub:   "TLS / Rate Limit",
		nWebSub:  "SSR / SPA",
		nOrdSub:  "Checkout / Cart",
		nIdPSub:  "OIDC / RBAC",
		nQSub:    "Event Bus",
		nWrkSub:  "Stock / Email",
		nDBSub:   "Orders / Users",
		nPaySub:  "External PSP",
		nSIEMSub: "SIEM / Traces",
		ctxTag:   "END",
		dropPill: "Drop .json locally — zero uploads",
		step1:    "1. Load local .json",
		step2:    "2. PCB orthogonal routing",
		step3:    "3. Solo layer + endpoint highlight",
	},
	{
		lang:   "ja",
		file:   "readme-hero.ja.svg",
		readme: "README.ja.md",
		desc: "ブラウザ内で完結する構成図エディタ arch-diagram-editor の動作イメージ。" +
			"手元の JSON から 4 レイヤー構成の EC プラットフォーム図を読み込み、" +
			"回路基板風の直交自動配線で整えたあと、Order Flow レイヤーを単独表示して対象外ノードを薄くし、" +
			"接続先の共通ノードに「端点」タグを自動強調して全体表示へ戻る流れ。",
		title:    "構成図エディタ — E-Commerce Platform",
		bRoute:   "配線を整える",
		bLoad:    "JSON を読む",
		langCode: "JA",
		lbTitle:  "レイヤー:",
		lbAll:    "すべて",
		lbAuth:   "権限・認可",
		lbFlow:   "データの流れ",
		lbAPI:    "API 呼び出し",
		lbObs:    "監視・監査",
		gEdge:    "Edge & Gateway",
		gCore:    "Core Services",
		gAsync:   "Async & Workers",
		gData:    "Data & External",
		nCDNSub:  "Edge Cache",
		nGWSub:   "TLS / Rate Limit",
		nWebSub:  "SSR / SPA",
		nOrdSub:  "Checkout / Cart",
		nIdPSub:  "OIDC / RBAC",
		nQSub:    "Event Bus",
		nWrkSub:  "Stock / Email",
		nDBSub:   "Orders / Users",
		nPaySub:  "External PSP",
		nSIEMSub: "SIEM / Traces",
		ctxTag:   "端点",
		dropPill: ".json をドロップで読込 (外部送信なし)",
		step1:    "1. 手元の .json を読込",
		step2:    "2. 回路基板風の直交配線",
		step3:    "3. レイヤー単独表示 + 端点強調",
	},
}

var xmlEscaper = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")

func xmlEscape(s string) string {
	return xmlEscaper.Replace(s)
}

type nodeOpts struct {
	rx   int
	cls  string
	dots []string
	ctx  bool
}

func renderNodeBox(x, y, w int, title, sub, fill, ctxTag string, opts nodeOpts) string {
	const h = nodeHeight
	rx := opts.rx
	if rx == 0 {
		rx = 8
	}
	parts := make([]string, 0, 8+len(opts.dots))
	if opts.cls != "" {
		parts = append(parts, fmt.Sprintf(`<g class="%s">`, opts.cls))
	} else {
		parts = append(parts, "<g>")
	}
	if opts.ctx {
		parts = append(parts, fmt.Sprintf(
			`<g class="ctx-halo-g"><rect x="%d" y="%d" width="%d" height="%d" rx="%d" `+
				`fill="none" stroke="#0891b2" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.75"/></g>`,
			x-3, y-3, w+6, h+6, rx+2,
		))
	}
	bodyCls := ""
	strokeAttr := ` stroke="#94a3b8" stroke-width="1.2"`
	if opts.ctx {
		bodyCls = ` class="ctx-body"`
		strokeAttr = ""
	}
	parts = append(parts, fmt.Sprintf(
		`<rect%s x="%d" y="%d" width="%d" height="%d" rx="%d" fill="%s"%s/>`,
		bodyCls, x, y, w, h, rx, fill, strokeAttr,
	))
	parts = append(parts, fmt.Sprintf(
		`<text x="%d" y="%d" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1e293b">%s</text>`,
		x+w/2, y+22, xmlEscape(title),
	))
	parts = append(parts, fmt.Sprintf(
		`<text x="%d" y="%d" text-anchor="middle" font-size="9.5" fill="#64748b">%s</text>`,
		x+w/2, y+37, xmlEscape(sub),
	))
	for idx, col := range opts.dots {
		parts = append(parts, fmt.Sprintf(
			`<circle cx="%d" cy="%d" r="3.2" fill="%s" stroke="#ffffff" stroke-width="1"/>`,
			x+10+idx*10, y+h-8, col,
		))
	}
	if opts.ctx {
		parts = append(parts, fmt.Sprintf(
			`<g class="ctx-halo-g"><rect x="%d" y="%d" width="28" height="13" rx="4" `+
				`fill="#ecfeff" stroke="#0891b2" stroke-width="1"/>`+
				`<text x="%d" y="%.1f" text-anchor="middle" font-size="8.5" font-weight="700" fill="#0891b2">%s</text></g>`,
			x+w-31, y+h-11, x+w-17, float64(y+h)-1.5, xmlEscape(ctxTag),
		))
	}
	parts = append(parts, "</g>")
	return strings.Join(parts, "\n")
}

func renderGroupBox(x, w int, label, cls string) string {
	const (
		y = groupTopY
		h = groupH
	)
	c := ""
	if cls != "" {
		c = fmt.Sprintf(` class="%s"`, cls)
	}
	return fmt.Sprintf(
		`<g%s><rect x="%d" y="%d" width="%d" height="%d" rx="9" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>`+
			`<rect x="%d" y="%d" width="%d" height="24" rx="9" fill="#94a3b8" fill-opacity="0.14"/>`+
			`<text x="%d" y="%d" font-size="11" font-weight="700" fill="#64748b">%s</text></g>`,
		c, x, y, w, h, x, y, w, x+10, y+16, xmlEscape(label),
	)
}

func renderSVG(t langTexts) string {
	css := "\n    svg { font-family: " + uiFont + `; }
    .inactive { opacity: 0.16; animation: dimCycle 9s ease-in-out infinite; }
    .ctx-halo-g { opacity: 1; animation: ctxCycle 9s ease-in-out infinite; }
    .ctx-body { stroke: #0891b2; stroke-width: 1.8; stroke-dasharray: 4 3; animation: ctxBodyCycle 9s ease-in-out infinite; }
    .flow-pulse { stroke-dasharray: 8 18; stroke-dashoffset: 0; opacity: 0; animation: pulseFlow 9s linear infinite; }
    .chip-all-bg { fill: #f4f6f9; stroke: #d5dbe3; animation: chipAllBg 9s ease-in-out infinite; }
    .chip-all-tx { fill: #1e293b; animation: chipAllTx 9s ease-in-out infinite; }
    .chip-flow-bg { fill: #2563eb; stroke: #2563eb; animation: chipFlowBg 9s ease-in-out infinite; }
    .chip-flow-tx { fill: #ffffff; animation: chipFlowTx 9s ease-in-out infinite; }
    .btn-load-bg { fill: #f4f6f9; stroke: #d5dbe3; animation: loadHl 9s ease-in-out infinite; }
    .btn-route-bg { fill: #f4f6f9; stroke: #d5dbe3; animation: routeHl 9s ease-in-out infinite; }
    .s1 { opacity: 0.45; animation: step1 9s ease-in-out infinite; }
    .s2 { opacity: 0.45; animation: step2 9s ease-in-out infinite; }
    .s3 { opacity: 1; font-weight: 700; animation: step3 9s ease-in-out infinite; }

    @keyframes dimCycle {
      0%, 44% { opacity: 1; }
      52%, 82% { opacity: 0.16; }
      90%, 100% { opacity: 1; }
    }
    @keyframes ctxCycle {
      0%, 45% { opacity: 0; }
      52%, 82% { opacity: 1; }
      90%, 100% { opacity: 0; }
    }
    @keyframes ctxBodyCycle {
      0%, 45% { stroke: #94a3b8; stroke-width: 1.2; stroke-dasharray: none; }
      52%, 82% { stroke: #0891b2; stroke-width: 1.8; stroke-dasharray: 4 3; }
      90%, 100% { stroke: #94a3b8; stroke-width: 1.2; stroke-dasharray: none; }
    }
    @keyframes pulseFlow {
      0%, 20% { opacity: 0; stroke-dashoffset: 0; }
      24%, 84% { opacity: 0.9; stroke-dashoffset: -156; }
      90%, 100% { opacity: 0; stroke-dashoffset: -180; }
    }
    @keyframes chipAllBg {
      0%, 45% { fill: #2563eb; stroke: #2563eb; }
      52%, 82% { fill: #f4f6f9; stroke: #d5dbe3; }
      90%, 100% { fill: #2563eb; stroke: #2563eb; }
    }
    @keyframes chipAllTx {
      0%, 45% { fill: #ffffff; }
      52%, 82% { fill: #1e293b; }
      90%, 100% { fill: #ffffff; }
    }
    @keyframes chipFlowBg {
      0%, 45% { fill: #f4f6f9; stroke: #d5dbe3; }
      52%, 82% { fill: #2563eb; stroke: #2563eb; }
      90%, 100% { fill: #f4f6f9; stroke: #d5dbe3; }
    }
    @keyframes chipFlowTx {
      0%, 45% { fill: #1e293b; }
      52%, 82% { fill: #ffffff; }
      90%, 100% { fill: #1e293b; }
    }
    @keyframes loadHl {
      0%, 20% { fill: #dbeafe; stroke: #2563eb; }
      25%, 100% { fill: #f4f6f9; stroke: #d5dbe3; }
    }
    @keyframes routeHl {
      0%, 21% { fill: #f4f6f9; stroke: #d5dbe3; }
      25%, 45% { fill: #dbeafe; stroke: #2563eb; }
      50%, 100% { fill: #f4f6f9; stroke: #d5dbe3; }
    }
    @keyframes step1 {
      0%, 22% { opacity: 1; fill: #2563eb; }
      26%, 100% { opacity: 0.45; fill: #64748b; }
    }
    @keyframes step2 {
      0%, 21% { opacity: 0.45; fill: #64748b; }
      25%, 47% { opacity: 1; fill: #2563eb; }
      52%, 100% { opacity: 0.45; fill: #64748b; }
    }
    @keyframes step3 {
      0%, 46% { opacity: 0.45; fill: #64748b; }
      52%, 83% { opacity: 1; fill: #0891b2; }
      90%, 100% { opacity: 0.45; fill: #64748b; }
    }
    @media (prefers-reduced-motion: reduce) {
      * { animation: none !important; }
    }
    `

	lines := []string{
		fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" role="img">`, svgWidth, svgHeight, svgWidth, svgHeight),
		fmt.Sprintf(`  <desc>%s</desc>`, xmlEscape(t.desc)),
		`  <defs>`,
		`    <marker id="arr-base" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker>`,
		`    <marker id="arr-flow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/></marker>`,
		`    <marker id="arr-auth" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9333ea"/></marker>`,
		`    <marker id="arr-api" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ea580c"/></marker>`,
		`    <marker id="arr-obs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#16a34a"/></marker>`,
		`  </defs>`,
		fmt.Sprintf(`  <style>%s</style>`, css),
		fmt.Sprintf(`  <rect width="%d" height="%d" rx="12" fill="#ffffff" stroke="#d5dbe3" stroke-width="1"/>`, svgWidth, svgHeight),
		fmt.Sprintf(`  <rect x="1" y="1" width="%d" height="42" rx="11" fill="#ffffff"/>`, svgWidth-2),
		fmt.Sprintf(`  <line x1="1" y1="43" x2="%d" y2="43" stroke="#d5dbe3" stroke-width="1"/>`, svgWidth-1),
		fmt.Sprintf(`  <text x="16" y="27" font-size="13" font-weight="700" fill="#1e293b">%s</text>`, xmlEscape(t.title)),
		`  <rect class="btn-route-bg" x="434" y="10" width="84" height="24" rx="6" stroke-width="1"/>`,
		fmt.Sprintf(`  <text x="476" y="26" text-anchor="middle" font-size="11" fill="#1e293b">%s</text>`, xmlEscape(t.bRoute)),
		`  <rect class="btn-load-bg" x="526" y="10" width="84" height="24" rx="6" stroke-width="1"/>`,
		fmt.Sprintf(`  <text x="568" y="26" text-anchor="middle" font-size="11" fill="#1e293b">%s</text>`, xmlEscape(t.bLoad)),
		`  <rect x="618" y="10" width="24" height="24" rx="6" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>`,
		`  <path d="M625 20 L630 25 L635 20" fill="none" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
		`  <line x1="652" y1="12" x2="652" y2="32" stroke="#d5dbe3" stroke-width="1"/>`,
		`  <rect x="662" y="11" width="112" height="22" rx="11" fill="#f0fdf4" stroke="#86efac" stroke-width="1"/>`,
		`  <path d="M674.6 21 V19.2 a2.4 2.4 0 0 1 4.8 0 V21" fill="none" stroke="#15803d" stroke-width="1.4"/>`,
		`  <rect x="672.5" y="21" width="9" height="6.5" rx="1.4" fill="#15803d"/>`,
		`  <text x="688" y="26" font-size="10.5" font-weight="700" letter-spacing="0.4" fill="#15803d">LOCAL ONLY</text>`,
		`  <rect x="782" y="10" width="84" height="24" rx="6" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>`,
		fmt.Sprintf(`  <text x="792" y="26" font-size="11" font-weight="700"><tspan fill="#64748b">LANG:</tspan><tspan fill="#1e293b"> %s</tspan></text>`, xmlEscape(t.langCode)),
		`  <path d="M849 20 L853 24 L857 20" fill="none" stroke="#1e293b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>`,
		fmt.Sprintf(`  <rect x="1" y="44" width="%d" height="34" fill="#ffffff"/>`, svgWidth-2),
		fmt.Sprintf(`  <line x1="1" y1="78" x2="%d" y2="78" stroke="#d5dbe3" stroke-width="1"/>`, svgWidth-1),
		fmt.Sprintf(`  <text x="16" y="65" font-size="11" font-weight="700" fill="#64748b">%s</text>`, xmlEscape(t.lbTitle)),
		`  <rect class="chip-all-bg" x="78" y="50" width="58" height="22" rx="11" stroke-width="1"/>`,
		fmt.Sprintf(`  <text class="chip-all-tx" x="107" y="65" text-anchor="middle" font-size="11">%s</text>`, xmlEscape(t.lbAll)),
		`  <rect x="144" y="50" width="102" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>`,
		`  <circle cx="157" cy="61" r="4" fill="#9333ea"/>`,
		fmt.Sprintf(`  <text x="167" y="65" font-size="11" fill="#1e293b">%s</text>`, xmlEscape(t.lbAuth)),
		`  <rect class="chip-flow-bg" x="254" y="50" width="106" height="22" rx="11" stroke-width="1"/>`,
		`  <circle cx="267" cy="61" r="4" fill="#60a5fa" stroke="#ffffff" stroke-width="1.2"/>`,
		fmt.Sprintf(`  <text class="chip-flow-tx" x="277" y="65" font-size="11">%s</text>`, xmlEscape(t.lbFlow)),
		`  <rect x="368" y="50" width="96" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>`,
		`  <circle cx="381" cy="61" r="4" fill="#ea580c"/>`,
		fmt.Sprintf(`  <text x="391" y="65" font-size="11" fill="#1e293b">%s</text>`, xmlEscape(t.lbAPI)),
		`  <rect x="472" y="50" width="108" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>`,
		`  <circle cx="485" cy="61" r="4" fill="#16a34a"/>`,
		fmt.Sprintf(`  <text x="495" y="65" font-size="11" fill="#1e293b">%s</text>`, xmlEscape(t.lbObs)),
		`  <rect x="614" y="50" width="250" height="22" rx="11" fill="#eff6ff" stroke="#bfdbfe" stroke-width="1"/>`,
		fmt.Sprintf(`  <text x="739" y="65" text-anchor="middle" font-size="10.5" fill="#1d4ed8">%s</text>`, xmlEscape(t.dropPill)),
		fmt.Sprintf(`  <rect x="1" y="79" width="%d" height="322" fill="#f4f6f9"/>`, svgWidth-2),
		"  " + renderGroupBox(24, 172, t.gEdge, "inactive"),
		"  " + renderGroupBox(230, 184, t.gCore, ""),
		"  " + renderGroupBox(450, 178, t.gAsync, ""),
		"  " + renderGroupBox(664, 192, t.gData, ""),
		`  <g class="inactive">`,
		`    <path d="M 180 156 H 212 V 156 H 246" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arr-base)"/>`,
		`    <path d="M 110 182 V 214" fill="none" stroke="#ea580c" stroke-width="1.5" marker-end="url(#arr-api)"/>`,
		`    <path d="M 180 238 H 212 V 238 H 246" fill="none" stroke="#ea580c" stroke-width="1.5" marker-end="url(#arr-api)"/>`,
		`    <path d="M 180 250 H 204 V 336 H 246" fill="none" stroke="#9333ea" stroke-width="1.5" marker-end="url(#arr-auth)"/>`,
		`    <path d="M 322 264 V 310" fill="none" stroke="#9333ea" stroke-width="1.5" marker-end="url(#arr-auth)"/>`,
		`    <path d="M 398 336 H 434 V 366 H 644 V 336 H 680" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#arr-obs)"/>`,
		`    <path d="M 612 248 H 648 V 324 H 680" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#arr-obs)"/>`,
		`  </g>`,
		`  <g>`,
		`    <path d="M 322 182 V 214" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>`,
		`    <path d="M 398 232 H 430 V 156 H 466" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>`,
		`    <path d="M 539 182 V 214" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>`,
		`    <path d="M 612 234 H 644 V 156 H 680" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>`,
		`    <path d="M 398 248 H 436 V 292 H 644 V 242 H 680" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>`,
		`    <path class="flow-pulse" d="M 322 182 V 214" fill="none" stroke="#93c5fd" stroke-width="2.5"/>`,
		`    <path class="flow-pulse" d="M 398 232 H 430 V 156 H 466" fill="none" stroke="#93c5fd" stroke-width="2.5"/>`,
		`    <path class="flow-pulse" d="M 539 182 V 214" fill="none" stroke="#93c5fd" stroke-width="2.5"/>`,
		`    <path class="flow-pulse" d="M 612 234 H 644 V 156 H 680" fill="none" stroke="#93c5fd" stroke-width="2.5"/>`,
		`    <path class="flow-pulse" d="M 398 248 H 436 V 292 H 644 V 242 H 680" fill="none" stroke="#93c5fd" stroke-width="2.5"/>`,
		`    <text x="358" y="201" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">1. Submit</text>`,
		`    <text x="434" y="148" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">2. Publish</text>`,
		`    <text x="580" y="201" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">3. Consume</text>`,
		`    <text x="646" y="148" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">4. Update</text>`,
		`    <text x="539" y="287" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">Authorize</text>`,
		`  </g>`,
		"  " + renderNodeBox(40, 130, 140, "CDN / WAF", t.nCDNSub, "#f1f5f9", t.ctxTag, nodeOpts{cls: "inactive"}),
		"  " + renderNodeBox(40, 214, 140, "API Gateway", t.nGWSub, "#f1f5f9", t.ctxTag, nodeOpts{cls: "inactive", dots: []string{"#9333ea", "#ea580c"}}),
		"  " + renderNodeBox(246, 130, 152, "Storefront", t.nWebSub, "#e0eaff", t.ctxTag, nodeOpts{ctx: true}),
		"  " + renderNodeBox(246, 214, 152, "Order API", t.nOrdSub, "#e0eaff", t.ctxTag, nodeOpts{dots: []string{"#9333ea", "#2563eb", "#ea580c"}}),
		"  " + renderNodeBox(246, 310, 152, "IdP / OAuth", t.nIdPSub, "#fde2e2", t.ctxTag, nodeOpts{cls: "inactive", dots: []string{"#9333ea"}}),
		"  " + renderNodeBox(466, 130, 146, "Order Queue", t.nQSub, "#d5f2ee", t.ctxTag, nodeOpts{dots: []string{"#2563eb"}}),
		"  " + renderNodeBox(466, 214, 146, "Fulfillment", t.nWrkSub, "#d5f2ee", t.ctxTag, nodeOpts{dots: []string{"#2563eb", "#16a34a"}}),
		"  " + renderNodeBox(680, 130, 160, "Primary DB", t.nDBSub, "#fbf3dc", t.ctxTag, nodeOpts{rx: 16, ctx: true}),
		"  " + renderNodeBox(680, 214, 160, "Payment API", t.nPaySub, "#fde2e2", t.ctxTag, nodeOpts{dots: []string{"#ea580c", "#2563eb"}}),
		"  " + renderNodeBox(680, 310, 160, "Logs & Metrics", t.nSIEMSub, "#eceff3", t.ctxTag, nodeOpts{cls: "inactive", dots: []string{"#16a34a"}}),
		fmt.Sprintf(`  <rect x="1" y="401" width="%d" height="38" rx="11" fill="#ffffff"/>`, svgWidth-2),
		fmt.Sprintf(`  <line x1="1" y1="401" x2="%d" y2="401" stroke="#d5dbe3" stroke-width="1"/>`, svgWidth-1),
		fmt.Sprintf(`  <text class="s1" x="150" y="424" text-anchor="middle" font-size="11.5">%s</text>`, xmlEscape(t.step1)),
		fmt.Sprintf(`  <text class="s2" x="440" y="424" text-anchor="middle" font-size="11.5">%s</text>`, xmlEscape(t.step2)),
		fmt.Sprintf(`  <text class="s3" x="720" y="424" text-anchor="middle" font-size="11.5">%s</text>`, xmlEscape(t.step3)),
		`</svg>`,
	}
	return strings.Join(lines, "\n") + "\n"
}

func checkReadmeAlt(root string, t langTexts) string {
	readmePath := filepath.Join(root, t.readme)
	data, err := os.ReadFile(readmePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return fmt.Sprintf("Missing %s", t.readme)
		}
		return fmt.Sprintf("Failed to read %s: %v", t.readme, err)
	}
	target := fmt.Sprintf("](docs/images/%s)", t.file)
	pat := regexp.MustCompile(`!\[([^\]]*)\]\(docs/images/` + regexp.QuoteMeta(t.file) + `\)`)
	m := pat.FindStringSubmatch(string(data))
	if m == nil {
		return fmt.Sprintf("%s does not embed docs/images/%s (%s)", t.readme, t.file, target)
	}
	if m[1] != t.desc {
		return fmt.Sprintf("%s alt text differs from SVG <desc> for %s", t.readme, t.file)
	}
	return ""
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

func run(args []string, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("make-readme-svgs", flag.ContinueOnError)
	fs.SetOutput(stderr)
	check := fs.Bool("check", false, "Fail if committed SVGs or README alt texts differ.")
	rootFlag := fs.String("root", "", "Repository root directory (auto-detected from go.mod if omitted).")
	if err := fs.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return 0
		}
		return 2
	}
	if fs.NArg() > 0 {
		_, _ = fmt.Fprintf(stderr, "error: unexpected arguments: %v\n", fs.Args())
		return 2
	}

	root := *rootFlag
	if root == "" {
		var err error
		root, err = findRepoRoot()
		if err != nil {
			_, _ = fmt.Fprintf(stderr, "error: %v\n", err)
			return 1
		}
	}

	imagesDir := filepath.Join(root, "docs", "images")
	var errs []string
	for _, info := range languages {
		svgPath := filepath.Join(imagesDir, info.file)
		relPath := filepath.ToSlash(filepath.Join("docs", "images", info.file))
		svg := renderSVG(info)
		if *check {
			data, err := os.ReadFile(svgPath)
			if err != nil {
				if errors.Is(err, os.ErrNotExist) {
					errs = append(errs, fmt.Sprintf("Missing %s", relPath))
				} else {
					errs = append(errs, fmt.Sprintf("Failed to read %s: %v", relPath, err))
				}
			} else if string(data) != svg {
				errs = append(errs, fmt.Sprintf("Out of date: %s (run go tool make-readme-svgs)", relPath))
			}
			if altErr := checkReadmeAlt(root, info); altErr != "" {
				errs = append(errs, altErr)
			}
		} else {
			if err := os.MkdirAll(imagesDir, 0o750); err != nil {
				errs = append(errs, fmt.Sprintf("Failed to create %s: %v", filepath.ToSlash(filepath.Join("docs", "images")), err))
				continue
			}
			if err := os.WriteFile(svgPath, []byte(svg), 0o600); err != nil {
				errs = append(errs, fmt.Sprintf("Failed to write %s: %v", relPath, err))
				continue
			}
			_, _ = fmt.Fprintf(stdout, "wrote %s\n", relPath)
		}
	}

	if len(errs) > 0 {
		for _, e := range errs {
			_, _ = fmt.Fprintf(stderr, "error: %s\n", e)
		}
		return 1
	}
	if *check {
		_, _ = fmt.Fprintln(stdout, "ok: README SVGs and alt texts match make-readme-svgs")
	}
	return 0
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}
