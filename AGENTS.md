# AGENTS.md

Guidelines for contributors and coding agents working in this repository.

## Repository Overview

`arch-diagram-editor` is a single-file, zero-dependency HTML/CSS/JS interactive architecture diagram editor hosted on GitHub Pages (`index.html`).

Key paths:
- `index.html` — Shared editor application (works standalone on GitHub Pages / `file://` and as the build template with `__ARCH_DIAGRAM_JSON__`).
- `examples/` — Built-in sample diagrams (`ecommerce-layers.json`, `webapp-layers.json`, `webapp.json`, `webapp-before.json`, `webapp-after.json`, `webapp-steps.json`, `webapp-layer-pos.json`).
- `assets/compare.html` — Before/after image comparison viewer template (`__ARCH_COMPARE_IMAGES__`).
- `scripts/build.sh`, `scripts/build.ps1` — Embed a diagram JSON into `index.html` (must stay byte-identical across Bash and PowerShell).
- `scripts/export.sh`, `scripts/export.ps1` — Headless Chromium/Edge SVG/PNG/compare/GIF exporter, with `--route` / `--write-json` to route edges before exporting and write the bends back (must stay byte-identical across Bash and PowerShell).
- `scripts/editor-test.js`, `scripts/test.sh` — Headless Chromium end-to-end test suite.
- `scripts/detail_clicks.py` — Real clicks (DevTools protocol over a pipe, standard library only) on the links and the Run scripts button of HTML descriptions; run by `scripts/test.sh`.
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
- All diagram processing in `index.html` must remain 100% client-side with zero network uploads. The only network access is opening a file of a public GitHub repository (`#gh=` and **Open from GitHub**, `githubRawUrl()` / `fetchGitHubJson()` in `index.html`): it downloads from `raw.githubusercontent.com` only, only when the viewer asks, without credentials, and never handles tokens, OAuth or PATs. Keep the 🔒 LOCAL ONLY tooltip (`safeBody`) and `mPrivacy` in step with that. The `hashGh` suite of `scripts/test.sh` checks it with a fake `fetch`.
- Show HTML node descriptions (`detailFormat: "html"`) only through `makeDetailFrame()` in `index.html` (a sandboxed `<iframe srcdoc>` with `DETAIL_SANDBOX` / `DETAIL_SANDBOX_SCRIPTS`, `DETAIL_CSP` / `DETAIL_CSP_SCRIPTS` (also as its `csp` attribute) and `tameDetailDoc()`); never put description HTML into the editor page itself. Never add `allow-same-origin` to that frame, and let its scripts run only with the viewer's permission (`allowScripts()`, called only by the Run scripts button; never from the diagram JSON). The `detail` suite of `scripts/test.sh` checks the frame, its NetLog check fails if the frame reaches a `*.probe.invalid` host (also with scripts allowed), and `scripts/detail_clicks.py` clicks its links and Run scripts for real.
- Keep the built-in `SAMPLES` in `index.html` identical to `examples/*.json` (the `detail` suite compares them).
