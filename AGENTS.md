# AGENTS.md

Guidelines for contributors and coding agents working in this repository.

## Repository Overview

`arch-diagram-editor` is a single-file, zero-dependency HTML/CSS/JS interactive architecture diagram editor hosted on GitHub Pages (`index.html`).

Key paths:
- `index.html` — Shared editor application (works standalone on GitHub Pages / `file://` and as the build template with `__ARCH_DIAGRAM_JSON__`).
- `examples/` — Built-in sample diagrams (`ecommerce-layers.json`, `webapp-layers.json`, `webapp.json`, `webapp-before.json`, `webapp-after.json`).
- `assets/compare.html` — Before/after image comparison viewer template (`__ARCH_COMPARE_IMAGES__`).
- `scripts/build.sh`, `scripts/build.ps1` — Embed a diagram JSON into `index.html` (must stay byte-identical across Bash and PowerShell).
- `scripts/export.sh`, `scripts/export.ps1` — Headless Chromium/Edge SVG/PNG/compare/GIF exporter (must stay byte-identical across Bash and PowerShell).
- `scripts/editor-test.js`, `scripts/test.sh` — Headless Chromium end-to-end test suite.
- `scripts/test_build_ps1.py` — Verifies UTF-8 BOM on `scripts/*.ps1` and validates `examples/*.json`.
- `docs/images/make_readme_svgs.py` — Generates animated SVGs for `README.md` and `README.ja.md`.
- `nix/flake.nix`, `nix/flake.lock` — Reproducible devShell with Chromium, PowerShell, Python, ImageMagick, shellcheck, and shfmt.

## Running Tests

```sh
# Run unit tests (no Chromium required)
python3 -m unittest discover -s scripts -v

# Check README animated SVGs match generator script
python3 docs/images/make_readme_svgs.py --check

# Run shell lint (requires shellcheck and shfmt, or use nix devShell)
nix develop path:./nix --command shellcheck -x scripts/*.sh
nix develop path:./nix --command shfmt -d scripts/*.sh

# Run full headless Chromium + CLI parity test suite
./scripts/test.sh
```

`scripts/test.sh` and `scripts/export.sh` automatically re-exec into `nix develop path:./nix` if Chromium is not in `PATH` and `nix` is available. You can override the browser binary with `ARCH_DIAGRAM_BROWSER`.

## Conventions

- Keep `index.html` completely self-contained (zero external runtime dependencies, no CDN scripts or fonts).
- Keep all `scripts/*.ps1` files saved with a UTF-8 BOM (`EF BB BF`) for Windows PowerShell 5.1 compatibility.
- Keep `scripts/build.sh` & `scripts/build.ps1` and `scripts/export.sh` & `scripts/export.ps1` byte-identical in output.
- Keep `README.md` / `README.ja.md` and `docs/json-format.md` / `docs/json-format.ja.md` in sync when changing features or JSON schema.
- Never edit `docs/images/readme-*.svg` by hand; update `docs/images/make_readme_svgs.py` and regenerate.
- All diagram processing in `index.html` must remain 100% client-side with zero network uploads.
- Show HTML node descriptions (`detailFormat: "html"`) only through `makeDetailFrame()` in `index.html` (a sandboxed `<iframe srcdoc>` with `DETAIL_SANDBOX`, `DETAIL_CSP` and `tameDetailDoc()`); never put description HTML into the editor page itself. The `detail` suite of `scripts/test.sh` checks the frame, and its NetLog check fails if the frame reaches the network.
- Keep the built-in `SAMPLES` in `index.html` identical to `examples/*.json` (the `detail` suite compares them).
