# Diagram JSON Format

日本語版は [json-format.ja.md](json-format.ja.md) にあります。

Examples live in [`examples/`](../examples/):
- `ecommerce-layers.json` — 4-layer E-Commerce Platform (13 nodes, 4 groups, 21 edges)
- `webapp-layers.json` — 3-layer Web App
- `webapp.json` — Basic Web App (`layout: "lr"`)
- `webapp-before.json` / `webapp-after.json` — Before/after pair with fixed coordinates (`layout: "keep"`)

```json
{
  "id": "example-webapp",
  "title": "Sample Web App",
  "source": {
    "repo": "example/webapp",
    "commit": "0123abc",
    "files": ["docs/architecture.md", "compose.yaml"]
  },
  "layers": [
    { "id": "flow", "label": "Data Flow", "color": "#2563eb" }
  ],
  "groups": [
    { "id": "g-web", "label": "Web Tier" },
    { "id": "g-data", "label": "Data Tier" }
  ],
  "nodes": [
    { "id": "user", "label": "Browser", "kind": "actor", "h": 44 },
    { "id": "api", "label": "api", "sub": "REST API", "kind": "service", "group": "g-web" },
    { "id": "db", "label": "database", "sub": "RDB", "kind": "db", "group": "g-data" }
  ],
  "edges": [
    ["user", "api", "HTTPS"],
    { "id": "e1", "from": "api", "to": "db", "label": "SQL", "layers": ["flow"] }
  ]
}
```

## Top-Level Fields

| Field | Required | Description |
| --- | --- | --- |
| `id` | Recommended | Browser `localStorage` key suffix (`arch-diagram-editor:<id>`). Falls back to `title`, then `default`. |
| `title` | Recommended | Displayed in page title, header, and Export Diff heading. |
| `source` | Optional | Provenance string or `{ "repo", "commit", "files", "note" }` shown in Export Diff. |
| `kinds` | Optional | Replaces the 8 built-in node kinds (see [Kinds](#kinds)). |
| `layers` | Optional | Array of layer definitions `[{ "id", "label", "color"? }]` (see [Layers](#layers)). |
| `frame` | Optional | Export bounding box `{ "x", "y", "w", "h" }` (`w > 0`, `h > 0`), by default the bounding box of the boxes, groups and bend points with 30px padding, widened where an edge label would be cut. |
| `layout` | Optional | `"lr"` (auto left-to-right column layout) or `"keep"` (use explicit coordinates). Defaults to `"keep"` if all nodes and groups have `x` and `y`, otherwise `"lr"`. |
| `groups` | Optional | Group containers (see [Groups](#groups)). |
| `nodes` | **Required** | Architecture boxes (see [Nodes](#nodes)). |
| `edges` | Optional | Directed connections (see [Edges](#edges)). |

## Groups

| Field | Description |
| --- | --- |
| `id` | **Required.** Must be unique. |
| `label` | Header bar label. |
| `x`, `y`, `w`, `h` | Coordinates and dimensions (required when `layout: "keep"`). |
| `note` | Optional note included in Export Diff. |

## Nodes

| Field | Description |
| --- | --- |
| `id` | **Required.** Must be unique. Referenced by edge `from` and `to`. |
| `label` | Display title (defaults to `id`). |
| `sub` | Subtitle text (supports `\n` line breaks). |
| `kind` | Key in `kinds` (defaults to first kind). Unknown kinds fail validation. |
| `group` | Group `id` used during `"lr"` auto-layout. After layout, membership is determined geometrically by node center. |
| `x`, `y` | Coordinates (required when `layout: "keep"`). |
| `w`, `h` | Dimensions (defaults to `170` × `60`). |
| `status` | Change marker: `"keep"` (default), `"new"`, `"change"`, or `"remove"`. |
| `layers` | Optional array of layer `id`s (e.g. `["auth", "api"]`). Omitted or empty means "Base" (shared). |
| `note` | Optional rationale or memo. |
| `detail` | Optional description, opened in a panel right of the diagram when the node is clicked (see [Descriptions](#descriptions)). Empty or missing means no description. |
| `detailFormat` | How `detail` is shown: `"text"` (default) or `"html"`. |

## Edges

An edge can be a shorthand tuple `[from, to, label?, dashed?]` or an object:

```json
{
  "id": "e-flow-1",
  "from": "web",
  "to": "api",
  "label": "1. Submit",
  "dashed": false,
  "status": "keep",
  "layers": ["flow"],
  "note": "",
  "pts": [{ "x": 360, "y": 140 }, { "x": 420, "y": 140 }]
}
```

- `from` / `to`: Must reference existing node `id`s.
- `id`: Defaults to `e<index>`. Used by Export Diff to match edges.
- `label`: Text drawn beside the line, at a place the editor and the image export pick clear of boxes, other labels and group titles (the place is not stored).
- `dashed`: Renders as a dashed line for indirect or optional flows.
- `pts`: Optional array of intermediate bend points `[{ "x", "y" }, ...]`.

## Descriptions

A node can carry a longer description in `detail`, as plain text (default) or as HTML:

```json
"nodes": [
  { "id": "api", "label": "api", "kind": "service",
    "detail": "Owns /v1/*.\nRunbook: https://example.com/runbooks/api" },
  { "id": "db", "label": "database", "kind": "db", "detailFormat": "html",
    "detail": "<h3>Tables</h3><ul><li><code>orders</code></li><li><code>users</code></li></ul>" }
]
```

- **Opening and closing**
  - Nodes with a description show 📄 in their top-left corner.
  - Clicking such a node (without dragging it) opens its description in a panel right of the diagram.
  - ✕, `Esc`, a click on empty canvas, or selecting anything else closes the panel.
  - While the focus is inside an HTML description, `Esc` goes to the frame, so click outside it or use ✕.
  - At widths of 760px or less, the panel covers the diagram instead of taking a column.
  - The side panel edits the description of the selected node (format and text), and **Show description** opens it.
- **`"text"`**
  - The text is shown as it is: line breaks and spaces are kept, and nothing in it is read as HTML.
  - `http://` and `https://` URLs become links that open in a new tab without a referrer.
- **`"html"`**
  - The HTML is shown only inside a sandboxed frame (`<iframe sandbox srcdoc>`) and never becomes part of the editor page.
  - The frame gets no sandbox permissions: no scripts, no access to the editor (no `allow-same-origin`), no forms, popups or navigation of the editor.
  - A Content Security Policy at the top of the frame lets nothing load from the network: `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'`.
  - Before the HTML goes into the frame, the editor removes what could still reach the network or leave the frame: `<script>`, `<iframe>`, `<object>`, `<embed>`, `<link>`, `<meta>`, `<base>`, `<template>` and similar elements, and the targets of links and forms.
  - Links keep their text and show where they pointed as a tooltip, but do not open.
  - Style with `<style>` elements or `style` attributes, and use `data:` URLs or inline `<svg>` for images.
- **Exports**
  - Export JSON and Load JSON keep `detail` and `detailFormat` (the default `"text"` is left out).
  - Export Image (SVG / PNG) leaves descriptions and the 📄 mark out.
  - Export Diff names added, removed and changed descriptions (and format changes) without quoting them.

## Layers

```json
"layers": [
  { "id": "auth", "label": "Auth & RBAC", "color": "#9333ea" },
  { "id": "flow", "label": "Order Flow", "color": "#2563eb" }
]
```

- `id`: **Required.** Unique identifier referenced by node/edge `layers` and `--layers`.
- `label`: Display name in layer bar, inspector panel, and Export Diff.
- `color`: Optional CSS color applied to `keep` edges, arrowheads, and node indicator dots.

When filtering layers, nodes not belonging to the active layer that are endpoints of an active edge are automatically highlighted as **Endpoint (`END` / `端点`)** context nodes so the diagram remains readable.

## Kinds

```json
"kinds": {
  "svc": { "name": "Service", "color": "#e0eaff", "dark": "#1e3157" },
  "store": { "name": "Storage", "color": "#fbf3dc", "dark": "#3f3418", "round": true }
}
```

Built-in kinds when `kinds` is omitted: `actor`, `entry`, `service`, `job`, `db` (`round: true`), `ai`, `unused`, `ext`.

## Frame & Aligned Exports

Setting the same `frame` across before/after diagrams ensures identical coordinates land on identical pixels in SVG and PNG exports:

- PNG dimensions are `round(w * scale)` × `round(h * scale)`.
- `scripts/export.sh --align before.json after.json` computes the union bounding box across all inputs and writes the shared `frame` back to each JSON.

## Validation

When loading embedded or user-supplied JSON, the editor validates:
- Valid JSON object with a `nodes` array
- Non-empty, unique `id`s across `layers`, `groups`, `nodes`, and `edges`
- Known `kind`, `group`, `from`/`to`, and `layers` references
- Valid CSS color values for layer `color`
- Node `detail` is a string and `detailFormat` is `"text"` or `"html"`
- Valid `layout` (`"lr"` or `"keep"`) and coordinates when `layout: "keep"`
- Valid `frame` (`x`, `y`, `w > 0`, `h > 0`)
