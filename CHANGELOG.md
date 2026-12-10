# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

- **Initial open-source release of `arch-diagram-editor`.** Single-file, zero-dependency interactive architecture diagram editor with PCB-style orthogonal auto-routing and multi-layer view management.
- **Standalone browser mode for GitHub Pages.** Opens immediately with a built-in 4-layer E-Commerce Platform sample (`13` nodes, `4` groups, `21` edges) and a sample switcher dropdown, working offline and over `file://` as well as `https://`.
- **Local-only JSON loading and saving.** Load `.json` diagrams via file picker, drag-and-drop anywhere on the window, or clipboard paste; choose between opening as a new diagram (updating metadata, custom `kinds`, and diff baseline) or replacing the current state (undoable). Export JSON with one-click `.json` download or clipboard copy.
- **Bilingual UI (English / Japanese).** Automatically detects `?lang=en|ja`, saved preference (`localStorage`), or browser language; switch anytime from the keyboard-accessible **LANG** menu fixed in the top-right corner (`LANG: EN ▾` / `LANG: JA ▾`). The before/after viewer (`compare.html`) written by `export.sh --compare` has the same menu in place of its old EN/JA button, and on narrow screens its title and LANG share the first row with the tools below.
- **One-line toolbar with an expand button.** The header toolbar no longer wraps: buttons that do not fit wait behind the **▾** button at its right end, which shows them all in extra rows below and remembers the choice (`localStorage`). The canvas hint now floats in the bottom-left corner of the canvas (hidden on narrow screens except in connect mode).
- **🔒 LOCAL ONLY badge.** A green badge next to the LANG menu explains — on hover, keyboard focus, or tap — that the page runs entirely in your browser and never sends diagram data to any server.
- **Narrow screens.** At widths of 760px or less, the canvas now spans the full width between the header and the side panel instead of collapsing next to the panel.
- **Open a diagram from a URL.** `#load=<payload>` (gzip + base64url of the JSON; plain base64url also works) opens the diagram as a new diagram, and `#file=<encoded path>` shows a bar whose button copies the path and opens the file picker, for diagrams too large for a URL. The fragment is never sent to a server and is removed from the address bar once read; saved edits of the same `id` are kept until you choose between them and the received diagram.
- **OS-specific steps in the `#file=` bar.** The bar now tells you how to reach a box that takes the pasted path: `Alt+N` → `Ctrl+V` → `Enter` on Windows (the picker may open with the focus on the folder list), `⌘⇧G` → `⌘V` → `Return` on macOS, and `Ctrl+L` → `Ctrl+V` → `Enter` on Linux (GTK). The macOS and Linux keys have not been tested yet.
- **Headless CLI tooling and CI.** Added `scripts/build.sh` / `scripts/build.ps1`, `scripts/export.sh` / `scripts/export.ps1` (SVG, PNG, aligned frames, `compare.html`, GIF, layer filters), Nix devShell (`nix/`), GitHub Pages deployment, and headless Chromium automated tests.
