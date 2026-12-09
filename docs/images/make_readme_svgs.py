#!/usr/bin/env python3
"""Generate animated hero SVGs for README.md and README.ja.md.

- CSS @keyframes only (GitHub renders README SVGs inside <img> with strict CSP; no JS or SMIL).
- Explicit light background so the diagram reads identically on GitHub's light and dark themes.
- Under prefers-reduced-motion: reduce (and in static viewers), animations are disabled and the
  base styles show the key frame: PCB-style orthogonal routing with the Order Flow layer active
  and context endpoint nodes highlighted.
- Use --check in CI to verify committed SVGs and README alt texts match this script.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent

UI_FONT = (
    '"Segoe UI", "Yu Gothic UI", Meiryo, "Hiragino Sans", "Noto Sans CJK JP", '
    '"Noto Sans JP", system-ui, sans-serif'
)
MONO_FONT = 'ui-monospace, Consolas, Menlo, "DejaVu Sans Mono", monospace'

W = 880
H = 440

TEXTS = {
    "en": {
        "file": "readme-hero.en.svg",
        "readme": "README.md",
        "desc": (
            "Animated preview of arch-diagram-editor running locally in a browser: "
            "a 4-layer E-Commerce architecture diagram is loaded from local JSON with PCB-style "
            "orthogonal auto-routing, then filtered to the Order Flow layer so inactive nodes dim "
            "and connected base nodes highlight with END endpoint tags, before returning to the full view."
        ),
        "title": "Architecture Diagram Editor — E-Commerce Platform",
        "b_route": "Auto-route",
        "b_load": "Load JSON",
        "lang_code": "EN",
        "lb_title": "Layers:",
        "lb_all": "All",
        "lb_auth": "Auth & RBAC",
        "lb_flow": "Order Flow",
        "lb_api": "API Calls",
        "lb_obs": "Observability",
        "g_edge": "Edge & Gateway",
        "g_core": "Core Services",
        "g_async": "Async & Workers",
        "g_data": "Data & External",
        "n_cdn_sub": "Edge Cache",
        "n_gw_sub": "TLS / Rate Limit",
        "n_web_sub": "SSR / SPA",
        "n_order_sub": "Checkout / Cart",
        "n_idp_sub": "OIDC / RBAC",
        "n_queue_sub": "Event Bus",
        "n_worker_sub": "Stock / Email",
        "n_db_sub": "Orders / Users",
        "n_pay_sub": "External PSP",
        "n_siem_sub": "SIEM / Traces",
        "ctx_tag": "END",
        "drop_pill": "Drop .json locally — zero uploads",
        "step_1": "1. Load local .json",
        "step_2": "2. PCB orthogonal routing",
        "step_3": "3. Solo layer + endpoint highlight",
    },
    "ja": {
        "file": "readme-hero.ja.svg",
        "readme": "README.ja.md",
        "desc": (
            "ブラウザ内で完結する構成図エディタ arch-diagram-editor の動作イメージ。"
            "手元の JSON から 4 レイヤー構成の EC プラットフォーム図を読み込み、"
            "回路基板風の直交自動配線で整えたあと、Order Flow レイヤーを単独表示して対象外ノードを薄くし、"
            "接続先の共通ノードに「端点」タグを自動強調して全体表示へ戻る流れ。"
        ),
        "title": "構成図エディタ — E-Commerce Platform",
        "b_route": "配線を整える",
        "b_load": "JSON を読む",
        "lang_code": "JA",
        "lb_title": "レイヤー:",
        "lb_all": "すべて",
        "lb_auth": "権限・認可",
        "lb_flow": "データの流れ",
        "lb_api": "API 呼び出し",
        "lb_obs": "監視・監査",
        "g_edge": "Edge & Gateway",
        "g_core": "Core Services",
        "g_async": "Async & Workers",
        "g_data": "Data & External",
        "n_cdn_sub": "Edge Cache",
        "n_gw_sub": "TLS / Rate Limit",
        "n_web_sub": "SSR / SPA",
        "n_order_sub": "Checkout / Cart",
        "n_idp_sub": "OIDC / RBAC",
        "n_queue_sub": "Event Bus",
        "n_worker_sub": "Stock / Email",
        "n_db_sub": "Orders / Users",
        "n_pay_sub": "External PSP",
        "n_siem_sub": "SIEM / Traces",
        "ctx_tag": "端点",
        "drop_pill": ".json をドロップで読込 (外部送信なし)",
        "step_1": "1. 手元の .json を読込",
        "step_2": "2. 回路基板風の直交配線",
        "step_3": "3. レイヤー単独表示 + 端点強調",
    },
}


def render_svg(lang: str) -> str:
    t = TEXTS[lang]
    e = escape
    # Base (non-animated / reduced-motion) frame shows the key visual:
    # PCB orthogonal routing + Order Flow layer soloed with endpoint highlights.
    # During the 9s CSS animation:
    #   0-22%  : Full view + Load JSON pill highlight
    #   22-48% : Full view + PCB routing pulses traveling along orthogonal paths
    #   48-84% : Solo "Order Flow" layer -> inactive items dim, Storefront/Primary DB show END/端点 halo
    #   84-100%: Smooth return to full view
    css = """
    svg { font-family: """ + UI_FONT + """; }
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
    """

    def node_box(
        x: int,
        y: int,
        w: int,
        h: int,
        title: str,
        sub: str,
        fill: str,
        *,
        rx: int = 8,
        cls: str = "",
        dots: list[str] | None = None,
        ctx: bool = False,
    ) -> str:
        parts = [f'<g class="{cls}">' if cls else "<g>"]
        if ctx:
            parts.append(
                f'<g class="ctx-halo-g">'
                f'<rect x="{x - 3}" y="{y - 3}" width="{w + 6}" height="{h + 6}" rx="{rx + 2}" '
                f'fill="none" stroke="#0891b2" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.75"/>'
                f"</g>"
            )
        body_cls = ' class="ctx-body"' if ctx else ""
        stroke_attr = "" if ctx else ' stroke="#94a3b8" stroke-width="1.2"'
        parts.append(
            f'<rect{body_cls} x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{stroke_attr}/>'
        )
        parts.append(
            f'<text x="{x + w // 2}" y="{y + 22}" text-anchor="middle" font-size="11.5" '
            f'font-weight="700" fill="#1e293b">{e(title)}</text>'
        )
        parts.append(
            f'<text x="{x + w // 2}" y="{y + 37}" text-anchor="middle" font-size="9.5" '
            f'fill="#64748b">{e(sub)}</text>'
        )
        if dots:
            for idx, col in enumerate(dots):
                parts.append(
                    f'<circle cx="{x + 10 + idx * 10}" cy="{y + h - 8}" r="3.2" '
                    f'fill="{col}" stroke="#ffffff" stroke-width="1"/>'
                )
        if ctx:
            parts.append(
                f'<g class="ctx-halo-g">'
                f'<rect x="{x + w - 31}" y="{y + h - 11}" width="28" height="13" rx="4" '
                f'fill="#ecfeff" stroke="#0891b2" stroke-width="1"/>'
                f'<text x="{x + w - 17}" y="{y + h - 1.5}" text-anchor="middle" font-size="8.5" '
                f'font-weight="700" fill="#0891b2">{e(t["ctx_tag"])}</text>'
                f"</g>"
            )
        parts.append("</g>")
        return "\n".join(parts)

    def group_box(x: int, y: int, w: int, h: int, label: str, cls: str = "") -> str:
        c = f' class="{cls}"' if cls else ""
        return (
            f"<g{c}>"
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="9" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="4 3"/>'
            f'<rect x="{x}" y="{y}" width="{w}" height="24" rx="9" fill="#94a3b8" fill-opacity="0.14"/>'
            f'<text x="{x + 10}" y="{y + 16}" font-size="11" font-weight="700" fill="#64748b">{e(label)}</text>'
            f"</g>"
        )

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">',
        f"  <desc>{e(t['desc'])}</desc>",
        "  <defs>",
        '    <marker id="arr-base" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#475569"/></marker>',
        '    <marker id="arr-flow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#2563eb"/></marker>',
        '    <marker id="arr-auth" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9333ea"/></marker>',
        '    <marker id="arr-api" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ea580c"/></marker>',
        '    <marker id="arr-obs" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#16a34a"/></marker>',
        "  </defs>",
        f"  <style>{css}</style>",
        # Outer white canvas so GitHub light & dark themes render cleanly
        f'  <rect width="{W}" height="{H}" rx="12" fill="#ffffff" stroke="#d5dbe3" stroke-width="1"/>',
        # Window header bar
        f'  <rect x="1" y="1" width="{W - 2}" height="42" rx="11" fill="#ffffff"/>',
        f'  <line x1="1" y1="43" x2="{W - 1}" y2="43" stroke="#d5dbe3" stroke-width="1"/>',
        f'  <text x="16" y="27" font-size="13" font-weight="700" fill="#1e293b">{e(t["title"])}</text>',
        # Header: one-line toolbar (tools that do not fit wait behind the expand button),
        # then the green LOCAL ONLY badge and the LANG menu in the top-right corner
        '  <rect class="btn-route-bg" x="434" y="10" width="84" height="24" rx="6" stroke-width="1"/>',
        f'  <text x="476" y="26" text-anchor="middle" font-size="11" fill="#1e293b">{e(t["b_route"])}</text>',
        '  <rect class="btn-load-bg" x="526" y="10" width="84" height="24" rx="6" stroke-width="1"/>',
        f'  <text x="568" y="26" text-anchor="middle" font-size="11" fill="#1e293b">{e(t["b_load"])}</text>',
        '  <rect x="618" y="10" width="24" height="24" rx="6" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>',
        '  <path d="M625 20 L630 25 L635 20" fill="none" stroke="#1e293b" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
        '  <line x1="652" y1="12" x2="652" y2="32" stroke="#d5dbe3" stroke-width="1"/>',
        '  <rect x="662" y="11" width="112" height="22" rx="11" fill="#f0fdf4" stroke="#86efac" stroke-width="1"/>',
        '  <path d="M674.6 21 V19.2 a2.4 2.4 0 0 1 4.8 0 V21" fill="none" stroke="#15803d" stroke-width="1.4"/>',
        '  <rect x="672.5" y="21" width="9" height="6.5" rx="1.4" fill="#15803d"/>',
        '  <text x="688" y="26" font-size="10.5" font-weight="700" letter-spacing="0.4" fill="#15803d">LOCAL ONLY</text>',
        '  <rect x="782" y="10" width="84" height="24" rx="6" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>',
        f'  <text x="792" y="26" font-size="11" font-weight="700"><tspan fill="#64748b">LANG:</tspan><tspan fill="#1e293b"> {e(t["lang_code"])}</tspan></text>',
        '  <path d="M849 20 L853 24 L857 20" fill="none" stroke="#1e293b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
        # Layer bar
        f'  <rect x="1" y="44" width="{W - 2}" height="34" fill="#ffffff"/>',
        f'  <line x1="1" y1="78" x2="{W - 1}" y2="78" stroke="#d5dbe3" stroke-width="1"/>',
        f'  <text x="16" y="65" font-size="11" font-weight="700" fill="#64748b">{e(t["lb_title"])}</text>',
        '  <rect class="chip-all-bg" x="78" y="50" width="58" height="22" rx="11" stroke-width="1"/>',
        f'  <text class="chip-all-tx" x="107" y="65" text-anchor="middle" font-size="11">{e(t["lb_all"])}</text>',
        '  <rect x="144" y="50" width="102" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>',
        '  <circle cx="157" cy="61" r="4" fill="#9333ea"/>',
        f'  <text x="167" y="65" font-size="11" fill="#1e293b">{e(t["lb_auth"])}</text>',
        '  <rect class="chip-flow-bg" x="254" y="50" width="106" height="22" rx="11" stroke-width="1"/>',
        '  <circle cx="267" cy="61" r="4" fill="#60a5fa" stroke="#ffffff" stroke-width="1.2"/>',
        f'  <text class="chip-flow-tx" x="277" y="65" font-size="11">{e(t["lb_flow"])}</text>',
        '  <rect x="368" y="50" width="96" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>',
        '  <circle cx="381" cy="61" r="4" fill="#ea580c"/>',
        f'  <text x="391" y="65" font-size="11" fill="#1e293b">{e(t["lb_api"])}</text>',
        '  <rect x="472" y="50" width="108" height="22" rx="11" fill="#f4f6f9" stroke="#d5dbe3" stroke-width="1"/>',
        '  <circle cx="485" cy="61" r="4" fill="#16a34a"/>',
        f'  <text x="495" y="65" font-size="11" fill="#1e293b">{e(t["lb_obs"])}</text>',
        # Privacy badge on right of layer bar
        '  <rect x="614" y="50" width="250" height="22" rx="11" fill="#eff6ff" stroke="#bfdbfe" stroke-width="1"/>',
        f'  <text x="739" y="65" text-anchor="middle" font-size="10.5" fill="#1d4ed8">{e(t["drop_pill"])}</text>',
        # Canvas background
        f'  <rect x="1" y="79" width="{W - 2}" height="322" fill="#f4f6f9"/>',
        # Groups (4 columns)
        "  " + group_box(24, 96, 172, 286, t["g_edge"], "inactive"),
        "  " + group_box(230, 96, 184, 286, t["g_core"]),
        "  " + group_box(450, 96, 178, 286, t["g_async"]),
        "  " + group_box(664, 96, 192, 286, t["g_data"]),
        # Inactive orthogonal edges (auth / api / obs / base)
        '  <g class="inactive">',
        '    <path d="M 180 156 H 212 V 156 H 246" fill="none" stroke="#475569" stroke-width="1.5" marker-end="url(#arr-base)"/>',
        '    <path d="M 110 182 V 214" fill="none" stroke="#ea580c" stroke-width="1.5" marker-end="url(#arr-api)"/>',
        '    <path d="M 180 238 H 212 V 238 H 246" fill="none" stroke="#ea580c" stroke-width="1.5" marker-end="url(#arr-api)"/>',
        '    <path d="M 180 250 H 204 V 336 H 246" fill="none" stroke="#9333ea" stroke-width="1.5" marker-end="url(#arr-auth)"/>',
        '    <path d="M 322 264 V 310" fill="none" stroke="#9333ea" stroke-width="1.5" marker-end="url(#arr-auth)"/>',
        '    <path d="M 398 336 H 434 V 366 H 644 V 336 H 680" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#arr-obs)"/>',
        '    <path d="M 612 248 H 648 V 324 H 680" fill="none" stroke="#16a34a" stroke-width="1.5" stroke-dasharray="5 3" marker-end="url(#arr-obs)"/>',
        "  </g>",
        # Active Order Flow orthogonal edges (PCB style, color #2563eb)
        "  <g>",
        '    <path d="M 322 182 V 214" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>',
        '    <path d="M 398 232 H 430 V 156 H 466" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>',
        '    <path d="M 539 182 V 214" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>',
        '    <path d="M 612 234 H 644 V 156 H 680" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>',
        '    <path d="M 398 248 H 436 V 292 H 644 V 242 H 680" fill="none" stroke="#2563eb" stroke-width="2" marker-end="url(#arr-flow)"/>',
        # Flowing pulses during animation
        '    <path class="flow-pulse" d="M 322 182 V 214" fill="none" stroke="#93c5fd" stroke-width="2.5"/>',
        '    <path class="flow-pulse" d="M 398 232 H 430 V 156 H 466" fill="none" stroke="#93c5fd" stroke-width="2.5"/>',
        '    <path class="flow-pulse" d="M 539 182 V 214" fill="none" stroke="#93c5fd" stroke-width="2.5"/>',
        '    <path class="flow-pulse" d="M 612 234 H 644 V 156 H 680" fill="none" stroke="#93c5fd" stroke-width="2.5"/>',
        '    <path class="flow-pulse" d="M 398 248 H 436 V 292 H 644 V 242 H 680" fill="none" stroke="#93c5fd" stroke-width="2.5"/>',
        # Edge labels (white halo stroke for readability)
        '    <text x="358" y="201" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">1. Submit</text>',
        '    <text x="434" y="148" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">2. Publish</text>',
        '    <text x="580" y="201" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">3. Consume</text>',
        '    <text x="646" y="148" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">4. Update</text>',
        '    <text x="539" y="287" text-anchor="middle" font-size="9.5" fill="#1d4ed8" stroke="#f4f6f9" stroke-width="3.5" paint-order="stroke">Authorize</text>',
        "  </g>",
        # Nodes
        "  " + node_box(40, 130, 140, 52, "CDN / WAF", t["n_cdn_sub"], "#f1f5f9", cls="inactive"),
        "  " + node_box(40, 214, 140, 52, "API Gateway", t["n_gw_sub"], "#f1f5f9", cls="inactive", dots=["#9333ea", "#ea580c"]),
        "  " + node_box(246, 130, 152, 52, "Storefront", t["n_web_sub"], "#e0eaff", ctx=True),
        "  " + node_box(246, 214, 152, 52, "Order API", t["n_order_sub"], "#e0eaff", dots=["#9333ea", "#2563eb", "#ea580c"]),
        "  " + node_box(246, 310, 152, 52, "IdP / OAuth", t["n_idp_sub"], "#fde2e2", cls="inactive", dots=["#9333ea"]),
        "  " + node_box(466, 130, 146, 52, "Order Queue", t["n_queue_sub"], "#d5f2ee", dots=["#2563eb"]),
        "  " + node_box(466, 214, 146, 52, "Fulfillment", t["n_worker_sub"], "#d5f2ee", dots=["#2563eb", "#16a34a"]),
        "  " + node_box(680, 130, 160, 52, "Primary DB", t["n_db_sub"], "#fbf3dc", rx=16, ctx=True),
        "  " + node_box(680, 214, 160, 52, "Payment API", t["n_pay_sub"], "#fde2e2", dots=["#ea580c", "#2563eb"]),
        "  " + node_box(680, 310, 160, 52, "Logs & Metrics", t["n_siem_sub"], "#eceff3", cls="inactive", dots=["#16a34a"]),
        # Bottom status timeline bar
        f'  <rect x="1" y="401" width="{W - 2}" height="38" rx="11" fill="#ffffff"/>',
        f'  <line x1="1" y1="401" x2="{W - 1}" y2="401" stroke="#d5dbe3" stroke-width="1"/>',
        f'  <text class="s1" x="150" y="424" text-anchor="middle" font-size="11.5">{e(t["step_1"])}</text>',
        f'  <text class="s2" x="440" y="424" text-anchor="middle" font-size="11.5">{e(t["step_2"])}</text>',
        f'  <text class="s3" x="720" y="424" text-anchor="middle" font-size="11.5">{e(t["step_3"])}</text>',
        "</svg>",
    ]
    return "\n".join(lines) + "\n"


def check_readme_alt(lang: str) -> str | None:
    t = TEXTS[lang]
    readme_path = ROOT / t["readme"]
    if not readme_path.exists():
        return f"Missing {t['readme']}"
    content = readme_path.read_text(encoding="utf-8")
    target = f"](docs/images/{t['file']})"
    m = re.search(r"!\[([^\]]*)\]\(docs/images/" + re.escape(t["file"]) + r"\)", content)
    if not m:
        return f"{t['readme']} does not embed docs/images/{t['file']} ({target})"
    alt = m.group(1)
    if alt != t["desc"]:
        return f"{t['readme']} alt text differs from SVG <desc> for {t['file']}"
    return None


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Generate or check README animated SVGs.")
    parser.add_argument("--check", action="store_true", help="Fail if committed SVGs or README alt texts differ.")
    args = parser.parse_args(argv)

    errors: list[str] = []
    for lang, info in TEXTS.items():
        path = HERE / info["file"]
        svg = render_svg(lang)
        if args.check:
            if not path.exists():
                errors.append(f"Missing {path.relative_to(ROOT)}")
            elif path.read_text(encoding="utf-8") != svg:
                errors.append(f"Out of date: {path.relative_to(ROOT)} (run python3 docs/images/make_readme_svgs.py)")
            alt_err = check_readme_alt(lang)
            if alt_err:
                errors.append(alt_err)
        else:
            path.write_text(svg, encoding="utf-8")
            print(f"wrote {path.relative_to(ROOT)}")

    if errors:
        for err in errors:
            print(f"error: {err}", file=sys.stderr)
        return 1
    if args.check:
        print("ok: README SVGs and alt texts match make_readme_svgs.py")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
