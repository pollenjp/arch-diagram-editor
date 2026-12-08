# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

- **Initial open-source release of `arch-diagram-editor`.** Single-file, zero-dependency interactive architecture diagram editor with PCB-style orthogonal auto-routing and multi-layer view management.
- **Standalone browser mode for GitHub Pages.** Opens immediately with a built-in 4-layer E-Commerce Platform sample (`13` nodes, `4` groups, `21` edges) and a sample switcher dropdown, working offline and over `file://` as well as `https://`.
- **Local-only JSON loading and saving.** Load `.json` diagrams via file picker, drag-and-drop anywhere on the window, or clipboard paste; choose between opening as a new diagram (updating metadata, custom `kinds`, and diff baseline) or replacing the current state (undoable). Export JSON with one-click `.json` download or clipboard copy.
- **Bilingual UI (English / Japanese).** Automatically detects `?lang=en|ja`, saved preference (`localStorage`), or browser language, with instant header toggle (`EN` / `JA`).
- **Headless CLI tooling and CI.** Added `scripts/build.sh` / `scripts/build.ps1`, `scripts/export.sh` / `scripts/export.ps1` (SVG, PNG, aligned frames, `compare.html`, GIF, layer filters), Nix devShell (`nix/`), GitHub Pages deployment, and headless Chromium automated tests.
