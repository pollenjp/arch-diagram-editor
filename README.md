# pJPD (pollenJP Diagram)

日本語版は [README.ja.md](README.ja.md) にあります。

**Live Demo:** **[https://pollenjp.github.io/pjpd/](https://pollenjp.github.io/pjpd/)**

**pJPD** (*pollenJP Diagram*) is a single-file, zero-dependency interactive architecture diagram editor with PCB-style orthogonal auto-routing and multi-layer view management. Open the web app, load your local `.json` diagram (via file picker, drag-and-drop, or paste), rearrange boxes and layers interactively, and export Markdown diffs, JSON, SVG, or PNG — all directly in your browser.

> **100% Client-Side & Private.** Everything runs locally in your browser. Your diagram JSON is never uploaded to any server. The page goes out to the network only when you open a diagram from a public GitHub repository or choose a sample that the page does not carry, and then it only downloads that file. The green **🔒 LOCAL ONLY** badge in the editor's top-right corner says the same — hover over, focus, or tap it for details.

![Animated preview of pJPD (pollenJP Diagram) running locally in a browser: a 4-layer E-Commerce architecture diagram is loaded from local JSON with PCB-style orthogonal auto-routing, then filtered to the Order Flow layer so inactive nodes dim and connected base nodes highlight with END endpoint tags, before returning to the full view.](docs/images/readme-hero.en.svg)

## Key Features

- **Single-file, zero runtime dependencies** — The entire editor lives in [`index.html`](index.html) (Vanilla HTML/CSS/JS). Works on GitHub Pages, locally via `file://`, or as a self-contained embedded HTML file.
- **Load & Save local JSON** — Open `.json` files via **Load JSON** (file picker, paste, or the URL of a file in a public GitHub repository) or by **dragging and dropping** a `.json` file anywhere onto the canvas. Switch between *Open as new diagram* (updates metadata, custom `kinds`, and diff baseline) and *Replace current state* (keeps diff baseline, undoable). Export via **Copy** or **Download `.json`**; the JSON starts with [`editor`](docs/json-format.md#editor-editor), the name, repository and license of this editor.
- **Automatic layouts** — A diagram can leave out every coordinate and pick how it is laid out: groups as columns from left to right (`"lr"`), groups as rows from top to bottom (`"tb"`), or a tree that follows the edges from the roots downward (`"tree"`, for networks, org charts and call trees, with each group kept as one block). **Layout L→R**, **Layout T→B** and **Layout Tree** do the same in the editor, and with `"tb"` and `"tree"` auto-routing lets edges leave and enter boxes by their bottoms and tops. See [Layouts](docs/json-format.md#layouts).
- **PCB-style orthogonal auto-routing** — Click **Auto-route** (or toggle **Auto**) to distribute pins across node edges, route around obstacles on a non-uniform orthogonal grid with A*, and separate parallel buses cleanly without crossing through boxes. Each line ends in a straight run longer than its arrowhead (26px; at least 20px, or the room a box in front leaves), so the end reads as an arrow.
- **Edge labels that keep off the boxes** — Each label is measured in the font it is drawn with and placed beside its line: above or below a horizontal run, to the right or left of a vertical one (so it hides neither the line nor its arrowhead), clear of boxes, other labels and group titles. When auto-routing still leaves a label on a box, that line is routed again over, under or around its boxes so that the label gets a straight run of its own.
- **Multi-layer view management** — Organize nodes and edges into named, color-coded layers (e.g., Auth, Data Flow, API Calls, Observability). Solo or combine layers, toggle Base elements, and switch between **Dim** and **Hide** modes. Connected endpoints outside the active layer are automatically highlighted with `END` tags.
- **Per-layer positions** — Layers with different viewpoints can share one diagram: with only one layer selected, the diagram is drawn with that layer's own positions (`layerPos`). Nodes, groups and bends moved there change only in that layer, and every other view keeps the shared positions. Nodes hidden with **Hide** no longer widen the image, and with only one layer selected group frames shrink to the nodes they show. See [Per-layer positions](docs/json-format.md#per-layer-positions-layerpos).
- **Step-by-step walkthroughs** — Give a diagram `steps` (each with a title, a text, and the nodes and edges it is about) to walk readers through it in order. A step bar (◀ ▶, a slider, or the `←` `→` keys) moves between the steps: the current step's nodes and edges get a highlighter mark and the rest fades, either cumulatively (earlier steps stay visible) or for the current step only, and the step's text opens next to the diagram. Steps work on top of layers, and `#step=N` in the URL opens a diagram at step N. See [Steps](docs/json-format.md#steps).
- **Node and edge descriptions (text, HTML or code)** — Give a node or an edge a longer description in `detail`; those that have one show 📄, and clicking such a node or edge opens the description in a panel right of the diagram (✕, `Esc` or a click on empty canvas closes it). Text stays plain text (URLs become links that open in a new tab). Code (`"detailFormat": "code"`) is shown in monospace, and JSON such as an IAM policy is indented and colored, with `Allow` and `Deny` standing out. HTML is shown only inside a sandboxed frame without network access: its links open in a new tab, and its scripts run only after the viewer presses **Run scripts** above it (remembered in this browser for that diagram and that exact text). See [Descriptions](docs/json-format.md#descriptions).
- **Foldable side panels** — The description panel and the edit panel each have a half-round grip with a triangle on their left edge: ▶ folds the panel and gives its room to the diagram, ◀ brings it back. A folded panel comes back by itself when you click a node or an edge with a description (description panel) or select something (edit panel), unless you lock it with the lock under its grip (the description panel also has one in its header): then it stays folded, its grip shows a dot while a description or a selection waits in it, and the grip opens it. The step text folds with the description panel. Each panel's fold and lock are remembered in this browser, never in the diagram JSON. On narrow screens the grips sit side by side above the edit panel and point down and up.
- **Kinds of lines, badges and icons** — `edgeKinds` gives lines a color, a line style, a width and marks at their ends (✕, open arrowheads, dots, arrows at both ends), so that one diagram can tell allowed from denied access, a trust (AssumeRole) and an attached policy; pick an edge's kind in the side panel. `badges` puts small colored tags on a box (encrypted, public, MFA), and `icon` draws a picture at its left from SVG markup or a `data:` URI, only ever as an image (nothing is fetched). See [Edge kinds](docs/json-format.md#edge-kinds-edgekinds), [Badges](docs/json-format.md#badges-badges) and [Icons](docs/json-format.md#icons-icon-iconkey).
- **Local official icon packs (`iconKey`, `.zip` / `.svg`)** — Nodes, `kinds` and `groupKinds` can carry an optional `iconKey` (such as `"gcp/cloud-run"`, `"aws/ec2"`, `"azure/aks"` or `"k8s/ing"`). Load official vendor icon archives (`.zip` or `.svg`, multiple files and drag-and-drop supported) via **Icon Pack** in the toolbar: they are extracted 100% locally inside your browser (zero network uploads, remembered via IndexedDB when available) and matched automatically — including Google Cloud Core / Category / Legacy packs (with Core > Category > Legacy priority), AWS, Azure and Kubernetes Community icons (unlabeled preferred). Without a pack loaded, the diagram falls back cleanly to its built-in MIT `icon` SVGs. **Export Image** renders active pack icons, while **Export JSON** outputs only `iconKey` and the original built-in `icon` by default so third-party vendor icons are never redistributed unintentionally (an optional checkbox embeds active pack icons as `data:image/svg+xml;base64,…` for private offline copies). See [Icons and official icon packs](docs/json-format.md#icons-icon-iconkey).
- **Nested groups and kinds of boundaries** — A group can sit inside another (`parent` tells the automatic layouts where it goes; on screen, a group inside another's rect is in it), so that an account holds a region, a region a VPC and a VPC its zones and subnets. Dragging a group moves the groups inside it, **G** wraps inside the innermost group, and Export Diff writes where things sit as `account › region › VPC`. `groupKinds` gives a group's frame a color, a fill, a line and an icon at its top left. See [Nested groups](docs/json-format.md#nested-groups) and [Group kinds](docs/json-format.md#group-kinds-groupkinds).
- **Legend** — A legend of the kinds of boundaries, boxes and lines, colored layers and status marks that the diagram shows sits in the bottom-right corner (**Legend** in the toolbar shows and hides it) and goes below exported images (`--legend`). It shows by default for diagrams that use edge kinds or group kinds, or as `"legend"` says; other diagrams look and export as before. See [Legend](docs/json-format.md#legend-legend).
- **Interactive editing** — Drag nodes (5px snap) and groups (header moves contained nodes), marquee or Shift+click multi-select, connect edges (`E`), wrap groups (`G`), reconnect edge endpoints, add/remove bend points by double-clicking, duplicate (`Ctrl+D`), and undo (`Ctrl+Z`).
- **Markdown Diff & clean SVG/PNG export** — Generate a structured Markdown summary of all changes against the initial diagram (**Export Diff**), or export crisp white-background SVG/PNG images (**Export Image**) with aligned coordinate frames for before/after comparisons.
- **Bilingual UI & samples (English / Japanese)** — Automatically detects `?lang=en|ja`, saved preference, or browser language; switch anytime from the **LANG** menu (`LANG: EN ▾`) in the top-right corner. While viewing an unedited sample, switching `EN ⇄ JA` automatically switches the diagram to the matching language version (once you edit the diagram or open your own JSON, your diagram and edits are preserved untouched). The before/after viewer (`compare.html`) written by `go tool export --compare` has the same menu.
- **Light / Dark theme** — Follows your OS color scheme by default (**System**), or switch anytime to **Light** or **Dark** from the theme menu next to **LANG** (or via `?theme=system|light|dark`). The choice is shared with `compare.html` via `localStorage`; exported SVG/PNG images always keep a clean white-background light palette.
- **Compact one-line toolbar** — The toolbar never wraps. Buttons that do not fit wait behind the **▾** button at its right end; click it to show them all in extra rows below (the choice is remembered in this browser).
- **Open from a URL** — Scripts and tools (such as a coding agent that wrote a diagram JSON) can open the editor with a diagram already loaded by putting it in the URL fragment (`#load=…`), or point at a local file (`#file=…`) or at a file in a public GitHub repository (`#gh=…`). The fragment never leaves your browser. See [Open a diagram from a URL](#open-a-diagram-from-a-url) and [Open a diagram from a public GitHub repository](#open-a-diagram-from-a-public-github-repository).
- **Sample gallery** — Explore the 12 bilingual examples of [`examples/`](examples/) (`examples/<id>.json` in English and `examples/<id>.ja.json` in Japanese) from the **Samples** dropdown, starting with a basic Web App (9 nodes, 3 groups, 11 edges); **Web App (With Steps)** walks through one photo upload in 6 steps, **Web App (Per-Layer Positions)** rearranges itself when only its layer for background jobs is selected, **Site Network (Tree Layout)** is a network laid out as a tree, and the compact 2D cloud & container samples (**Vaultwarden on Google Cloud**, **Matrix on Google Cloud** and **Kubernetes App Platform**) demonstrate `iconKey` swap support alongside nested boundaries, cost breakdowns and manifests. The page carries the first one in both English and Japanese and reads the others from GitHub in the active language when chosen (see [Samples](#samples)).
- **Optional native desktop app (Windows / Tauri v2)** — Build [`app/`](app/) to open `.pjpdjson` (and pJPD `.json`) files directly from Windows File Explorer, edit and save in place (`Ctrl+S` / `Ctrl+Shift+S`, one file per window), and browse installed bilingual `examples/*.pjpdjson` offline as read-only samples. See [Desktop App (Windows / Tauri v2)](#desktop-app-windows--tauri-v2).

## Quick Start

### Use in your browser (recommended)

1. Open **[https://pollenjp.github.io/pjpd/](https://pollenjp.github.io/pjpd/)** (or open `index.html` directly from a local clone).
2. Click **Load JSON** — or drag and drop any `.json` diagram file onto the page. (If a button is not visible, click **▾** at the right end of the toolbar to show them all.)
3. Edit interactively:
   - Drag nodes or group headers; double-click empty space to add a node.
   - Click **Auto-route** to neatly route edges orthogonally.
   - Click layer chips in the layer bar to focus on one aspect (double-click or `Alt`+click to solo).
   - Click a node marked 📄 to read its description; write descriptions in the side panel while a node is selected.
   - Fold the description panel or the side panel with the half-round grip on its edge (▶ / ◀); lock it to keep it folded while you click around.
   - In a diagram with steps, press `→` (or use the step bar) to go through it one step at a time.
4. Export your result via **Export JSON** (copy or download `.json`), **Export Diff** (Markdown), or **Export Image** (SVG / PNG).

### Query parameters

- `?lang=en` / `?lang=ja` — Force initial UI language.
- `?theme=system` / `?theme=light` / `?theme=dark` — Force initial color theme (default: `system`).

### Open a diagram from a URL

A script or tool that has a diagram JSON (for example, a coding agent that just wrote one) can open the editor with that diagram already loaded. The diagram goes in the URL fragment (the part after `#`). Browsers never send the fragment to the server, so the diagram still stays on your machine.

| Fragment | What it does |
| --- | --- |
| `#load=<payload>` | Opens the diagram in `<payload>`: the UTF-8 JSON, gzip-compressed, then encoded as base64url (RFC 4648 §5: `-` and `_` instead of `+` and `/`, no `=` padding). Base64url of the plain JSON (no gzip) also works, which is handy for quick manual tests. |
| `#file=<path>` | Fallback for diagrams too large for a URL. `<path>` is the absolute path of a local `.json` file, encoded with `encodeURIComponent`. A web page cannot read a local file by its path, so the editor shows a bar **Load this file: `<path>`**. Click **Copy path & choose file**: the path is copied to the clipboard and the file picker opens. Paste the path into the picker and press `Enter`; the bar shows the keys for your OS. On Windows, press `Alt+N` to move to the **File name** box, then `Ctrl+V` and `Enter` (the picker may open with the focus on the folder list, where `Ctrl+V` does nothing). On macOS, press `⌘⇧G` to open the location box, then `⌘V` and `Return`. On Linux (GTK picker), press `Ctrl+L` to open the location box, then `Ctrl+V` and `Enter`. The Windows keys were tested in Edge; the macOS and Linux keys are the usual ones for those pickers and have not been tested yet, so the bar also says to browse to the folder if they do not work. If the chosen file has a different name than the one in the URL, the bar says so, but the file is loaded anyway. |
| `#gh=<owner>/<repo>/<ref>/<path>` | Opens a `.json` file of a **public** GitHub repository (a github.com or raw.githubusercontent.com URL also works). Unlike the others, this makes the page download that file from GitHub. See [Open a diagram from a public GitHub repository](#open-a-diagram-from-a-public-github-repository). |
| `#step=<N>` | Opens step `N` of a diagram with [steps](docs/json-format.md#steps): `1` is the first step and `0` the whole diagram, the same numbers as the step bar. Alone it applies to the diagram already open; after `#load=`, `#file=` or `#gh=`, joined with `&`, it applies to the diagram passed there (for `#file=`, once the file is chosen). A number that is not a step of the diagram leaves the position as it is and shows an error. |

```text
https://pollenjp.github.io/pjpd/?lang=en#load=<payload>
https://pollenjp.github.io/pjpd/?lang=en#file=<encoded absolute path>
https://pollenjp.github.io/pjpd/?lang=en#gh=<owner>/<repo>/<ref>/<path>
https://pollenjp.github.io/pjpd/?lang=en#load=<payload>&step=2
```

How it behaves:

- The diagram opens like **Load JSON** → *Open as new diagram* (new metadata, custom `kinds` and diff baseline).
- Once read, the fragment (`#step=` too) is removed from the address bar with `history.replaceState` — also when loading fails — so reloading the page does not load the diagram again. `?lang=` stays.
- If this browser has saved edits for a diagram with the same `id` that differ from the received one, they are not thrown away: the edits stay on screen and a bar asks you to **Open diagram from URL** (undo with `Ctrl+Z`) or **Keep previous edits**. **Export Diff** compares against the received diagram either way.
- With `&step=N`, the step waits for that choice: **Open diagram from URL** opens the received diagram at step N, and **Keep previous edits** goes to step N only if your edits have that step. The same goes for `#step=N` on a built HTML file whose embedded diagram changed under saved edits (**Restart from new diagram**).
- A broken payload or invalid JSON shows the same error list as **Load JSON**, and the current diagram stays.
- Errors appear in a dialog on the page: the text can be selected, **Copy** puts the whole message on the clipboard (if the browser refuses, the text is selected for `Ctrl+C`), and **Close** or `Esc` closes it.
- Without `?lang=`, the language is detected as usual (saved preference, then browser language). Changing only the fragment of an open tab loads the new diagram too.
- Local copies work the same way: `index.html` opened via `file://`, and HTML files built with `go tool build` (the received diagram replaces the embedded one in that tab; reload without the fragment to see the embedded one again).

Make a `#load=` URL:

```sh
# Linux (GNU coreutils)
payload=$(gzip -c diagram.json | basenc --base64url -w0 | tr -d =)
xdg-open "https://pollenjp.github.io/pjpd/?lang=en#load=${payload}"

# macOS (no basenc)
payload=$(gzip -c diagram.json | base64 | tr '+/' '-_' | tr -d '=\n')
open "https://pollenjp.github.io/pjpd/?lang=en#load=${payload}"
```

```powershell
# Windows (PowerShell 5.1 / 7)
$bytes = [IO.File]::ReadAllBytes((Resolve-Path 'diagram.json'))
$ms = [IO.MemoryStream]::new()
$gz = [IO.Compression.GZipStream]::new($ms, [IO.Compression.CompressionMode]::Compress)
$gz.Write($bytes, 0, $bytes.Length); $gz.Dispose()
$payload = [Convert]::ToBase64String($ms.ToArray()).TrimEnd('=').Replace('+', '-').Replace('/', '_')
Start-Process "https://pollenjp.github.io/pjpd/?lang=en#load=$payload"
```

Make a `#file=` URL:

```sh
path=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PWD/diagram.json")
xdg-open "https://pollenjp.github.io/pjpd/?lang=en#file=${path}"
```

```powershell
$path = [Uri]::EscapeDataString((Resolve-Path 'diagram.json').Path)
Start-Process "https://pollenjp.github.io/pjpd/?lang=en#file=$path"
```

Browsers accept long URLs (Chrome and Edge up to 2 MB), but the command or OS API that hands the URL to the browser may cut it much shorter. If a `#load=` URL does not open the diagram, use `#file=`.

> **A `#load=` URL *is* the diagram.** Anyone you send it to gets the whole diagram, and it can stay in places that recorded the URL (browser history, shell history, chat logs). A `#file=` URL carries only the path, which may still reveal user or folder names.

### Open a diagram from a public GitHub repository

A diagram JSON kept in a **public** GitHub repository can be opened by its URL, without downloading it first:

- In the editor: **Load JSON** → paste the URL into **GitHub URL** → **Open from GitHub** (or `Enter`).
- From a link: `#gh=<owner>/<repo>/<ref>/<path>` (see the table above), for example in a README of the repository that keeps the diagram.

Accepted URLs:

| Form | Example |
| --- | --- |
| `https://github.com/<owner>/<repo>/blob/<ref>/<path>` (the page of the file on GitHub; `/raw/` also works) | `https://github.com/example/diagrams/blob/main/docs/system.json` |
| `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>` | `https://raw.githubusercontent.com/example/diagrams/main/docs/system.json` |
| `<owner>/<repo>/<ref>/<path>` (only in `#gh=`) | `example/diagrams/main/docs/system.json` |

```text
https://pollenjp.github.io/pjpd/?lang=en#gh=example/diagrams/main/docs/system.json
https://pollenjp.github.io/pjpd/?lang=en#gh=example/diagrams/main/docs/system.json&step=2
https://pollenjp.github.io/pjpd/?lang=en#gh=https://github.com/example/diagrams/blob/main/docs/system.json
```

- `<ref>` is a branch, tag or commit SHA, in the same place as in GitHub's own URLs. `HEAD` means the default branch, and a branch name with `/` in it (`feature/new-flow`) works as it is. `?plain=1` and `#L10` at the end of a copied URL are ignored. In `#gh=`, a whole URL may also be encoded with `encodeURIComponent`, and characters such as spaces in the short form are written as `%20`.
- Only **public** repositories: the editor sends no token and has no GitHub login (no OAuth, no personal access token). GitHub answers a file of a private repository with 404, just like a missing file, so the error says that only files of public repositories can be opened and asks you to check the repository, branch and path.
- The file opens like `#load=`: as a new diagram, with the bar for saved edits of the same `id`, `&step=N`, and the same error dialog.
- **When the page goes out to the network.** On `#gh=` or **Open from GitHub** (and when you choose a sample that the page does not carry: see [Samples](#samples)), the page downloads that one file from `raw.githubusercontent.com` (without cookies or a referrer) and sends none of your diagram data. The address is built from the owner, repository, ref and path, so any other URL is refused before anything is requested. Nothing is fetched until you open such a URL or press the button. GitHub may serve a file pushed in the last few minutes from its cache.

### Samples

The **Samples** dropdown opens the 12 bilingual diagrams of [`examples/`](examples/) (`examples/<id>.json` for English, `examples/<id>.ja.json` for Japanese). The page carries the default one, **Web App (Basic)** (`examples/webapp.json` and `examples/webapp.ja.json`), in both languages so it opens immediately in your UI language without touching the network; it reads the language-matched file of the others from this repository on GitHub when you choose them (or switch `EN ⇄ JA` while viewing an unedited sample), the way `#gh=` does.

| Page | Where the other samples come from |
| --- | --- |
| [GitHub Pages](https://pollenjp.github.io/pjpd/) | `https://raw.githubusercontent.com/pollenjp/pjpd/<commit>/examples/<id>[.ja].json`, at the commit the page was deployed from (so the list and the files always match) |
| `index.html` of a clone, opened as a file (`file://`) | The same address at `main` |
| An HTML file built with `go tool build` | Nowhere: the file carries every `examples/*.json` (all 24 EN/JA files), so the dropdown and `EN ⇄ JA` sample switching work without a network connection |

- Switching `LANG` (`EN ⇄ JA`) while viewing an **unedited** sample automatically swaps to that sample's English or Japanese file (preserving your active layer filter and walkthrough step). Once you edit the diagram or open your own JSON, switching `LANG` changes only the UI chrome and never overwrites your diagram.
- While a sample is on its way, the dropdown is off and says **Loading sample…**; the diagram on screen stays until the sample arrives.
- A sample read once in a language opens again without the network until the page is reloaded.
- Without a network connection (or when GitHub cannot be reached), an explicit dropdown choice shows an error and a language switch silently keeps the diagram on screen intact.
- Choosing a sample sends nothing of your diagrams: it downloads one public file, without cookies or a referrer.

**Site Network (Tree Layout)** ([`examples/network-site.json`](examples/network-site.json)) is a diagram that left to right does not suit: the wiring of a site from the internet through a gateway and a switch down to a virtualization host with its VMs, PCs and home appliances, laid out as a tree (`"layout": "tree"`) with the VLANs as groups and the physical wiring and what a VPN reaches as layers. [Open it on GitHub Pages](https://pollenjp.github.io/pjpd/?lang=en#gh=pollenjp/pjpd/main/examples/network-site.json).

**AWS Account and IAM Permissions (Nested Boundaries)** ([`examples/aws-iam.json`](examples/aws-iam.json)) draws a fictional AWS account (`111122223333`, the example account of the AWS documentation): account › region › VPC › availability zone › subnet as nested groups of kinds, laid out from `parent` alone; IAM trust (AssumeRole), allow and deny as kinds of lines and layers; the trust policy, the identity-based policy and the bucket policy as code descriptions; and steps from a request through AssumeRole to reading S3, and why a developer cannot read the bucket from outside the VPC endpoint. The icons are simple shapes of its own (no vendor icons). [Open it on GitHub Pages](https://pollenjp.github.io/pjpd/?lang=en#gh=pollenjp/pjpd/main/examples/aws-iam.json).

**Vaultwarden on Google Cloud (With Cost Breakdown)** ([`examples/gcp-vaultwarden.json`](examples/gcp-vaultwarden.json)) and **Matrix on Google Cloud (With Cost Breakdown)** ([`examples/matrix-gcp.json`](examples/matrix-gcp.json)) arrange fictional self-hosted cloud architectures in a compact 2D layout (~16:9) with nested project / region / VPC boundaries, cost badges, detailed monthly estimates (including an HTML breakdown table), multi-layer views and walkthrough steps. Both ship with clean MIT fallback SVG icons and `gcp/*` `iconKey` identifiers that automatically swap to official Google Cloud icons when you load your local Google Cloud icon ZIPs in **Icon Pack**. [Open Vaultwarden on GitHub Pages](https://pollenjp.github.io/pjpd/?lang=en#gh=pollenjp/pjpd/main/examples/gcp-vaultwarden.json) · [Open Matrix on GitHub Pages](https://pollenjp.github.io/pjpd/?lang=en#gh=pollenjp/pjpd/main/examples/matrix-gcp.json).

**Kubernetes App Platform (RBAC & NetworkPolicy)** ([`examples/k8s-platform.json`](examples/k8s-platform.json)) draws a fictional Kubernetes cluster (`Cluster › Namespace / Control Plane`) arranged in two dimensions to keep cross-diagram edges short: Ingress, stateless API Deployment + HPA, Valkey-backed async workers and CronJob, PostgreSQL StatefulSet + PVC, least-privilege ServiceAccount + Role/RoleBinding, default-deny NetworkPolicy, GitOps OIDC sync and observability, with YAML manifests in `code` descriptions and `k8s/*` `iconKey` identifiers ready for the official Kubernetes Community icon pack. [Open it on GitHub Pages](https://pollenjp.github.io/pjpd/?lang=en#gh=pollenjp/pjpd/main/examples/k8s-platform.json).

## Diagram JSON Format

See [docs/json-format.md](docs/json-format.md) for the complete schema and validation rules, or inspect the files in [`examples/`](examples/).

Minimal example:

```json
{
  "editor": {
    "name": "pJPD",
    "url": "https://github.com/pollenjp/pjpd",
    "license": "MIT"
  },
  "id": "my-service",
  "title": "Sample Web Service",
  "layers": [
    { "id": "flow", "label": "Request Flow", "color": "#2563eb" }
  ],
  "groups": [
    { "id": "g-app", "label": "Application" },
    { "id": "g-data", "label": "Data" }
  ],
  "nodes": [
    { "id": "user", "label": "Browser", "kind": "actor", "h": 44 },
    { "id": "api", "label": "API", "sub": "REST", "kind": "service", "group": "g-app",
      "detail": "Owns /v1/*.\nRunbook: https://example.com/runbooks/api" },
    { "id": "db", "label": "Database", "sub": "PostgreSQL", "kind": "db", "group": "g-data",
      "detailFormat": "html", "detail": "<h3>Tables</h3><ul><li><code>orders</code></li><li><code>users</code></li></ul>" }
  ],
  "edges": [
    { "id": "e-https", "from": "user", "to": "api", "label": "HTTPS", "layers": ["flow"] },
    { "id": "e-sql", "from": "api", "to": "db", "label": "SQL", "layers": ["flow"] }
  ],
  "steps": [
    { "id": "call", "title": "Call the API", "text": "The browser sends a request over HTTPS.", "edges": ["e-https"] },
    { "id": "store", "title": "Store the data", "text": "api writes the row with SQL.", "edges": ["e-sql"] }
  ]
}
```

`editor`, the first key, names the editor that opens the JSON, its repository and its license (the editor's license, not the diagram's), for whoever is handed only the JSON. The editor writes it first in every JSON it writes (**Export JSON**, and `go tool export --align` / `--write-json` below) and does not look at it when reading, so a JSON written by hand or by an agent should start with it too. See [Editor](docs/json-format.md#editor-editor).

`detail` is an optional description that opens when the node (or edge) is clicked: plain text by default, HTML with `"detailFormat": "html"` (shown only inside a sandboxed frame, whose scripts run only when the viewer allows them), or code with `"detailFormat": "code"` (JSON shown indented and colored). `edgeKinds` and an edge's `kind` draw lines by kind (allow, deny, trust, …), `badges` and `icon` mark boxes, and `legend` shows a legend (see [Edge kinds](docs/json-format.md#edge-kinds-edgekinds)). `steps` is an optional walk through the diagram, one step at a time. Without coordinates, the nodes are laid out left to right; `"layout": "tb"` or `"layout": "tree"` lays them out top to bottom or as a tree instead (see [Layouts](docs/json-format.md#layouts)).

## Desktop App (Windows / Tauri v2)

`app/` contains an optional native desktop app built with Rust and Tauri v2 (reusing Windows WebView2) with zero Node.js/npm dependencies. It embeds root [`index.html`](index.html) and stages root [`examples/*.json`](examples/) as external read-only `examples/*.pjpdjson` files loaded dynamically at runtime.

### Workspace binaries

| Binary | Role |
| --- | --- |
| `pjpd-app.exe` | Native desktop editor (1 file = 1 window, `Ctrl+O` open, `Ctrl+S` direct save, `Ctrl+Shift+S` Save As, drag-and-drop, read-only bundled samples). |
| `pjpd-open.exe` | Windowless `.json` dispatcher: opens `*.pjpdjson`, `*.pjpd.json`, and plain `.json` files whose top-level `"editor": {"name": "pJPD"}` in `pjpd-app.exe`, and forwards all other `.json` files to your saved fallback app (with loop guard and Windows **Open With** dialog fallback). |
| `pjpd.exe` | Console CLI for per-user (`HKCU`, no Administrator required) file association setup: `register`, `unregister`, `status`, and `open <file>`. |

### Download from GitHub Releases (recommended)

Prebuilt Windows x64 packages are published on **[GitHub Releases](https://github.com/pollenjp/pjpd/releases)** in two formats with an identical 1:1 file layout (`pjpd-app.exe`, `pjpd-open.exe`, `pjpd.exe`, `examples/*.pjpdjson`, `README.md`, `README.ja.md`, `LICENSE`), each accompanied by a `.sha256` checksum file:

- **`pjpd-windows-x86_64.msi`** — Per-user Windows Installer (no Administrator privileges / no UAC prompt; installs to `%LOCALAPPDATA%\Programs\pJPD` by default; unsigned).
  - Features selectable in the installer's custom setup screen: **pJPD** (core files and `.pjpdjson` / `.json` Open With associations, required), **Register `.json` dispatcher** (**enabled by default** — runs `pjpd.exe register --json-dispatcher` and captures your existing `.json` handler into `%APPDATA%\pjpd\dispatcher.json`; uncheck if you only want `.pjpdjson` and right-click Open With), **Add to user PATH** (enabled by default), **Start Menu shortcut** (enabled by default), and **Desktop shortcut** (opt-in).
  - After installing with **Register `.json` dispatcher** enabled, select **pJPD JSON Dispatcher** once as the default app for `.json` in **Settings → Apps → Default apps** (Windows 10/11 hash-protects `.json` `UserChoice`, so this final choice must be made in Windows Settings).
- **`pjpd-windows-x86_64.zip`** — Portable archive with the exact same directory tree. Extract it anywhere and run `pjpd.exe register` (or `pjpd.exe register --json-dispatcher`) if you want Windows File Explorer integration.

Verify the SHA-256 checksum in PowerShell before running the downloaded asset:

```powershell
$file = 'pjpd-windows-x86_64.msi' # or 'pjpd-windows-x86_64.zip'
$expected = ((Get-Content -LiteralPath "$file.sha256") -split '\s+')[0].ToLower()
$actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $expected) { throw "SHA-256 mismatch: expected $expected, got $actual" }
"SHA-256 OK: $actual"
```

### Uninstall (Windows)

- **MSI install**: Open **Settings → Apps → Installed apps → pJPD → Uninstall**. Uninstallation automatically runs `pjpd.exe unregister` to remove pJPD's per-user `HKCU` file associations, removes the user `PATH` entry and shortcuts, and deletes the installed files (`%APPDATA%\pjpd\dispatcher.json` is left intact in case you reinstall).
- **Portable ZIP**: Run `pjpd.exe unregister` first if you registered file associations, then delete the extracted folder.

### Build from source (Windows)

```powershell
cargo build --manifest-path app/Cargo.toml --release --workspace
```

### Register Windows File Explorer integration (per-user `HKCU`)

```powershell
# Preview planned HKCU registry entries without writing anything
.\app\target\release\pjpd.exe register --dry-run

# Register .pjpdjson direct association, .json "Open With" candidate, and right-click "Open with pJPD"
.\app\target\release\pjpd.exe register

# Optional: also register the .json dispatcher (captures your current .json editor into %APPDATA%\pjpd\dispatcher.json)
.\app\target\release\pjpd.exe register --json-dispatcher

# Inspect registration & fallback status / remove all pJPD HKCU entries
.\app\target\release\pjpd.exe status
.\app\target\release\pjpd.exe unregister
```

On Windows 10/11, after `pjpd register --json-dispatcher`, select **pJPD JSON Dispatcher** once as the default app for `.json` in **Settings → Apps → Default apps** (or pass `--open-settings`). If no fallback app is configured or the fallback is unavailable, `pjpd-open.exe` shows Windows' native **Open With** dialog (which also lists **pJPD**).

## Local CLI Tools (Optional)

Pure Go (`CGO_ENABLED=0`) CLI tools run identically across Linux, macOS, and Windows via `go tool` (Go 1.24+; pinned in `mise.toml`).

### Build a standalone HTML file

```sh
# Linux / macOS / Windows
go tool build examples/ecommerce-layers.json out.html
```

The built file also carries every `examples/*.json` of the repository as its samples, so it never goes to the network for them.

### Headless SVG / PNG / Compare / GIF export

```sh
# Export SVG and 2x PNG (uses Chromium/Chrome on Linux & macOS, Microsoft Edge or Chrome on Windows)
go tool export --out dist examples/ecommerce-layers.json

# Export a specific layer with dimmed context endpoints
go tool export --layers flow --no-base --hidden dim --out dist examples/ecommerce-layers.json

# Align before/after frames pixel-for-pixel and generate compare.html + compare.gif
go tool export --align --compare --gif --out dist examples/webapp-before.json examples/webapp-after.json

# Auto-route before exporting and write the routed bends back into the diagram JSON (a second run rewrites nothing)
go tool export --route --write-json --out dist my-diagram.json

# One layer alone: drawn with that layer's positions, no room left for hidden nodes, bends written to layerPos
go tool export --layers jobs --hidden hide --route --write-json --out dist/jobs my-diagram.json

# Draw the legend below the image (--no-legend leaves it out)
go tool export --legend --out dist my-diagram.json
```

- **`--route`** — Applies the same routing as **Auto-route** in the exported view before drawing (`--align` measures the frame after it, too).
- **`--write-json` (together with `--route`)** — Writes the routed bends back into the diagram JSON.
  - In a view of the shared positions they go to each edge's `pts`; in a view of one layer alone, to that layer's `layerPos.<id>.pts`.
  - The JSON is written only when something changed, and `<name>.html` next to it is rebuilt if there is one (as `--align` does with the frame).
  - Like `--align`, it rewrites the file with one line per top-level field and per array item.
  - A diagram laid out by `layout: "lr"`, `"tb"` or `"tree"` also gets the positions it was routed with and `layout: "keep"` (those layouts drop every bend when the JSON is read); `"tb"` and `"tree"` also get `"direction": "tb"`, so that the diagram keeps routing top to bottom.
  - The editor then draws the JSON with the same routes as the exported image.
  - Routes also depend on how wide the edge labels are, so write the bends back from one environment (browser and fonts); the devShell in `nix/` pins the fonts.
- **`editor`** — The JSON that `--align` or `--write-json` writes back starts with [`editor`](docs/json-format.md#editor-editor), as Export JSON does.
  - A JSON without it, or with another one, gets it once, even when nothing else changes.
- **`--legend` / `--no-legend`** — Draws the [legend](docs/json-format.md#legend-legend) below the image, or leaves it out.
  - Without either, the image has a legend when the diagram says `"legend": true`, or else when it uses edge kinds or group kinds.
  - The image grows by the legend. Images to compare (`--align`, `--compare`, `--gif`) have none unless `--legend` asks for it, so that they keep the size of their frame.
- **`--hidden hide`** — Hidden nodes, groups and edges take no room in the image.
  - With exactly one layer in `--layers`, the image is drawn with that layer's positions ([`layerPos`](docs/json-format.md#per-layer-positions-layerpos)) and group frames shrink to the nodes they show.

On Linux and macOS, if Chromium is not in `PATH` and [Nix](https://nixos.org/) is installed, `go tool export` and `go tool test` automatically enter the devShell in [`nix/`](nix/) (`nix develop path:./nix`).

## Development & Testing

```sh
# Unit tests (example JSON validation, placeholders, and Go CLI packages)
CGO_ENABLED=0 go test -v ./...

# Verify README animated SVGs match generator
go tool make-readme-svgs --check

# Go static analysis and Windows cross-build (tools pinned in mise.toml)
test -z "$(gofmt -l .)"
go vet ./...
golangci-lint run
govulncheck ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build ./...

# Full headless Chromium/Edge, security NetLog/CDP, and CLI export test suite
go tool test

# Rust desktop workspace (format, lint, tests, and release build on Windows)
cargo fmt --manifest-path app/Cargo.toml --all --check
cargo clippy --manifest-path app/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path app/Cargo.toml --workspace
cargo build --manifest-path app/Cargo.toml --release --workspace
```

## License

MIT License — see [LICENSE](LICENSE).
