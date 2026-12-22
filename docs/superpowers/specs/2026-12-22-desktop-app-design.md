# pJPD Desktop App (Tauri v2) and Windows File Explorer Integration Design

## Intent & Why

`pJPD` (`pollenjp/pjpd`) is a single-file, zero-dependency, 100% client-side interactive architecture diagram editor (`index.html`). Currently, opening a local diagram JSON requires either dragging it into a browser or passing it through a URL fragment (`#load=` with OS command-line length limits, or `#file=` requiring a manual file picker step), and saving edits requires exporting/downloading a new file.

This design adds a lightweight native desktop app (`app/`) inside `pollenjp/pjpd` so users can:
1. Double-click diagram files directly in Windows File Explorer to open them immediately with zero URL-length restrictions.
2. Edit and save back directly to the local file (`Ctrl+S` / `Ctrl+Shift+S`).
3. Browse bundled sample diagrams offline as read-only `.pjpdjson` files installed alongside the app, without bloating the app binary as samples grow.
4. Establish a clean native Rust foundation for future local-only features (such as fetching private GitHub repository diagrams via `gh` CLI).

## Goals, Non-Goals, and Anti-Goals

### Goals
- Add a Tauri v2 (Rust + OS WebView2) desktop app (`pjpd-app`) inside `app/` in `pollenjp/pjpd`.
- Keep root `index.html` and root `examples/*.json` as the single sources of truth; web behavior (GitHub Pages, `file://`, `scripts/build.*`, `scripts/export.*`, `scripts/test.sh`) must remain 100% unchanged.
- Embed **only** `index.html` into `pjpd-app`; package `examples/*.json` as external resource files (`examples/*.pjpdjson`) loaded dynamically at runtime as **read-only** (saving prompts Save As).
- Support single extension **`.pjpdjson`** (plain UTF-8 JSON) for direct OS file association without touching other `.json` files.
- Provide a lightweight, windowless **`.json` dispatcher (`pjpd-open`)** for Windows so `*.pjpd.json` (and plain `.json` files whose top-level `"editor"` identifies `"pJPD"`) open in `pjpd-app`, while all other `.json` files forward to the user's original `.json` app (with infinite-loop prevention and Windows "Open With" fallback).
- Register `pjpd-app` in Windows `.json` OpenWith candidates (`OpenWithProgids` / `SupportedTypes`) so `pJPD` also appears in Windows' native "Open With" dialog when no fallback app is configured or when right-clicking any `.json` file.
- Provide a console CLI (`pjpd`) for per-user (`HKCU`) `register`, `unregister`, `status`, and `open` operations without requiring Administrator privileges.
- Open each file in its own independent window (`1 file = 1 window`) so multiple architecture diagrams can be viewed side by side.

### Non-Goals (Deferred to Follow-Up PRs)
- Fetching diagrams from private GitHub repositories via `gh` CLI.
- Code-signed release installers and GitHub Release automation workflow.
- macOS `.app` notarization and Linux `.deb` / AppImage / Flatpak packaging (keep Rust core cross-platform, prioritize Windows verification first).

### Anti-Goals
- Introducing Node.js / npm / Vite / bundler build dependencies for `index.html` or the desktop app.
- Duplicating `index.html` or `examples/*.json` as manually maintained copies in `app/`.
- Allowing `pjpd-open` to enter an infinite spawn loop when its fallback points to itself.
- Mutating the user's real Windows registry during automated tests.
- Breaking the `🔒 LOCAL ONLY` zero-upload privacy guarantee of `index.html`.

## Constraints

- **Windows File Explorer extension matching**: Windows Registry associates file types strictly by the suffix after the **last** `.`. A compound extension like `diagram.pjpd.json` is treated by Windows as `.json`; `HKCU\Software\Classes\.pjpd.json` is ignored by Explorer.
- **Windows 10/11 `UserChoice` hash protection**: Changing the default app for an existing extension (`.json`) cannot be forced silently via Registry writes. Registration registers capabilities/ProgIDs and stores the pre-existing `.json` command; the user selects `pJPD JSON Dispatcher` once in Windows "Default apps" / "Open with".
- **Zero external frontend dependencies**: `index.html` uses `window.__TAURI__.core.invoke` / `window.__TAURI__.event.listen` (`withGlobalTauri: true`) only when running inside Tauri, with zero npm packages.
- **Dependency supply-chain policy**: All Cargo crates in `app/Cargo.lock` must be released at least 7 days prior to lockfile creation.
- **Public repository hygiene**: Dual English/Japanese documentation (`README.md` / `README.ja.md`), no private references or local machine paths.

## Approaches Considered

1. **Approach A — Tauri v2 (Rust + OS WebView2) in `pollenjp/pjpd` (Selected)**
   - Small native binary (a few to ~15 MB, reuses Windows WebView2), embeds `index.html` directly, supports direct file read/write, OS file dialogs, drag-and-drop paths, resource bundling for `examples/*.pjpdjson`, and future native CLI integration (`gh`).
2. **Approach B — Lightweight launcher (Go/Rust) + local HTTP server + browser `--app` window (Rejected)**
   - Minimal build setup, but window lifecycle detection, native file dialogs, and app identity/menus are fragile and browser-dependent.
3. **Approach C — PWA + File Handling API (`file_handlers`) (Rejected)**
   - Zero binary distribution, but Chromium `file_handlers` cannot match compound extensions (`.pjpd.json`) and browser sandboxing blocks future local CLI (`gh`) integration.

## Architecture

### Workspace Layout (`app/`)

```text
app/
├── Cargo.toml                 # Workspace root
├── Cargo.lock
├── crates/
│   ├── pjpd-core/             # Pure Rust (cross-platform, unit-tested on Linux & Windows)
│   │   └── src/
│   │       ├── classify.rs    # Filename (*.pjpdjson, *.pjpd.json) + bounded prefix JSON editor check
│   │       ├── config.rs      # dispatcher.json schema, load/save, fallback resolution, loop guard
│   │       ├── examples.rs    # Resource directory discovery, .pjpdjson listing, read-only path guard
│   │       ├── registry.rs    # Pure HKCU registry plan (ProgIDs, OpenWithProgids, SupportedTypes, context menu)
│   │       └── win_exec.rs    # Command template parsing & safe Windows argument quoting
│   ├── pjpd-open/             # Windowless Windows GUI binary (Rust + windows-sys only, zero Tauri)
│   │   └── src/main.rs        # Fast .json dispatcher with loop guard & SHOpenWithDialog fallback
│   ├── pjpd-cli/              # Console binary (`pjpd`): register / unregister / status / open
│   │   └── src/main.rs        # Applies/removes HKCU registry plan, captures existing .json AssocQueryStringW
│   └── pjpd-app/              # Tauri v2 desktop editor (`pjpd-app`)
│       ├── build.rs           # Stages root index.html -> app/dist/index.html & examples/*.json -> app/resources/examples/*.pjpdjson
│       ├── tauri.conf.json    # withGlobalTauri: true, frontendDist: ../dist, bundle.resources, fileAssociations (.pjpdjson)
│       ├── icons/             # App icon generated/committed for Windows Explorer & window chrome
│       └── src/main.rs        # Tauri commands & startup CLI file argument handling
├── dist/                      # Gitignored build staging dir (index.html)
└── resources/                 # Gitignored build staging dir (examples/*.pjpdjson)
```

### 1. Extension & Dispatcher Flow

- **Direct `.pjpdjson` launch**:
  - `HKCU\Software\Classes\.pjpdjson` → `pJPD.Diagram`
  - `HKCU\Software\Classes\pJPD.Diagram\shell\open\command` → `"<pjpd-app.exe>" "%1"`
  - Launches `pjpd-app.exe "<path>"` directly in a new independent window.
- **`.json` Dispatcher (`pjpd-open.exe`)**:
  - Built with `#![cfg_attr(windows, windows_subsystem = "windows")]` so double-clicking never flashes a console window.
  - Classification (`pjpd_core::classify`):
    1. File name ends with `.pjpdjson` or `.pjpd.json` (ASCII case-insensitive) → route to `pjpd-app.exe`.
    2. Otherwise, if file name ends with `.json` and `check_content` is enabled (default `true`): read at most the first **16 KiB** of the file, strip UTF-8 BOM, scan/parse the top-level `"editor"` field. If `"editor"` is an object with `"name": "pJPD"` (case-exact) → route to `pjpd-app.exe`.
       - Bounded read guarantees zero lag on multi-megabyte JSON files and gracefully treats malformed/non-UTF-8/truncated files as non-pJPD.
    3. Otherwise → load `%APPDATA%\pjpd\dispatcher.json` (`fallback_command`):
       - **Loop guard**: resolve the executable path of `fallback_command`; if it is empty, missing on disk, or resolves to `pjpd-open.exe` (same canonical path or filename `pjpd-open.exe`), DO NOT spawn it.
       - If valid → spawn the fallback executable detached with the target file path.
       - If missing/invalid/self-pointing → invoke Windows `SHOpenWithDialog` for the target file path so the user can pick an app (including `pJPD`, which is registered in `.json\OpenWithProgids`).
- **Windows OpenWith & Context Menu Registration (`pjpd register` / `pjpd unregister`)**:
  - `pjpd register` (default):
    - Registers `.pjpdjson` → `pJPD.Diagram` (`pjpd-app.exe "%1"`).
    - Registers `HKCU\Software\Classes\Applications\pjpd-app.exe` (`FriendlyAppName = "pJPD"`, `SupportedTypes` with `.pjpdjson` and `.json`, `shell\open\command`).
    - Adds `pJPD.Diagram` to `HKCU\Software\Classes\.json\OpenWithProgids` so `pJPD` appears in Windows' `.json` "Open With" picker.
    - Adds `HKCU\Software\Classes\SystemFileAssociations\.json\shell\OpenWithPJPD` ("Open with pJPD" right-click context menu for `.json`).
    - Registers `pjpd-app` under `HKCU\Software\RegisteredApplications` / `Capabilities`.
  - `pjpd register --json-dispatcher`:
    - Performs all of the above, PLUS:
    - Queries the current `.json` open command via `AssocQueryStringW` (only saving it into `%APPDATA%\pjpd\dispatcher.json` if it does not already point to `pjpd-open.exe` and no custom fallback is set, unless `--fallback <cmd>` is explicitly given).
    - Registers `pJPD.JsonDispatcher` (`pjpd-open.exe "%1"`), `Applications\pjpd-open.exe`, `.json\OpenWithProgids\pJPD.JsonDispatcher`, and `RegisteredApplications` capabilities for `pjpd-open`.
    - Prints clear instructions (and optionally opens Windows Default Apps settings with `--open-settings`) so the user can select `pJPD JSON Dispatcher` once for `.json`.
  - `pjpd register --dry-run`: prints all planned HKCU registry entries without writing anything.
  - `pjpd unregister`: cleanly removes only the pJPD-owned registry keys/values and notifies the Windows shell (`SHChangeNotify(SHCNE_ASSOCCHANGED, ...)`).
  - `pjpd status`: inspects current registration state, resolved `pjpd-app.exe` / `pjpd-open.exe` paths, and `dispatcher.json` fallback status.

### 2. Dynamic Read-Only `examples/*.pjpdjson` Loading

- Root `examples/*.json` remains the sole source of truth for sample diagrams.
- At `pjpd-app` build time (`build.rs`), each `examples/<name>.json` is copied verbatim into `app/resources/examples/<name>.pjpdjson`.
- Tauri bundles `app/resources/examples/*.pjpdjson` as external files under `<install_dir>/examples/` (`bundle.resources`).
- At runtime, `pjpd-app` locates the examples directory in order:
  1. Tauri resource dir's `examples/` subdirectory (installed app)
  2. `<exe_dir>/examples/` (portable layout)
  3. `<repo_root>/examples/` when running in dev (`CARGO_MANIFEST_DIR` fallback, accepting `.pjpdjson` or `.json`)
- Tauri commands:
  - `list_examples() -> Vec<ExampleMeta>` (`{ id, title, path }`, sorted deterministically by `id`, reading `.pjpdjson` files).
  - `load_example(id) -> LoadedDiagram` (validates `id` has no path separators / `..`, reads UTF-8 JSON, always returns `read_only: true`).
- If a user opens a file from File Explorer whose canonical path is inside the examples directory (or whose OS file permissions are read-only), `read_diagram_file` / `get_initial_file` also sets `read_only: true`.

### 3. Minimal Desktop Bridge in `index.html`

- Guarded strictly by `const DESKTOP = (typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) ? window.__TAURI__ : null;`.
- When `DESKTOP` is `null` (all browser / GitHub Pages / `file://` / `scripts/test.sh` runs): zero code executes, zero UI elements change, zero network behavior changes.
- When `DESKTOP` is active:
  - **Startup**: invokes `get_initial_file` and `list_examples`. If an initial file is returned, opens it via `loadDocument(parsed, { mode: 'new', restoreSaved: false })` and tracks `{ path, readOnly, dirty: false }`.
  - **Samples**: updates the sample selector with dynamically discovered examples; `loadSample(id)` calls `invoke('load_example', { id })` and marks `{ path: null, readOnly: true, exampleId: id }`.
  - **Toolbar & Shortcuts**:
    - Shows compact desktop-only **Open** (`Ctrl+O`) and **Save** (`Ctrl+S`) controls plus a subtle read-only badge when `readOnly` is true (using existing `I18N` EN/JA strings).
    - `Ctrl+S`: if `path && !readOnly`, calls `invoke('save_diagram_file', { path, content: prettyJson(exportData()) })` (atomic write via temp file + replace, UTF-8 without BOM), resets `dirty = false`, updates window title. If `!path || readOnly`, automatically invokes `save_file_dialog` (Save As, default extension `.pjpdjson`).
    - `Ctrl+Shift+S`: always invokes `save_file_dialog` (Save As).
    - `Ctrl+O`: invokes `open_file_dialog` (filters: `.pjpdjson`, `.pjpd.json`, `.json`), opens selected file.
    - Native window drag-and-drop (`tauri://drag-drop`): calls `invoke('read_diagram_file', { path })` for the dropped file so its local path is preserved for `Ctrl+S`.
  - **Window Title**: updates native window title via `set_window_title` (`[* ]<filename or title> [Read-Only] — pJPD`).

## Builder Decisions

To keep implementation deterministic without additional back-and-forth, the following builder details are settled here:

1. **Three-binary split (`pjpd-app`, `pjpd-open`, `pjpd`)**: Keeping CLI registration/status in a console-subsystem binary (`pjpd.exe`) avoids PowerShell/cmd async stdout issues inherent to Windows GUI-subsystem binaries while keeping `pjpd-app.exe` and `pjpd-open.exe` completely free of console flashes.
2. **Bounded 16 KiB content inspection in `pjpd-open`**: Reading up to 16 KiB and extracting the `"editor"` field (either via full `serde_json` parse if the entire file fits within 16 KiB, or a lightweight top-level JSON scanner on the 16 KiB prefix that locates `"editor"` and parses only its `{ ... }` value) ensures instant classification even on very large `*.json` files while supporting formatted or minified pJPD JSON where `"editor"` is placed at the top (matching pJPD's `"editor"`-first export contract).
3. **Atomic save in `pjpd-app`**: Writing to `<file>.pjpd.tmp` in the same directory and replacing `<file>` prevents partial/corrupted files on crash (falling back gracefully if cross-device or permission edge cases occur).
4. **No frontend npm packages**: Using `withGlobalTauri: true` and handling file open/save dialogs inside Rust Tauri commands (`tauri-plugin-dialog`) eliminates `package.json` / `node_modules` completely.
5. **CI structure**: Run `cargo test -p pjpd-core` on `ubuntu-latest` (cross-platform verification) and add a `windows-latest` job for full `cargo fmt --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, and `cargo build --release --workspace`.
6. **App icon**: Generate clean geometric pJPD icons (PNG/ICO) via a small deterministic script or Rust generator so `tauri-build` compiles cleanly with a recognizable Windows Explorer icon for `.pjpdjson` files.
