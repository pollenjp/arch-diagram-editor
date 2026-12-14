# Diagram JSON Format

日本語版は [json-format.ja.md](json-format.ja.md) にあります。

Examples live in [`examples/`](../examples/):
- `ecommerce-layers.json` — 4-layer E-Commerce Platform (13 nodes, 4 groups, 21 edges)
- `webapp-layers.json` — 3-layer Web App
- `webapp.json` — Basic Web App (`layout: "lr"`)
- `webapp-before.json` / `webapp-after.json` — Before/after pair with fixed coordinates (`layout: "keep"`)
- `webapp-steps.json` — One photo upload walked through in 6 steps (`steps`)
- `webapp-layer-pos.json` — A diagram with positions of its own for when the layer "非同期の処理" (background jobs) is shown alone (`layerPos`)
- `network-site.json` — The network of a site laid out as a tree (`layout: "tree"`, `roots`), with VLANs as groups and the physical wiring and what a VPN reaches as layers

The **Samples** dropdown of the editor lists them all: the page carries `webapp.json` and reads the others from GitHub when chosen (see the [README](../README.md#samples)).

```json
{
  "editor": {
    "name": "arch-diagram-editor",
    "url": "https://github.com/pollenjp/arch-diagram-editor",
    "license": "MIT"
  },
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
| `editor` | Recommended | The editor that opens the JSON, its repository and its license, which the editor writes first and ignores when reading (see [Editor](#editor-editor)). |
| `id` | Recommended | Browser `localStorage` key suffix (`arch-diagram-editor:<id>`). Falls back to `title`, then `default`. |
| `title` | Recommended | Displayed in page title, header, and Export Diff heading. |
| `source` | Optional | Provenance string or `{ "repo", "commit", "files", "note" }` shown in Export Diff. |
| `kinds` | Optional | Replaces the 8 built-in node kinds (see [Kinds](#kinds)). |
| `layers` | Optional | Array of layer definitions `[{ "id", "label", "color"? }]` (see [Layers](#layers)). |
| `frame` | Optional | Export bounding box `{ "x", "y", "w", "h" }` (`w > 0`, `h > 0`), by default the bounding box of the boxes, groups and bend points that are drawn (not what "Hide" hides) with 30px padding, widened where an edge label would be cut. |
| `layout` | Optional | `"lr"` (groups as columns, left to right), `"tb"` (groups as rows, top to bottom), `"tree"` (the edges followed from the roots downward) or `"keep"` (use explicit coordinates); see [Layouts](#layouts). Defaults to `"keep"` if all nodes and groups have `x` and `y`, otherwise `"lr"`. |
| `roots` | Optional | Node `id`s that `"tree"` starts from, in the order the trees stand (see [Layouts](#layouts)). |
| `direction` | Optional | `"lr"` or `"tb"`: the way the edges mainly go, which Auto-route goes by. Defaults to `"tb"` with `"tb"` and `"tree"`, otherwise `"lr"` (see [Layouts](#layouts)). |
| `groups` | Optional | Group containers (see [Groups](#groups)). |
| `nodes` | **Required** | Architecture boxes (see [Nodes](#nodes)). |
| `edges` | Optional | Directed connections (see [Edges](#edges)). |
| `steps` | Optional | A walk through the diagram, one step at a time (see [Steps](#steps)). |

## Editor (`editor`)

`editor` tells whoever is handed only the JSON which editor opens it, where to find that editor and under which license the editor is.

| Field | Value |
| --- | --- |
| `name` | `"arch-diagram-editor"` |
| `url` | `"https://github.com/pollenjp/arch-diagram-editor"` (the repository of the editor) |
| `license` | `"MIT"` (the license of the editor, as in [LICENSE](../LICENSE)) |

- **Whose license**
  - `license` is the license of the editor, not of the diagram.
- **Writing**
  - Export JSON (shown, copied or downloaded) always writes `editor` as the first key, with the values of the editor that writes it.
  - `scripts/export.sh --align` and `--write-json` (`export.ps1 -Align` and `-WriteJson`) put it first in the JSON they write back, too.
  - A JSON without `editor`, with other values in it or with it in another place is written back with it first even when nothing else changes, and a second run writes nothing.
- **Reading**
  - The editor does not look at `editor`: a JSON reads the same with it, without it or with any other value in it.
  - The values read are not carried over, so what the editor writes is always its own.
  - So `editor` never shows up in Export Diff, and adding or removing it does not change the base that the edits saved in the browser are compared with.
- **A JSON written by hand, by a script or by an agent**
  - Write `editor` first, with the values above.

## Layouts

`layout` decides where the nodes and groups go when the JSON has no coordinates, so a script or an agent that writes a diagram picks the layout that suits it instead of writing `x` and `y`.

| `layout` | Places | Suits |
| --- | --- | --- |
| `"lr"` | Groups as columns from left to right (in the order of `groups`), each node in the column of its group (in the order of `nodes`), and the nodes in no group left of them | A flow from the user to the deep end, one tier per column |
| `"tb"` | Groups as rows from top to bottom, each node side by side in the row of its group, and the nodes in no group in a row above them | Layers stacked from the screen side at the top to the deep side at the bottom |
| `"tree"` | Each node below the node it hangs from, following the edges from the roots downward | Networks, org charts, call trees |
| `"keep"` | The `x` and `y` (and `w` and `h`) written in the JSON | Diagrams laid out by hand, and the output of Export JSON |

```json
{
  "layout": "tree",
  "roots": ["inet"],
  "groups": [{ "id": "vlan10", "label": "VLAN 10" }],
  "nodes": [
    { "id": "inet", "label": "Internet", "kind": "ext" },
    { "id": "gw1", "label": "gw1", "sub": "Gateway", "kind": "entry", "group": "vlan10" },
    { "id": "sw1", "label": "sw1", "sub": "Switch", "kind": "service", "group": "vlan10" },
    { "id": "pc1", "label": "pc1", "kind": "actor" }
  ],
  "edges": [["inet", "gw1", "wan"], ["gw1", "sw1", "port 1"], ["sw1", "pc1", "port 2"]]
}
```

- **How `"tree"` builds the tree**
  - Write each edge from the parent (`from`, above) to the child (`to`, below).
  - The roots are `roots`, or else every node that no edge points to.
  - A node hangs from the deepest node that an edge reaches it from, so an edge that skips levels (such as one from the top to a database at the bottom) does not pull the node up.
  - Where the edges go round in a cycle, the walk is cut where it comes back to a node.
  - A node that the edges from the roots do not reach hangs from a placed node that one of its own edges points to (a child written as "child → parent").
  - What is still left starts a tree of its own at its first node that no edge points to (or at its first node).
  - Edges in no layer are followed first, then the edges of each layer in the order of `layers` (an edge in several layers goes with its first), so that a layer of overlay edges (such as what a VPN reaches) does not reshape the tree of the wiring.
  - Children, and trees side by side, keep the order of `nodes`.
- **Groups with `"tree"`**
  - A group is laid out as one block: its nodes make a small tree of their own inside it.
  - The groups and nodes that hang from the nodes of a block go below it, in the order of the nodes they hang from (left to right).
  - So groups never overlap, and an edge between two blocks may go up.
- **Group titles with `"tb"` and `"tree"`**
  - The top row inside a group starts right of the group's title, so that the edges coming down into it do not cross the title.
- **`direction`**
  - `"tb"` and `"tree"` give the diagram `"direction": "tb"`.
  - With it, Auto-route lets an edge leave a node by its bottom and enter the node below by its top (where `"lr"` uses the sides).
  - With it, an edge label may also move along its edge to a place clear of the other edges, arrowheads and group frames.
  - Export JSON (which writes `"layout": "keep"`) and `--route --write-json` write `"direction": "tb"` right after `layout`, so that the diagram keeps it.
  - A diagram without `direction` and with `"lr"` or `"keep"` lays out and routes as before.
- **In the editor**
  - **Layout L→R**, **Layout T→B** and **Layout Tree** lay out the diagram on screen the same way, so a node can be moved and the diagram laid out again.
  - They take the nodes and groups in reading order (top to bottom, left to right), each node in the smallest group it sits in, and Layout Tree takes the diagram's `roots`.
  - Layout T→B and Layout Tree set the diagram's direction to `"tb"`, and Layout L→R sets it back to `"lr"` (`Ctrl+Z` undoes both).
  - While one layer is shown alone, they arrange only what the view shows, into that layer's positions (see [Per-layer positions](#per-layer-positions-layerpos)), and Layout Tree follows the edges that the view shows.
- **Bends**
  - Every automatic layout drops the bends (`pts`) of the edges it lays out.
  - Run **Auto-route** after it, or export with `--route` (see the [README](../README.md#headless-svg--png--compare--gif-export)).

## Groups

| Field | Description |
| --- | --- |
| `id` | **Required.** Must be unique. |
| `label` | Header bar label. |
| `x`, `y`, `w`, `h` | Coordinates and dimensions (required when `layout: "keep"`). |
| `note` | Optional note included in Export Diff. |
| `layerPos` | Coordinates and dimensions for when a layer is shown alone, `{ "<layer id>": { "x", "y", "w", "h" } }` (see [Per-layer positions](#per-layer-positions-layerpos)). |

## Nodes

| Field | Description |
| --- | --- |
| `id` | **Required.** Must be unique. Referenced by edge `from` and `to`. |
| `label` | Display title (defaults to `id`). |
| `sub` | Subtitle text (supports `\n` line breaks). |
| `kind` | Key in `kinds` (defaults to first kind). Unknown kinds fail validation. |
| `group` | Group `id` used by the automatic layouts (`"lr"`, `"tb"`, `"tree"`). After layout, membership is determined geometrically by node center. |
| `x`, `y` | Coordinates (required when `layout: "keep"`). |
| `w`, `h` | Dimensions (defaults to `170` × `60`). |
| `status` | Change marker: `"keep"` (default), `"new"`, `"change"`, or `"remove"`. |
| `layers` | Optional array of layer `id`s (e.g. `["auth", "api"]`). Omitted or empty means "Base" (shared). |
| `layerPos` | Coordinates for when a layer is shown alone, `{ "<layer id>": { "x", "y" } }` (see [Per-layer positions](#per-layer-positions-layerpos)). |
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
- `id`: Defaults to `e<index>`. Used by Export Diff to match edges, and by `steps` to refer to them.
- `label`: Text drawn beside the line, at a place the editor and the image export pick clear of boxes, other labels and group titles (the place is not stored).
- `dashed`: Renders as a dashed line for indirect or optional flows.
- `pts`: Optional array of intermediate bend points `[{ "x", "y" }, ...]`.
- `layerPos`: Bend points for when a layer is shown alone, `{ "<layer id>": { "pts": [{ "x", "y" }, ...] } }` (`[]` for none; see [Per-layer positions](#per-layer-positions-layerpos)).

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
  - The frame gets only `allow-popups` and `allow-popups-to-escape-sandbox`, so that its links can open a new tab: no scripts, no access to the editor (no `allow-same-origin`), no forms, dialogs or downloads, and no navigation of the editor.
  - A Content Security Policy at the top of the frame lets nothing load from the network: `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'`.
  - Before the HTML goes into the frame, the editor removes what could still reach the network or leave the frame: `<script>`, `<noscript>`, `<iframe>`, `<object>`, `<embed>`, `<link>`, `<meta>`, `<base>`, `<template>` and similar elements, and the targets of forms.
  - Style with `<style>` elements or `style` attributes, and use `data:` URLs or inline `<svg>` for images.
- **Links in `"html"`**
  - A link to an absolute `http://`, `https://` or `mailto:` address opens in a new tab when clicked, as in `"text"`.
  - The new tab is a normal page that gets no referrer and no access to the editor or the frame (the editor sets `target="_blank"` and `rel="noopener noreferrer"` on every such link).
  - Any other target (a relative path, `#anchor`, `javascript:`, `data:`, …) is removed; the link keeps its text and shows where it pointed as a tooltip.
  - The text of a link can differ from where it goes: point at the link and check the address that the browser shows at the bottom of the window.
  - As with links on any page, pressing one may already let the browser connect to its host (a DNS lookup and a connection, but no request) before you let go, and a description can style a link to cover the whole frame.
- **Scripts in `"html"`**
  - Scripts stay stopped by default: the frame has no `allow-scripts`, and `<script>` elements are removed before the HTML goes in.
  - When the HTML has scripts (`<script>` elements or `on…` event handler attributes), the description panel shows **Run scripts** above it, next to a short note on what running them risks.
  - **Run scripts** rebuilds the frame with `allow-scripts` and with `script-src 'unsafe-inline'` added to its Content Security Policy, and inline scripts and event handler attributes run.
  - The button ignores a press that is a later click of a double-click or comes right after the button appeared, because the diagram decides where its nodes sit (a node could sit where the button shows up after the first click).
  - `allow-same-origin` is never added, so a running script cannot reach the editor, the diagram, the storage of the page or other nodes.
  - The permission is kept in this browser (`localStorage`) per diagram name and per exact description text (a SHA-256 hash of it).
  - The diagram name is the diagram's `id`, or its `title` when it has no `id`; it comes from the JSON, and diagrams with neither share one name.
  - **Stop scripts** takes the permission back, also in other tabs that show the same description.
  - Any change to the text (even one character), switching the format or deleting the node makes the permission go away, and Undo does not bring it back.
  - Nothing in the diagram JSON can allow scripts: fields such as `"allowScripts": true` are not part of the format and are dropped, and Export JSON never contains a permission.
  - With scripts running, the Content Security Policy still keeps the description itself from loading anything from the network (`fetch`, `XMLHttpRequest`, WebSocket, images, fonts, scripts, stylesheets, workers, forms); only inline scripts run (no `src`, no `eval`).
  - `<script src>`, import maps, speculation rules and `<noscript>` are removed even then, `javascript:` links do not work (a sandboxed frame ignores them), forms are not submitted, and `alert()`, `confirm()` and `prompt()` do nothing: use button click handlers and `input` events.
  - The permissions live in the storage of the page's origin, so other pages of the same origin (other projects under the same GitHub Pages host, or, in Chromium, any local file opened from `file://`) can read and change them, as they can saved diagrams.
- **What a running script can still do** (measured in Chromium)
  - It can send what is in the frame, and the fact that you opened it, to another site: by moving its own frame to another address (`location = …`), or through a `<link rel="preconnect">`, `<link rel="dns-prefetch">`, `<link rel="prerender">`, a nested frame or WebRTC that it creates.
  - It can replace what the frame shows with another site, whose owner can change it at any time; Chromium-based browsers hold that page to the same Content Security Policy (the frame's `csp` attribute) or do not show it, other browsers do not.
  - It can show a fake screen inside the frame, such as a login form.
  - It can open a new tab when you click inside the frame, and try to open an app through an address with its own scheme (browsers usually ask first).
  - It can change what you copy from inside the frame, and read a file that you drop onto it.
  - Run scripts only in descriptions you trust.
  - Export Image and Export Diff never run scripts: images leave descriptions out, and Export Diff only names description changes.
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

## Per-layer positions (`layerPos`)

`layerPos` overrides, per node, group and edge, where it sits while a layer is shown alone; use it when one diagram stacks layers with different viewpoints (such as the path of requests and the background jobs).

```json
"groups": [
  { "id": "g-async", "label": "Async", "x": 880, "y": 20, "w": 230, "h": 295,
    "layerPos": { "jobs": { "x": 880, "y": 140, "w": 460, "h": 125 } } }
],
"nodes": [
  { "id": "queue", "label": "queue", "kind": "job", "x": 910, "y": 60, "layers": ["jobs"],
    "layerPos": { "jobs": { "x": 910, "y": 180 } } }
],
"edges": [
  { "id": "e-result", "from": "worker", "to": "db", "layers": ["jobs"], "pts": [{ "x": 1156, "y": 266 }],
    "layerPos": { "jobs": { "pts": [{ "x": 1375, "y": 201 }] } } }
]
```

| On | Value |
| --- | --- |
| Nodes | `{ "<layer id>": { "x", "y" } }` |
| Groups | `{ "<layer id>": { "x", "y", "w", "h" } }` (without `w` / `h`: the size of the group) |
| Edges | `{ "<layer id>": { "pts": [{ "x", "y" }, …] } }` (`[]` for no bends) |

- **Which positions a view draws**
  - A view of exactly one layer (only that chip selected in the layer bar, whether "Base" is on or off) is drawn with that layer's positions.
  - What has a `layerPos` for that layer sits there; everything else sits at its shared position (`x`, `y`, `w`, `h`, `pts`).
  - All layers, two or more layers together and "Base" alone are drawn with the shared positions (so that nodes placed for different layers do not land on each other).
  - `scripts/export.sh` and `scripts/export.ps1` do the same: with exactly one layer in `--layers` (`-Layers`), they draw that layer's positions.
- **Moving things in the editor**
  - Nodes, groups (their size too) and bends moved while one layer is shown alone go to that layer's `layerPos`; the shared positions stay as they are.
  - In such a view, **Auto-route**, **Auto** and the Layout buttons (**Layout L→R**, **Layout T→B**, **Layout Tree**) arrange only what the view shows (not what it dims or hides), into the layer's positions.
  - Moving things in any other view changes the shared positions, and what has no `layerPos` for a layer moves in that layer's view too.
  - Something moved back to its shared position drops out of `layerPos`.
  - The number after **This layer's positions** in the layer bar counts the nodes, groups and edges placed apart from the shared positions, and **Use shared positions** drops all of that layer's `layerPos`.
  - **Use shared position** in the side panel puts back only the selected item.
  - Added and duplicated items take the place where they are put as their shared position, without `layerPos`.
- **Group frames with "Hide"**
  - While one layer is shown alone with "Hide", a group without a frame in that layer's positions is drawn just big enough to hold the nodes (and groups inside) that it shows.
  - The margins are those of **Wrap in group (G)** (30px at the sides, 40px above, 25px below), and the frame never grows past the group's shared frame.
  - Such a frame follows the nodes inside when they move.
  - Moving or resizing such a frame puts that frame into the layer's positions.
  - With "Dim", and with two or more layers together, frames are not shrunk (a shrunk frame written to the shared positions would change the frame in every other view).
- **Bends**
  - An edge without a `layerPos` for the layer is drawn with its shared bends (`pts`).
  - When nodes sit elsewhere than in the shared positions such lines take detours, so run **Auto-route** in that layer's view, or write the bends in with `--route --write-json` on export (see the [README](../README.md#headless-svg--png--compare--gif-export)).
  - With "Dim", the nodes and edges of other layers are drawn faded at their shared positions, so they can overlap the nodes of the layer's positions.
- **Saving, undo and export**
  - `Ctrl+Z`, the saved edits in this browser, Export JSON and Load JSON keep `layerPos`.
  - Export Diff lists nodes whose group changed in a layer's positions (apart from changes in the shared positions), and the groups after the changes for each layer that has positions of its own.
  - Deleting a layer drops its `layerPos` too (`Ctrl+Z` brings it back).
  - Steps highlight in the positions of the current view.
  - A diagram without `layerPos` works as before (its saved-edits base does not change either).

## Steps

`steps` walks a reader through the diagram one step at a time: each step names the nodes and edges it is about, and the editor highlights them and fades the rest.

```json
"steps": [
  { "id": "open", "title": "Open the page", "text": "The browser gets the page through the load balancer.",
    "edges": ["e-https", "e-page"] },
  { "id": "save", "title": "Save the order", "text": "api writes the order to the database.\nRunbook: https://example.com/runbooks/orders",
    "nodes": ["api"], "edges": ["e-db"] }
]
```

| Field | Description |
| --- | --- |
| `id` | **Required.** Must be unique among the steps. |
| `title` | Shown in the step bar and as the heading of the step text (`Step N` when empty). |
| `text` | Plain text shown in the description panel: line breaks are kept, `http(s)://` URLs become links, and nothing is read as HTML. |
| `nodes` | `id`s of the nodes of this step. |
| `edges` | `id`s of the edges of this step (an edge without an `id` is `e0`, `e1`, … by its place in `edges`). |

- **Fields**
  - The two end nodes of an edge in a step count as nodes of that step.
  - A step may leave out any of `title`, `text`, `nodes` and `edges`.
  - Give the edges that steps point at an explicit `id`: the automatic `e0`, `e1`, … follow the order of `edges` and point at another edge once edges are added or moved.
- **The step bar**
  - A diagram with steps shows a step bar under the layer bar: ◀, a slider, ▶, the position (`2 / 5`), the step's title, the highlight mode and **Text**.
  - Position 0 is the whole diagram (no step), and positions 1 to the number of steps are the steps.
  - `#step=N` in the URL uses the same numbers (see [Open a diagram from a URL](../README.md#open-a-diagram-from-a-url)).
  - ◀ ▶, the slider, and the `←` `→` keys (while the focus is not in a text field and no dialog is open) move between the steps.
  - Without `steps`, or with an empty list, there is no step bar and the editor works as before.
- **Highlighting**
  - **Cumulative** (the default): the nodes and edges of the current step get a yellow highlighter mark, those of the earlier steps keep their normal look, and everything else fades.
  - **Current only**: only the current step's nodes and edges stand out, and everything else fades, the earlier steps too.
  - A group with no highlighted node inside fades as well.
  - A step with neither nodes nor edges highlights nothing of its own: **Current only** then leaves the diagram as it is, and **Cumulative** shows the earlier steps (for an introduction or a summary in text only).
  - Faded nodes and edges can still be clicked, dragged and edited.
  - A selected node, and the edges connected to it, are not faded.
  - Moving to a step pans the canvas (without zooming) to bring the step's nodes into view.
  - The mode is remembered in this browser for each diagram, but the position is not: a diagram opens at the whole diagram, or at `#step=N`.
- **The step text**
  - The title and text of the current step open in the description panel right of the diagram.
  - The panel makes the canvas narrower, so a diagram that was all in view is fitted to the narrower canvas when the panel opens.
  - At widths of 760px or less, the step text opens below the diagram (over the side panel), so that the highlighted nodes stay in view.
  - Clicking a node with a description shows that description instead, and closing it brings the step text back.
  - Moving to another step closes a node description and shows the new step's text.
  - ✕ or **Text** closes the step text, and **Text** opens it again.
  - `Esc` does not close the step text (it still closes a node description first and then clears the selection).
- **Layers**
  - Layers decide what is shown, and steps only highlight and fade what the layers show.
  - A node or edge that the layer filter hides stays hidden, and one that it dims stays dimmed, also when it belongs to the current step.
  - When the layer filter dims or hides some of the current step's nodes and edges, the step text says how many.
- **Editing and exports**
  - There is no editor for steps: write them in the JSON.
  - Deleting a node or an edge takes it out of every step, and `Ctrl+Z` brings it back with the step references.
  - Export JSON and Load JSON keep `steps` (written after `edges`), and so do the edits saved in this browser.
  - Export Diff lists added, removed and changed steps (title, text, nodes, edges, order) without quoting the text.
  - Export Image draws the highlighting of the current step as shown on screen.
  - `scripts/export.sh` and `scripts/export.ps1` draw the whole diagram without step highlighting.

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
- `steps` is an array of objects with non-empty, unique `id`s, string `title` and `text`, and `nodes` / `edges` arrays that refer to existing node and edge `id`s
- `layerPos` is an object whose keys are defined layer `id`s, with numbers `x` / `y` on nodes, numbers `x` / `y` (and `w` / `h` greater than 0) on groups, and a `pts` array of `{ "x", "y" }` on edges
- Valid `layout` (`"lr"`, `"tb"`, `"tree"` or `"keep"`) and coordinates when `layout: "keep"`
- `roots` is an array of existing node `id`s, and `direction` is `"lr"` or `"tb"`
- Valid `frame` (`x`, `y`, `w > 0`, `h > 0`)

`editor` is not checked: any value, or none, reads the same (see [Editor](#editor-editor)).
