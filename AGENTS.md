# AGENTS.md

Guidelines for contributors and coding agents working in this repository.

## Repository Overview

`pJPD` (`pollenJP Diagram`, repository `pjpd`) is a single-file, zero-dependency HTML/CSS/JS interactive architecture diagram editor hosted on GitHub Pages (`index.html`).

Key paths:
- `index.html` — Shared editor application (works standalone on GitHub Pages / `file://` and as the build template with `__PJPD_DIAGRAM_JSON__` and `__PJPD_SAMPLES_JSON__`; the GitHub Pages workflow writes the deployed repository and commit over `__PJPD_SAMPLES_SRC__`).
- `examples/` — Bilingual sample diagrams of the Samples dropdown (`examples/<id>.json` in English and `examples/<id>.ja.json` in Japanese for all 12 samples = 24 files: `webapp`, `webapp-layers`, `webapp-steps`, `webapp-layer-pos`, `webapp-before`, `webapp-after`, `ecommerce-layers`, `network-site`, `aws-iam`, `gcp-vaultwarden`, `matrix-gcp`, `k8s-platform`). The page carries `webapp` in both English and Japanese so startup requires zero network requests; it reads the language-matched file of the others from GitHub, and a built HTML carries all 24.
- `assets/compare.html` — Before/after image comparison viewer template (`__PJPD_COMPARE_IMAGES__`).
- `go.mod`, `mise.toml`, `mise.lock`, `.golangci.yml` — Pure Go (`CGO_ENABLED=0`) cross-platform tooling configuration (`go tool`), pinned tool versions (7-day release age), and `golangci-lint` v2 config.
- `scripts/cmd/build/` — Embed a diagram JSON and every `examples/*.json` (as the samples) into `index.html` (`go tool build`).
- `scripts/cmd/export/` — Cross-platform headless Chromium/Edge/Chrome SVG/PNG/compare/GIF exporter, with `--route` / `--write-json` to route edges before exporting and write the bends back (`go tool export`).
- `scripts/cmd/test/`, `scripts/editor-test.js` — Cross-platform headless Chromium/Edge end-to-end test suite (`go tool test`).
- `scripts/cmd/detail-clicks/` — Real clicks (DevTools protocol over a pipe, standard library only; `go tool detail-clicks`) on the links and the Run scripts button of HTML descriptions; also run in-process by `go tool test`.
- `scripts/cmd/pngcmp/` — PNG region pixel comparator (`go tool pngcmp`); also used in-process by `go tool test`.
- `scripts/cmd/make-readme-svgs/` — Generates and checks animated SVGs for `README.md` and `README.ja.md` (`go tool make-readme-svgs`).
- `scripts/internal/` — Shared pure-Go implementation packages (`build`, `export`, `browser`, `e2etest`, `detailclicks`, `pngcmp`, `repo`, `testutil`).
- `scripts/repo_test.go` — Verifies zero `.sh`/`.ps1` scripts remain under `scripts/`, validates bilingual `examples/*.json` pairs, and checks the placeholders of `index.html` that `go tool build` and the GitHub Pages workflow fill in.
- `nix/flake.nix`, `nix/flake.lock` — Reproducible Linux devShell with headless Chromium, ImageMagick, and pinned CJK/Latin fonts.
- `app/` — Optional Rust Cargo workspace for the Tauri v2 native desktop app (`pjpd-app`), windowless Windows `.json` dispatcher (`pjpd-open`), per-user `HKCU` registration CLI (`pjpd-cli` -> `pjpd`), and cross-platform pure-Rust core library (`pjpd-core`, whose `examples` module deduplicates bilingual `<id>.pjpdjson` / `<id>.ja.pjpdjson` pairs and loads the language-matched file). `pjpd-app/build.rs` automatically stages root `index.html` into `app/dist/index.html` and root `examples/*.json` into `app/resources/examples/*.pjpdjson` (both gitignored).

## Running Tests

```sh
# Run Go unit tests (no Chromium required)
CGO_ENABLED=0 go test -v ./...

# Check README animated SVGs match generator
go tool make-readme-svgs --check

# Run Go static analysis and Windows cross-build
test -z "$(gofmt -l .)"
go vet ./...
golangci-lint run
govulncheck ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build ./...

# Run full headless Chromium/Edge + CLI E2E test suite
go tool test

# Run Rust desktop workspace checks (Windows for full workspace; Linux can run -p pjpd-core)
cargo fmt --manifest-path app/Cargo.toml --all --check
cargo clippy --manifest-path app/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path app/Cargo.toml --workspace
cargo build --manifest-path app/Cargo.toml --release --workspace
```

On Linux/macOS, `go tool test` and `go tool export` automatically re-exec their compiled binary into `nix develop path:./nix` if Chromium (or ImageMagick `magick` for `--gif`) is not in `PATH` and `nix` is available. On Windows, they automatically discover Microsoft Edge or Google Chrome. You can override the browser binary with `--browser <path>` or `PJPD_BROWSER` (with fallback to `ARCH_DIAGRAM_BROWSER` and `PJP_ARCH_EDITOR_BROWSER`).

## Conventions

- Keep `index.html` completely self-contained (zero external runtime dependencies, no CDN scripts or fonts). Its optional Tauri desktop bridge must stay strictly guarded by `window.__TAURI__ && window.__TAURI__.core` so browser, GitHub Pages, `file://`, built HTML, and `go tool test` behavior and toolbar DOM remain 100% unchanged.
- Keep all CLI and test tooling under `scripts/` in pure Go (`CGO_ENABLED=0`, registered under `tool (...)` in root `go.mod`) with OS differences handled inside Go packages (`runtime.GOOS` / `//go:build`); do not add `.sh` or `.ps1` scripts under `scripts/`.
- Keep `README.md` / `README.ja.md` and `docs/json-format.md` / `docs/json-format.ja.md` in sync when changing features or JSON schema.
- Never edit `docs/images/readme-*.svg` by hand; update `scripts/cmd/make-readme-svgs/` and regenerate with `go tool make-readme-svgs`.
- All diagram processing in `index.html` must remain 100% client-side with zero network uploads. The only network access is opening a file of a public GitHub repository (`#gh=` and **Open from GitHub**, `githubRawUrl()` / `fetchGitHubJson()` in `index.html`) and reading a sample that the page does not carry when the viewer chooses it — or switches `LANG` (`EN ⇄ JA`) while viewing an unedited sample — (`loadSample()` / `setLang()` → `sampleUrl(id, lang)`: `examples/<id>.json` for EN or `examples/<id>.ja.json` for JA of this repository at `SAMPLE_SRC`, the commit that GitHub Pages deployed or else `main`): it downloads from `raw.githubusercontent.com` only, only when the viewer asks, without credentials, and never handles tokens, OAuth or PATs. A built HTML never goes to the network for samples (`BUNDLED`). Keep the 🔒 LOCAL ONLY tooltip (`safeBody`), `mPrivacy` and the README in step with that. The `hashGh`, `samples`, `samplesStamped` and `samplesBuilt` suites of `go tool test` check it with a fake `fetch`.
- Show HTML descriptions of nodes and edges (`detailFormat: "html"`) only through `makeDetailFrame()` in `index.html` (a sandboxed `<iframe srcdoc>` with `DETAIL_SANDBOX` / `DETAIL_SANDBOX_SCRIPTS`, `DETAIL_CSP` / `DETAIL_CSP_SCRIPTS` (also as its `csp` attribute) and `tameDetailDoc()`); never put description HTML into the editor page itself. Never add `allow-same-origin` to that frame, and let its scripts run only with the viewer's permission (`allowScripts()`, called only by the Run scripts button; never from the diagram JSON). The `detail` suite of `go tool test` checks the frame, its NetLog check fails if the frame reaches a `*.probe.invalid` host (also with scripts allowed), and `go tool detail-clicks` (`scripts/cmd/detail-clicks/`) clicks its links and Run scripts for real.
- Draw icons (`kinds[].icon`, `nodes[].icon`, `groupKinds[].icon`) only as images (`iconHref()` → `<image href="data:…">`): never put icon markup into the editor page or the side panel, and accept only SVG markup and `data:image/…` URIs (`okIcon()`), never another URL. The `expressive` suite of `go tool test` checks with a NetLog that an icon reaching for `*.probe.invalid` hosts loads nothing.
- Store the newer fields of a diagram (edge `kind`, `detail` and `detailFormat` of edges, node `badges` and `icon`, group `kind`) in the state only when they are set, and keep the legend off by default for diagrams that use neither edge kinds nor group kinds (`legendDefaultOf()`), so that every other diagram keeps its fingerprint, its look and the pixels of its exported images.
- Nesting of groups is read from their rects (`groupParents()`); `groups[].parent` only guides the automatic layouts and is dropped after them, as a node's `group` is. Only diagrams whose groups nest take the nested code: the drawing order (`groupsInDrawOrder()`), the nested layouts (`layoutNested()`, chosen by `autoLayout()`), the indented Export Diff and the path of groups (`groupPathText()`); a diagram without nesting draws, lays out and diffs exactly as before. The `nested` suite of `go tool test` checks them on `scripts/fixtures/nested.json`.
- Keep the default sample that `index.html` carries (`SAMPLES[0]`, `webapp`, with `data.en` and `data.ja`) identical to `examples/webapp.json` and `examples/webapp.ja.json`, and ensure every id in `SAMPLES` has a matching bilingual pair `examples/<id>.json` (EN) and `examples/<id>.ja.json` (JA) with synchronized structure, IDs and `iconKey`s (`scripts/repo_test.go` and the `detail` and `samples` suites compare them). A new example also needs its name in `I18N.*.samples`.
- Write `"editor"` (the editor's name, repository and license: `EDITOR` in `index.html`, the only place that holds them) as the first key of every diagram JSON the editor writes: `exportData()` (Export JSON, its Copy and Download) and what the headless export hands back to `go tool export` (`withEditor()`, for `--align` and `--write-json`). Reading never looks at it, so it stays out of the state, the diff and the diff baseline. `examples/*.json` (and `SAMPLES[0]`) start with it too; `scripts/repo_test.go` checks them against `EDITOR` and `LICENSE`, and the `tricky`, `standalone` and `samples` suites and the export tests of `go tool test` check the rest.
- Keep `"lr"` and `"keep"` diagrams laid out and routed as before. The layouts live in `layoutLR()`, `layoutTB()` and `layoutTree()` (`autoLayout()`); `"direction": "tb"` (layouts `"tb"` and `"tree"`) turns `routeEdges()` on its diagonal and lets labels slide (`edgeLabelPositions(…, slide)`), and is stored in the state only when set, so that the saved edits and diff baselines of other diagrams keep their fingerprints. The `layouts` suite checks them.
