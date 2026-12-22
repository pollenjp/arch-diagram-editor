# pJPD Windows Release Packaging and Per-User MSI Installer Design

## Goal

Provide reproducible, verifiable GitHub Release assets for the pJPD Windows desktop app (`pjpd-app.exe`, `pjpd-open.exe`, `pjpd.exe`, and dynamic read-only `examples/*.pjpdjson`) in two 1:1 formats:

1. **Portable ZIP**: `pjpd-windows-x86_64.zip` (+ `.sha256`)
2. **Per-User Windows Installer (MSI)**: `pjpd-windows-x86_64.msi` (+ `.sha256`), requiring no Administrator privileges (no UAC prompt)

Both packages install the exact same directory tree so portable/automated tooling (such as hash-pinned dotfile installers or Smart App Control fallback setups) and interactive Windows users share an identical layout.

## Distribution Layout (1:1 Between ZIP and MSI)

Installed directory (default `%LOCALAPPDATA%\Programs\pJPD` for MSI; root folder `pjpd-windows-x86_64/` inside the ZIP):

```text
pjpd-app.exe
pjpd-open.exe
pjpd.exe
README.md
README.ja.md
LICENSE
examples/
  <all root examples/*.json converted to *.pjpdjson>
```

- `examples/*.pjpdjson` are staged dynamically from root `examples/*.json` during build/packaging so future examples are picked up automatically without manually editing installer manifests.
- Every release asset gets a companion `<asset>.sha256` file in standard `sha256sum` format (`<64-char-lowercase-hex>  <filename>\n`, ASCII, LF line ending).

## Per-User MSI Design (`installer/windows/pjpd.wxs`)

Built with WiX Toolset v3 (`candle.exe` + `light.exe`, preinstalled on GitHub Actions `windows-2025` runners; extensions `-ext WixUIExtension -ext WixUtilExtension`, suppressing only `ICE91` which is expected for strictly per-user `LocalAppDataFolder` installs).

- **Scope & Upgrade**:
  - `InstallScope="perUser"` (no `ALLUSERS` property; strictly per-user, no UAC).
  - Stable `UpgradeCode` GUID, `Product Id="*"`, `MajorUpgrade Schedule="afterInstallInitialize"`.
  - Remember Property Pattern (`REMEMBERED_INSTALLFOLDER` stored under `HKCU\Software\pollenjp\pJPD\InstallDir`) so upgrades, repairs, modifications, and uninstalls preserve a customized `INSTALLFOLDER` while honoring explicit command-line `INSTALLFOLDER=...`.
  - `ARPPRODUCTICON` set to `app/crates/pjpd-app/icons/icon.ico`, `ARPURLINFOABOUT` and `ARPHELPLINK` pointing to `https://github.com/pollenjp/pjpd`.
  - UI: `WixUI_FeatureTree` with MIT license RTF (`installer/windows/LICENSE.rtf`) so users can review and toggle optional features interactively.
- **Features (`INSTALLLEVEL="100"`)**:
  - `Core` (`Level="1"`, `Absent="disallow"`, `ConfigurableDirectory="INSTALLFOLDER"`): installs all binaries, `examples/*.pjpdjson` (from a WiX fragment generated dynamically by `windows-msi.ps1`), `README.md`, `README.ja.md`, and `LICENSE`; registers `.pjpdjson` association, `.json` `OpenWithProgids` / `SupportedTypes`, and `.json` context menu via `pjpd.exe register`.
  - `JsonDispatcher` (`Level="1"` — **enabled by default**): registers `pjpd-open.exe` as the optional `.json` dispatcher and safely captures any pre-existing `.json` default handler into `%APPDATA%\pjpd\dispatcher.json` via `pjpd.exe register --json-dispatcher`. Users can uncheck this feature during custom installation or disable it via `ADDLOCAL` on silent installs.
  - `PathExe` (`Level="1"` — enabled by default): adds `[INSTALLFOLDER]` to the user's `PATH` environment variable (`Permanent="no"`, `System="no"`).
  - `StartMenuShortcut` (`Level="1"` — enabled by default): creates a Start Menu shortcut (`pJPD`) launching `[INSTALLFOLDER]pjpd-app.exe`.
  - `DesktopShortcut` (`Level="1000"` — opt-in): creates a Desktop shortcut launching `[INSTALLFOLDER]pjpd-app.exe`.
- **Feature State Tracking**:
  - Each feature component writes an integer flag (`1`) under `HKCU\Software\pollenjp\pJPD` (`Core`, `JsonDispatcher`, `PathExe`, `StartMenuShortcut`, `DesktopShortcut`) as its `KeyPath="yes"` per-user registry key, allowing external verification tools to inspect installed features cleanly.
- **Registration & Uninstallation Custom Actions**:
  - Uses `WixQuietExec64` (`WixUtilExtension`) so no console window flashes during installation or removal:
    - When installing with `JsonDispatcher` enabled (`&JsonDispatcher=3`): executes `"[INSTALLFOLDER]pjpd.exe" register --json-dispatcher` (deferred, after `InstallFiles`).
    - When installing without `JsonDispatcher` (`&Core=3 AND NOT (&JsonDispatcher=3)`): executes `"[INSTALLFOLDER]pjpd.exe" register` (deferred, after `InstallFiles`).
    - When completely uninstalling (`REMOVE="ALL" AND NOT UPGRADINGPRODUCTCODE`): executes `"[INSTALLFOLDER]pjpd.exe" unregister` (deferred, before `RemoveFiles`, `Return="ignore"` so uninstallation never blocks if files were already removed).
  - Note: Because Windows 10/11 hash-protects `.json` `UserChoice`, installing with `JsonDispatcher` registers `pJPD JSON Dispatcher` and captures the fallback command; choosing it as the `.json` default in Windows Default Apps remains an explicit one-time user action (documented clearly in README).

## Scripts and CI Verification

1. **`.github/scripts/windows-dist.ps1`**:
   - Stages binaries (`pjpd-app.exe`, `pjpd-open.exe`, `pjpd.exe`), `examples/*.pjpdjson`, `README.md`, `README.ja.md`, and `LICENSE`.
   - Verifies `pjpd.exe --version` matches `[workspace.package] version` in `app/Cargo.toml`.
   - Builds `pjpd-windows-x86_64.zip` with base directory `pjpd-windows-x86_64/`, verifies exact archive entries (no unexpected or missing files), and writes `pjpd-windows-x86_64.zip.sha256`.
2. **`.github/scripts/windows-msi.ps1`**:
   - Stages the exact same files as `windows-dist.ps1`, verifies `pjpd.exe --version`, dynamically generates a temporary `examples.wxs` fragment containing all `examples/*.pjpdjson` components with deterministic GUIDs (`Guid="*"` with per-user registry keypath or single component per-user keypath under `EXAMPLESDIR`), compiles with `candle.exe` and links with `light.exe`.
   - Verifies built MSI properties via `msi.dll` (`ProductVersion`, `ProductName == "pJPD"`, `ALLUSERS` absent, `ARPPRODUCTICON`, and `JsonDispatcher` feature level `1`), and writes `pjpd-windows-x86_64.msi.sha256`.
3. **`.github/scripts/release-notes.sh`**:
   - Verifies `app/Cargo.toml` `[workspace.package] version` matches `app/crates/pjpd-app/tauri.conf.json` `version`.
   - When given a `<tag>` argument, validates it matches `v<version>` or `v<version>-<pre-release>` (e.g. `v0.1.0-rc.1`).
   - Extracts the `## <version> — <date>` section from `CHANGELOG.md`, unwraps hard-wrapped prose lines for GitHub Releases rendering, and appends an `## Assets` summary describing both the MSI and ZIP packages and `.sha256` verification.
4. **CI Integration (`.github/workflows/ci.yml`)**:
   - Linux job runs `shellcheck -x scripts/*.sh .github/scripts/*.sh` and `bash .github/scripts/release-notes.sh` on every PR so version/changelog mismatches fail before tagging.
   - Windows job runs on `windows-2025` (where WiX Toolset v3.14 is preinstalled) and executes both `windows-dist.ps1` and `windows-msi.ps1` on every PR so packaging regressions are caught immediately.

## Release Workflow (`.github/workflows/release.yml`)

- Trigger: `on: push: tags: ["v*"]`.
- Top-level `permissions: contents: read`.
- All external actions pinned to full 40-character commit SHAs.
- Job `windows` (`windows-2025`): `checkout`, `cargo test --locked --manifest-path app/Cargo.toml --workspace`, `cargo build --locked --manifest-path app/Cargo.toml --release --workspace`, `windows-dist.ps1`, `windows-msi.ps1`, `upload-artifact`.
- Job `release` (`ubuntu-24.04`, `needs: [windows]`, `permissions: contents: write`): `checkout`, `download-artifact`, `bash .github/scripts/release-notes.sh "${GITHUB_REF_NAME}"`, `gh release create "${GITHUB_REF_NAME}" dist/* --repo "${GITHUB_REPOSITORY}" --draft --verify-tag --title "${GITHUB_REF_NAME}" --notes-file ...`.
- Releases are always created as **drafts**; the maintainer verifies assets and SHA-256 digests (testing once with an `-rc.1` tag before the first final `v0.1.0` tag) and then publishes.

## Documentation & Changelog

- `CHANGELOG.md`: Keep `## Unreleased` at top and add `## 0.1.0 — 2026-12-22` capturing the initial release including the Tauri v2 desktop app, Windows File Explorer integration, and Windows MSI/ZIP distribution.
- `README.md` & `README.ja.md`: Keep both languages in sync with download instructions from GitHub Releases (MSI and portable ZIP), PowerShell SHA-256 verification (`Get-FileHash`), MSI feature notes (including default-on `JsonDispatcher` and the one-time Windows Default Apps step for `.json`), and uninstallation notes.
