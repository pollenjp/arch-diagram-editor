# Diagram JSON Format

日本語版は [json-format.ja.md](json-format.ja.md) にあります。

Bilingual examples live in [`examples/`](../examples/) — each sample has an English `<id>.json` and a Japanese `<id>.ja.json` (24 files total):
- `ecommerce-layers.json` / `ecommerce-layers.ja.json` — 4-layer E-Commerce Platform (13 nodes, 4 groups, 21 edges)
- `webapp-layers.json` / `webapp-layers.ja.json` — 3-layer Web App
- `webapp.json` / `webapp.ja.json` — Basic Web App (`layout: "lr"`)
- `webapp-before.json` & `webapp-after.json` (and `.ja.json`) — Before/after pair with fixed coordinates (`layout: "keep"`)
- `webapp-steps.json` / `webapp-steps.ja.json` — One photo upload walked through in 6 steps (`steps`)
- `webapp-layer-pos.json` / `webapp-layer-pos.ja.json` — A diagram with positions of its own for when the layer "Async Jobs" (`jobs`) is shown alone (`layerPos`)
- `network-site.json` / `network-site.ja.json` — The network of a site laid out as a tree (`layout: "tree"`, `roots`), with VLANs as groups and the physical wiring and what a VPN reaches as layers
- `aws-iam.json` / `aws-iam.ja.json` — A fictional AWS account: account › region › VPC › availability zone › subnet as nested groups of kinds (`parent`, `groupKinds`), IAM trust, allow and deny as kinds of lines and layers, IAM policies as code descriptions, and the steps from AssumeRole to reading S3
- `gcp-vaultwarden.json` / `gcp-vaultwarden.ja.json` — A fictional self-hosted Vaultwarden architecture on Google Cloud in a compact 2D layout (`layout: "keep"`), with nested project / region / VPC boundaries, monthly cost badges, an HTML cost breakdown table, walkthrough steps, MIT fallback SVGs and `gcp/*` `iconKey` identifiers
- `matrix-gcp.json` / `matrix-gcp.ja.json` — A fictional self-hosted Matrix (Tuwunel) architecture on Google Cloud in a compact 2D layout, with OIDC login, mobile push notification paths, IAP SSH, monthly cost estimates, MIT fallback SVGs and `gcp/*` `iconKey` identifiers
- `k8s-platform.json` / `k8s-platform.ja.json` — A fictional Kubernetes application platform (`Cluster › Namespace / Control Plane`) in a compact 2D layout, with Ingress, API + HPA, async queue workers + CronJob, PostgreSQL StatefulSet + PVC, least-privilege RBAC, default-deny NetworkPolicy, YAML `code` descriptions, MIT fallback SVGs and `k8s/*` `iconKey` identifiers

The **Samples** dropdown of the editor lists them all: the page carries `webapp.json` and `webapp.ja.json` and reads the language-matched file of the others from GitHub when chosen (see the [README](../README.md#samples)).

```json
{
  "editor": {
    "name": "pJPD",
    "url": "https://github.com/pollenjp/pjpd",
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
| `id` | Recommended | Browser `localStorage` key suffix (`pjpd:<id>`; falls back to legacy `arch-diagram-editor:<id>` / `pjp-arch-editor:<id>` when reading). Falls back to `title`, then `default`. |
| `title` | Recommended | Displayed in page title, header, and Export Diff heading. |
| `source` | Optional | Provenance string or `{ "repo", "commit", "files", "note" }` shown in Export Diff. |
| `kinds` | Optional | Replaces the 8 built-in node kinds, each of which may carry an icon (see [Kinds](#kinds)). |
| `edgeKinds` | Optional | Kinds of edges, each with a color, a line, a width and the marks at both ends (see [Edge kinds](#edge-kinds-edgekinds)). |
| `layers` | Optional | Array of layer definitions `[{ "id", "label", "color"? }]` (see [Layers](#layers)). |
| `groupKinds` | Optional | Kinds of groups (boundaries such as an account, a region or a network), each with the color of its frame, a fill, a line and an icon (see [Group kinds](#group-kinds-groupkinds)). |
| `legend` | Optional | `true` or `false`: whether the legend (what the kinds of boxes and lines mean) shows on screen and in exported images. Without it, it shows when the diagram uses edge kinds or group kinds (see [Legend](#legend-legend)). |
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
| `name` | `"pJPD"` |
| `url` | `"https://github.com/pollenjp/pjpd"` (the repository of the editor) |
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
- **Nested groups**
  - A group with `parent` goes inside that group (see [Nested groups](#nested-groups)); the layouts above then lay out each group from the innermost out.
  - `"lr"`: inside a group, its inner groups go as columns from left to right (as high as the highest of them), and its own nodes in a column before them when an edge goes from them into the inner groups (where the flow comes in), else after them.
  - `"tb"`: the same from top to bottom: the inner groups as rows (as wide as the widest), its own nodes in a row above them or below them.
  - `"tree"`: inside a group, its own nodes and inner groups are the blocks of a small tree, each hanging from the block that holds the parent of its first node.
  - The groups and nodes of the diagram itself go as without nesting, and a diagram without `parent` lays out as before.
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
  - A group that sits inside another on screen stays inside it (the nesting on screen takes the place of `parent`).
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
| `parent` | Optional `id` of the group this group goes in, for the automatic layouts (see [Nested groups](#nested-groups)). |
| `kind` | Optional key of `groupKinds`: the look of the group's frame (see [Group kinds](#group-kinds-groupkinds)). |

### Nested groups

Groups can sit inside groups, as an AWS account holds a region, a region a VPC, and a VPC its availability zones and subnets.

- **In the JSON**
  - `parent` names the outer group; with `layout` `"lr"`, `"tb"` or `"tree"` the layout puts the group inside it (see [Layouts](#layouts)).
  - `parent` must name another group, and following it must not come back to the group.
  - Like a node's `group`, `parent` is read only for the layout: Export JSON writes the coordinates instead, and a diagram with `"layout": "keep"` nests by its coordinates.
- **What sits in what**
  - A group sits in another when its whole rect lies within the other's; its outer group is the smallest such group.
  - A node belongs to the smallest group its center lies in, as before.
- **In the editor**
  - Outer groups are drawn first, so that no group is drawn over the groups in it; a diagram without nesting draws its groups in the order of `groups`, as before.
  - Dragging a group by its header moves the groups inside it with it (and the nodes and bends inside, as before).
  - **G** with nodes selected makes the new group inside the innermost group that holds them all, around the selected nodes and around whole the groups in that one that hold a selected node; the groups around it grow when it does not fit in them with their margins (30px at the sides, 40px above, 25px below).
- **Export Diff**
  - In a diagram with nested groups, where a node sits is written as the path of its groups (`account › region › VPC`), an added group says where it sits, a group that moved into another group (or out) says so, and **Groups After Changes** lists each group indented under its outer group with the nodes right in it.
  - A diagram without nesting reads as before.
- **Per-layer positions**
  - `parent` lays out only the shared positions; what sits in what in a layer's positions (`layerPos`) goes by those positions, and the Layout buttons in a single-layer view keep the nesting that the view shows.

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
| `detailFormat` | How `detail` is shown: `"text"` (default), `"html"` or `"code"`. |
| `icon` | An icon drawn at the left of the box: SVG markup or a `data:image/…` URI (see [Icons and official icon packs](#icons-icon-iconkey)). Defaults to the icon of the node's kind. |
| `iconKey` | Optional vendor/pack lookup key `"<provider>/<name>"` (such as `"gcp/cloud-run"` or `"k8s/ing"`). Uses a locally loaded icon pack when matched, falling back to `icon` and the kind's icon (see [Icons and official icon packs](#icons-icon-iconkey)). |
| `badges` | Small colored tags along the bottom of the box: strings or `{ "text", "color" }` (see [Badges](#badges-badges)). |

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
  "detail": "POST /v1/posts",
  "pts": [{ "x": 360, "y": 140 }, { "x": 420, "y": 140 }]
}
```

- `from` / `to`: Must reference existing node `id`s.
- `id`: Defaults to `e<index>`. Used by Export Diff to match edges, and by `steps` to refer to them.
- `label`: Text drawn beside the line, at a place the editor and the image export pick clear of boxes, other labels and group titles (the place is not stored).
- `dashed`: Renders as a dashed line for indirect or optional flows.
- `kind`: Key in `edgeKinds`: the edge's color, line, width and end marks (see [Edge kinds](#edge-kinds-edgekinds)). Without it the edge is drawn as before.
- `detail` / `detailFormat`: A description, opened right of the diagram when the edge is clicked, as for nodes (see [Descriptions](#descriptions)).
- `pts`: Optional array of intermediate bend points `[{ "x", "y" }, ...]`.
- `layerPos`: Bend points for when a layer is shown alone, `{ "<layer id>": { "pts": [{ "x", "y" }, ...] } }` (`[]` for none; see [Per-layer positions](#per-layer-positions-layerpos)).

## Edge kinds (`edgeKinds`)

`edgeKinds` lets lines say what they are: allowed and denied access, a trust (AssumeRole), a policy attached, a two-way link. Each edge picks one with `kind`.

```json
"edgeKinds": {
  "allow": { "name": "Allow", "color": "#047857", "dark": "#34d399", "width": 2 },
  "deny": { "name": "Deny", "color": "#be123c", "dark": "#fb7185", "line": "dashed", "end": "cross" },
  "trust": { "name": "Trust (AssumeRole)", "color": "#7c3aed", "line": "dashed", "end": "open" },
  "attach": { "name": "Attached policy", "color": "#64748b", "line": "dotted", "end": "circle" },
  "peer": { "name": "Two-way", "start": "arrow", "end": "arrow" }
},
"edges": [
  { "id": "e-read", "from": "role", "to": "bucket", "kind": "allow", "label": "s3:GetObject" }
]
```

| Field | Description |
| --- | --- |
| `name` | Shown in the legend and the side panel (defaults to the key). |
| `color` | CSS color of the line and its marks (defaults to the color of plain lines). |
| `dark` | Color in the dark theme (defaults to `color`). Exported images always use `color`. |
| `line` | `"solid"` (default), `"dashed"` or `"dotted"`. |
| `width` | Line width from `0.5` to `6` (default `1.5`). |
| `start` | Mark at the node the edge comes from (default `"none"`). |
| `end` | Mark at the node the edge points to (default `"arrow"`). |

- **Marks**
  - `"arrow"`: a filled arrowhead.
  - `"open"`: an open arrowhead.
  - `"cross"`: a cross (✕), for something denied or blocked.
  - `"circle"`: a dot.
  - `"diamond"`: a filled diamond.
  - `"bar"`: a bar across the line.
  - `"none"`: no mark.
- **No built-in kinds**
  - A diagram without `edgeKinds` has no edge kinds, and an edge without `kind` is drawn as before (`dashed` still works).
  - An edge whose `kind` is not in `edgeKinds` fails validation.
- **How an edge of a kind is drawn**
  - Its color is the kind's, ahead of the color of its layer.
  - A selected edge, an edge of a selected node and a status mark (`"new"`, `"change"`, `"remove"`) still take their own colors, and keep the kind's marks.
  - `"dashed": true` on the edge draws it dashed whatever the kind's `line`.
  - A dotted line is drawn as round dots at least 2px wide, so that they still read.
  - The marks are as long as eight times the width, from 12px up to 18px (the longest arrowhead that auto-routing leaves room for).
- **Auto-route**
  - A line with a `start` mark keeps a straight run out of the node it comes from, as at its arrowhead end, so that the mark does not sit on a bend.
  - Edge labels keep clear of that mark too.
  - Lines of kinds without a `start` mark route as before.
- **Editing and exports**
  - Select an edge to choose its kind in the side panel among the diagram's `edgeKinds` (**(none)** takes it away); the kinds themselves are written in the JSON.
  - Export JSON writes `edgeKinds` as read and `kind` on the edges; Export Image draws the kinds; Export Diff lists added kinds and kind changes.

## Group kinds (`groupKinds`)

`groupKinds` gives groups the look of the boundaries they stand for, so that an account, a region, a network, a zone and a subnet read apart at a glance. There are no built-in kinds: a group without one is drawn as before.

```json
{
  "groupKinds": {
    "account": { "name": "AWS account", "color": "#be185d", "line": "solid", "icon": "<svg viewBox='0 0 16 16'>…</svg>" },
    "vpc": { "name": "VPC", "color": "#7c3aed", "dark": "#a78bfa", "fill": "#faf5ff", "fillDark": "#1f1633", "line": "solid" },
    "subnet": { "name": "Subnet", "color": "#15803d", "fill": "#f0fdf4", "line": "dotted" }
  },
  "groups": [
    { "id": "acct", "label": "example-prod (111122223333)", "kind": "account" },
    { "id": "vpc", "label": "example-vpc", "kind": "vpc", "parent": "acct" },
    { "id": "pub", "label": "public-a", "kind": "subnet", "parent": "vpc" }
  ]
}
```

| Field | Description |
| --- | --- |
| `name` | The name in the legend and the side panel (default: the key). |
| `color` | The color of the frame, the header and the title. |
| `dark` | `color` for the dark theme (default: `color`). |
| `fill` | The fill inside the frame (default: the fill of a group). |
| `fillDark` | `fill` for the dark theme (default: the dark theme's fill of a group, so that a light `fill` does not glare). |
| `line` | `"solid"`, `"dashed"` (default, as a group without a kind) or `"dotted"`. |
| `icon` | An icon at the top left, left of the title: SVG markup or a `data:image/…` URI, drawn only as an image, as the icons of nodes (see [Icons and official icon packs](#icons-icon-iconkey)). |
| `iconKey` | Optional vendor/pack lookup key `"<provider>/<name>"` (such as `"gcp/vpc"` or `"k8s/ns"`), resolved against a locally loaded icon pack with fallback to `icon` (see [Icons and official icon packs](#icons-icon-iconkey)). |

- **In the editor**
  - The side panel of a group picks its kind (or none).
  - A selected group keeps the accent color on its frame.
  - The legend lists the group kinds that the view draws.
- **Layouts and labels**
  - A kind with an icon widens the room that the layouts leave for the group's title, and edge labels keep clear of the icon as of the title.

## Descriptions

A node or an edge can carry a longer description in `detail`, as plain text (default), as HTML or as code:

```json
"nodes": [
  { "id": "api", "label": "api", "kind": "service",
    "detail": "Owns /v1/*.\nRunbook: https://example.com/runbooks/api" },
  { "id": "db", "label": "database", "kind": "db", "detailFormat": "html",
    "detail": "<h3>Tables</h3><ul><li><code>orders</code></li><li><code>users</code></li></ul>" },
  { "id": "role", "label": "app-role", "kind": "service", "detailFormat": "code",
    "detail": "{\"Version\": \"2012-10-17\", \"Statement\": [{\"Effect\": \"Allow\", \"Action\": \"s3:GetObject\", \"Resource\": \"*\"}]}" }
],
"edges": [
  { "from": "api", "to": "db", "label": "SQL", "detail": "Read-only replica for reports." }
]
```

- **Opening and closing**
  - Nodes with a description show 📄 in their top-left corner, and edges with one show 📄 after their label.
  - Clicking such a node (without dragging it) opens its description in a panel right of the diagram.
  - Clicking such an edge (its line or its label) opens its description the same way.
  - ✕, `Esc`, a click on empty canvas, or selecting anything else closes the panel.
  - While the focus is inside an HTML description, `Esc` goes to the frame, so click outside it or use ✕.
  - At widths of 760px or less, the panel covers the diagram instead of taking a column.
  - The side panel edits the description of the selected node or edge (format and text), and **Show description** opens it.
- **`"text"`**
  - The text is shown as it is: line breaks and spaces are kept, and nothing in it is read as HTML.
  - `http://` and `https://` URLs become links that open in a new tab without a referrer.
- **`"code"`**
  - The text is shown in monospace, as text (nothing in it is read as HTML).
  - A text that reads as JSON is shown indented by 2 spaces, with its keys, strings, numbers and `true` / `false` / `null` in colors of their own.
  - The values `"Allow"` and `"Deny"` of an `"Effect"` key (statements of an IAM policy) take the colors of allowing and denying.
  - Any other text (YAML, a shell command, JSON with comments) is shown as it is.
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
  - Any change to the text (even one character), switching the format or deleting the node or edge makes the permission go away, and Undo does not bring it back.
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
  - Export JSON and Load JSON keep `detail` and `detailFormat` of nodes and edges (the default `"text"` is left out).
  - Export Image (SVG / PNG) leaves descriptions and the 📄 marks out.
  - Export Diff names added, removed and changed descriptions (and format changes) without quoting them.

## Badges (`badges`)

`badges` puts small colored tags on a box, for what is worth seeing at a glance: encrypted, public, MFA.

```json
"nodes": [
  { "id": "bucket", "label": "bucket", "kind": "db",
    "badges": ["SSE-KMS", { "text": "Public", "color": "#dc2626" }, { "text": "Versioned", "color": "#fde68a" }] }
]
```

- **Values**
  - Each badge is a string, or `{ "text", "color" }` with a CSS color (default `#475569`).
  - A badge without text fails validation.
- **Drawing**
  - Badges go along the bottom inside the box, in the order written, centered (right of the layer dots).
  - Badges that do not fit in one row go on in a row above, and the text of the box moves up above them.
  - The text of a badge is white or dark, whichever contrasts more with its color.
- **Editing and exports**
  - The side panel edits a node's badges as one line separated by commas; a badge that the node had keeps its color, and a new one gets the default color.
  - Export JSON, Export Image and Export Diff keep, draw and list them.

## Icons and official icon packs (`icon`, `iconKey`)

`icon` draws a small picture at the left of a box (or at the top left of a group frame on `groupKinds`). Give one to a kind in `kinds` (every node of that kind shows it), to a `groupKinds` entry, or directly to a node (which wins over its kind's). In addition, `nodes[]`, `kinds` and `groupKinds` can carry an optional `iconKey` that swaps in an icon from an official vendor pack loaded locally in the viewer's browser.

```json
"kinds": {
  "store": { "name": "Storage", "color": "#fbf3dc", "iconKey": "gcp/cloud-storage",
    "icon": "<svg viewBox=\"0 0 16 16\"><rect x=\"2\" y=\"3\" width=\"12\" height=\"10\" rx=\"2\" fill=\"#ca8a04\"/></svg>" }
},
"nodes": [
  { "id": "api", "label": "Cloud Run", "kind": "service", "iconKey": "gcp/cloud-run",
    "icon": "<svg viewBox=\"0 0 16 16\"><polygon points=\"3,2.5 13.5,8 3,13.5 5.5,8\" fill=\"#2563eb\"/></svg>" },
  { "id": "role", "label": "app-role", "kind": "service", "icon": "data:image/png;base64,iVBORw0KGgo…" }
]
```

- **`icon` values**
  - SVG markup that starts with `<svg` (after an optional XML declaration and comments) and ends with `</svg>`.
  - Or a `data:` URI of an image: `data:image/svg+xml`, `png`, `jpeg`, `gif` or `webp`.
  - Anything else fails validation, a URL of another site or a relative path too: the editor never loads an icon from anywhere over the network.
- **`iconKey` values and fallback order**
  - Non-empty string of the form `"<provider>/<name>"` (`^[a-z0-9][a-z0-9_-]{0,31}/[a-z0-9][a-z0-9._-]{0,95}$`), such as `"gcp/cloud-run"`, `"gcp/vpc"`, `"aws/ec2"`, `"azure/aks"`, `"k8s/ing"` or `"k8s/deploy"`.
  - On a node, resolution checks: (1) loaded pack match for `node.iconKey`, (2) `node.icon` when `node.iconKey` is unset, (3) loaded pack match for `kind.iconKey`, (4) `node.icon` fallback when `node.iconKey` had no pack match, (5) `kind.icon`. On a group kind, it checks the loaded pack match for `groupKind.iconKey`, then `groupKind.icon`.
  - When no icon pack is loaded (or a key is not in the loaded pack), the diagram renders identically to before — preserving existing fingerprints, saved edits and exported bytes/pixels.
- **Loading official icon packs locally (`.zip` / `.svg`)**
  - Use **Icon Pack** in the toolbar (or drag and drop `.zip` / `.svg` files onto the page) to load vendor icon packs you downloaded locally; multiple archives merge incrementally and **Clear** unloads them.
  - Extraction runs 100% in the browser using a built-in Stored/Deflate ZIP reader (`DecompressionStream('deflate-raw')` with entry and total uncompressed byte caps against ZIP bombs; `__MACOSX/`, `._*` and non-`.svg` files are ignored, and DOCTYPE/ENTITY declarations with internal subsets are rejected).
  - Normalized filename matching supports:
    - **Google Cloud (`gcp/*`)**: Core (`Unique Icons/<Service>/SVG/*-color-rgb.svg`), Category (`Category Icons/<Category>/SVG/*`) and Legacy (`<service>/<service>.svg`) archives, merged with **Core > Category > Legacy** priority regardless of load order (with common aliases such as `gcp/vpc`, `gcp/iam`, `gcp/iap`, `gcp/cloud-kms`, `gcp/gcs`, `gcp/gce`, `gcp/gke`).
    - **AWS (`aws/*`)**: `Arch_<Service>_64|48|32|16.svg`, `Res_…` and `Arch-Group-Icons/*` (preferring larger light-palette variants, with aliases such as `aws/ec2`, `aws/s3`, `aws/rds`, `aws/vpc`, `aws/alb`, `aws/iam`, `aws/kms`).
    - **Azure (`azure/*`)**: `<number>-icon-service-<Name>.svg` and `icon-service-<Name>.svg` (with aliases such as `azure/aks`, `azure/vm`, `azure/vnet`, `azure/key-vault`, `azure/entra-id`).
    - **Kubernetes (`k8s/*`)**: `kubernetes/community` archives (`icons/svg/(resources|control_plane_components|infrastructure_components)/(unlabeled|labeled)/<name>.svg`, preferring `unlabeled`) and standalone resource SVGs (`ing`, `svc`, `deploy`, `pod`, `sts`, `ds`, `cm`, `secret`, `pvc`, `hpa`, `sa`, `rb`, `netpol`, `ns`, `node`, `api`, `etcd`, `sched`, `c-m`, `k-proxy`, `cronjob`, …).
    - **Custom folders**: `<provider>/<name>.svg` inside any `.zip`.
- **Drawing**
  - Every icon — built-in `icon` and extracted pack SVG alike — is validated by `okIcon()` and drawn only as an image (`<image href="data:…">`): its markup never becomes part of the editor page.
  - As an image it runs no scripts and loads nothing from the network: what an SVG icon points at (other images, fonts, style sheets) is not fetched.
  - It sits at the left of the box, vertically centered, up to 28px (less in a low box), and the text, the badges and the 📄 💬 marks move right of it.
  - An SVG without `xmlns` gets it, so that it draws as an image.
- **Editing and exports (redistribution safety)**
  - **Export Image (SVG / PNG)** draws whichever icons are currently active on screen (including loaded pack icons).
  - **Export JSON** writes `iconKey` and the diagram's original `icon` **by default**, without embedding loaded vendor pack SVGs, so sharing or committing exported JSON never redistributes third-party vendor icons unintentionally. Checking **Embed active pack icons in JSON** in the Export JSON modal embeds matched pack icons into `icon` as `data:image/svg+xml;base64,…` for private or offline copies.
  - **Export Diff** names added, removed and changed `icon` and `iconKey` values on nodes.
  - Neither the editor nor its samples carry third-party vendor icons: the samples pair self-drawn MIT SVGs in `icon` with `iconKey` identifiers.

## Legend (`legend`)

The legend tells what the kinds of boxes and lines of a diagram mean.

- **What it lists**
  - The group kinds, the node kinds, the edge kinds, the layers with a color and the status marks (new, change, remove) of what the view draws, in that order.
  - Kinds nobody uses and items the layer filter hides are left out.
- **When it shows**
  - `"legend": true` shows it and `"legend": false` hides it by default.
  - Without `legend`, it shows when the diagram uses edge kinds or group kinds (their colors and marks need a key), so every diagram without them looks and exports as before.
- **On screen**
  - The legend floats over the bottom-right corner of the canvas.
  - **Legend** in the toolbar (and ✕ on the legend) shows and hides it, and this browser remembers the choice for the diagram.
- **In images**
  - The legend goes below the drawing, at its right, and the image grows by it; `frame` stays the frame of the drawing.
  - Export Image has **Include the legend**, which starts as the legend on screen.
  - `scripts/export.sh --legend` and `--no-legend` (`export.ps1 -Legend` and `-NoLegend`) draw it or leave it out; without either, as the diagram says.
  - Images to compare (`--align`, `--compare`, `--gif`; `-Align`, `-Compare`) leave it out unless `--legend` asks for it, so that they keep the size of their frame (`--align` measures the drawing alone).
- **Export JSON**
  - Writes `legend` when the JSON has it.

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
  "store": { "name": "Storage", "color": "#fbf3dc", "dark": "#3f3418", "round": true, "iconKey": "gcp/cloud-storage", "icon": "<svg viewBox=\"0 0 16 16\">…</svg>" }
}
```

Built-in kinds when `kinds` is omitted: `actor`, `entry`, `service`, `job`, `db` (`round: true`), `ai`, `unused`, `ext`. A kind's `icon` / `iconKey` applies to every node of that kind unless overridden on the node (see [Icons and official icon packs](#icons-icon-iconkey)).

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
- Node and edge `detail` is a string and `detailFormat` is `"text"`, `"html"` or `"code"`
- `edgeKinds` is an object of objects with valid colors, `line` `"solid"`, `"dashed"` or `"dotted"`, `width` from 0.5 to 6 and `start` / `end` marks, and edge `kind`s are keys of it
- Node `badges` is an array of non-empty strings or `{ "text", "color" }` with a valid color
- Node and kind `icon` is SVG markup or a `data:image/…` URI, and `iconKey` (on `nodes`, `kinds` and `groupKinds`) matches `"<provider>/<name>"` (`^[a-z0-9][a-z0-9_-]{0,31}/[a-z0-9][a-z0-9._-]{0,95}$`)
- `legend` is `true` or `false`
- `groupKinds` is an object of objects with valid colors, `line` `"solid"`, `"dashed"` or `"dotted"` and an `icon` as above, and group `kind`s are keys of it
- Group `parent` names another existing group, and following `parent` never comes back to the group
- `steps` is an array of objects with non-empty, unique `id`s, string `title` and `text`, and `nodes` / `edges` arrays that refer to existing node and edge `id`s
- `layerPos` is an object whose keys are defined layer `id`s, with numbers `x` / `y` on nodes, numbers `x` / `y` (and `w` / `h` greater than 0) on groups, and a `pts` array of `{ "x", "y" }` on edges
- Valid `layout` (`"lr"`, `"tb"`, `"tree"` or `"keep"`) and coordinates when `layout: "keep"`
- `roots` is an array of existing node `id`s, and `direction` is `"lr"` or `"tb"`
- Valid `frame` (`x`, `y`, `w > 0`, `h > 0`)

`editor` is not checked: any value, or none, reads the same (see [Editor](#editor-editor)).
