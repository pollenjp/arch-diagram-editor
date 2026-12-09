# arch-diagram-editor

日本語版は [README.ja.md](README.ja.md) にあります。

**Live Demo:** **[https://pollenjp.github.io/arch-diagram-editor/](https://pollenjp.github.io/arch-diagram-editor/)**

Single-file, zero-dependency interactive architecture diagram editor with PCB-style orthogonal auto-routing and multi-layer view management. Open the web app, load your local `.json` diagram (via file picker, drag-and-drop, or paste), rearrange boxes and layers interactively, and export Markdown diffs, JSON, SVG, or PNG — all directly in your browser.

> **100% Client-Side & Private.** Everything runs locally in your browser. Your diagram JSON is never uploaded to any server. The green **🔒 LOCAL ONLY** badge in the editor's top-right corner says the same — hover over, focus, or tap it for details.

![Animated preview of arch-diagram-editor running locally in a browser: a 4-layer E-Commerce architecture diagram is loaded from local JSON with PCB-style orthogonal auto-routing, then filtered to the Order Flow layer so inactive nodes dim and connected base nodes highlight with END endpoint tags, before returning to the full view.](docs/images/readme-hero.en.svg)

## Key Features

- **Single-file, zero runtime dependencies** — The entire editor lives in [`index.html`](index.html) (Vanilla HTML/CSS/JS). Works on GitHub Pages, locally via `file://`, or as a self-contained embedded HTML file.
- **Load & Save local JSON** — Open `.json` files via **Load JSON** (file picker or paste) or by **dragging and dropping** a `.json` file anywhere onto the canvas. Switch between *Open as new diagram* (updates metadata, custom `kinds`, and diff baseline) and *Replace current state* (keeps diff baseline, undoable). Export via **Copy** or **Download `.json`**.
- **PCB-style orthogonal auto-routing** — Click **Auto-route** (or toggle **Auto**) to distribute pins across node edges, route around obstacles on a non-uniform orthogonal grid with A*, and separate parallel buses cleanly without crossing through boxes.
- **Multi-layer view management** — Organize nodes and edges into named, color-coded layers (e.g., Auth, Data Flow, API Calls, Observability). Solo or combine layers, toggle Base elements, and switch between **Dim** and **Hide** modes. Connected endpoints outside the active layer are automatically highlighted with `END` tags.
- **Interactive editing** — Drag nodes (5px snap) and groups (header moves contained nodes), marquee or Shift+click multi-select, connect edges (`E`), wrap groups (`G`), reconnect edge endpoints, add/remove bend points by double-clicking, duplicate (`Ctrl+D`), and undo (`Ctrl+Z`).
- **Markdown Diff & clean SVG/PNG export** — Generate a structured Markdown summary of all changes against the initial diagram (**Export Diff**), or export crisp white-background SVG/PNG images (**Export Image**) with aligned coordinate frames for before/after comparisons.
- **Bilingual UI (English / Japanese)** — Automatically detects `?lang=en|ja`, saved preference, or browser language; switch anytime from the **LANG** menu (`LANG: EN ▾`) in the top-right corner. The before/after viewer (`compare.html`) written by `export.sh --compare` has the same menu.
- **Compact one-line toolbar** — The toolbar never wraps. Buttons that do not fit wait behind the **▾** button at its right end; click it to show them all in extra rows below (the choice is remembered in this browser).
- **Built-in sample gallery** — Explore 5 ready-to-use examples from the **Samples** dropdown, starting with a 4-layer E-Commerce Platform (13 nodes, 4 groups, 21 edges).

## Quick Start

### Use in your browser (recommended)

1. Open **[https://pollenjp.github.io/arch-diagram-editor/](https://pollenjp.github.io/arch-diagram-editor/)** (or open `index.html` directly from a local clone).
2. Click **Load JSON** — or drag and drop any `.json` diagram file onto the page. (If a button is not visible, click **▾** at the right end of the toolbar to show them all.)
3. Edit interactively:
   - Drag nodes or group headers; double-click empty space to add a node.
   - Click **Auto-route** to neatly route edges orthogonally.
   - Click layer chips in the layer bar to focus on one aspect (double-click or `Alt`+click to solo).
4. Export your result via **Export JSON** (copy or download `.json`), **Export Diff** (Markdown), or **Export Image** (SVG / PNG).

### Query parameters

- `?lang=en` / `?lang=ja` — Force initial UI language.

## Diagram JSON Format

See [docs/json-format.md](docs/json-format.md) for the complete schema and validation rules, or inspect the files in [`examples/`](examples/).

Minimal example:

```json
{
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
    { "id": "api", "label": "API", "sub": "REST", "kind": "service", "group": "g-app" },
    { "id": "db", "label": "Database", "sub": "PostgreSQL", "kind": "db", "group": "g-data" }
  ],
  "edges": [
    { "from": "user", "to": "api", "label": "HTTPS", "layers": ["flow"] },
    { "from": "api", "to": "db", "label": "SQL", "layers": ["flow"] }
  ]
}
```

## Local CLI Tools (Optional)

You can also embed a JSON diagram into a standalone HTML file or export SVG/PNG images headlessly from the command line.

### Build a standalone HTML file

```sh
# Linux / macOS
./scripts/build.sh examples/ecommerce-layers.json out.html
```

```powershell
# Windows (PowerShell 5.1 / 7)
powershell -ExecutionPolicy Bypass -File scripts/build.ps1 examples/ecommerce-layers.json out.html
```

### Headless SVG / PNG / Compare / GIF export

```sh
# Export SVG and 2x PNG
./scripts/export.sh --out dist examples/ecommerce-layers.json

# Export a specific layer with dimmed context endpoints
./scripts/export.sh --layers flow --no-base --hidden dim --out dist examples/ecommerce-layers.json

# Align before/after frames pixel-for-pixel and generate compare.html + compare.gif
./scripts/export.sh --align --compare --gif --out dist examples/webapp-before.json examples/webapp-after.json
```

```powershell
# Windows (uses Edge or Chrome; byte-identical output to export.sh)
powershell -ExecutionPolicy Bypass -File scripts/export.ps1 -Align -Compare -Out dist examples/webapp-before.json examples/webapp-after.json
```

If Chromium is not in `PATH` and [Nix](https://nixos.org/) is installed, `scripts/export.sh` and `scripts/test.sh` automatically enter the devShell in [`nix/`](nix/) (`nix develop path:./nix`).

## Development & Testing

```sh
# Unit tests (PowerShell UTF-8 BOM & example JSON validation)
python3 -m unittest discover -s scripts -v

# Verify README animated SVGs match generator
python3 docs/images/make_readme_svgs.py --check

# Full headless Chromium, CLI parity, and export test suite
./scripts/test.sh
```

## License

MIT License — see [LICENSE](LICENSE).
