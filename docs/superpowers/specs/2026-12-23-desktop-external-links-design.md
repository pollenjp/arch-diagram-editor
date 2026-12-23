# pJPD Desktop App: Open External Links in the Default Browser

## Goal

In `pjpd-app`, a click on a link that leaves the app (the GitHub icon, the links in the dialogs, the links in node and edge descriptions) opens the address in the operating system's default application. The app opens no window of its own for it and stays on its page.

## Cause

All of these links use `target="_blank"`, which WebView2 reports as a new-window request. Without a handler for it, `wry` marks the request as handled and opens nothing. `pjpd-app` registered no handler, and Tauri created its window from `tauri.conf.json`, which has no way to attach one.

## Design

- **Window creation**: the `main` window in `tauri.conf.json` gets `"create": false`. The `setup` hook builds it with `WebviewWindowBuilder::from_config(...)`, so that size, title, `dragDropEnabled` and the label that the capability refers to still come from the config. `AppState` is managed first, because the page invokes commands as soon as it loads.
- **Handler**: `on_new_window` passes the URL to `external_link::open_external()` and always returns `NewWindowResponse::Deny`.
- **Allowed schemes**: `http`, `https` and `mailto`. Everything else (`file:`, `javascript:`, `data:`, custom protocols, …) is dropped. A diagram can come from somebody else, so its links are untrusted input. The decision is a pure function (`openable_url()`) with unit tests.
- **Quoting**: `Url` percent-encodes quotes and spaces in `http(s)` addresses but keeps them in a `mailto` path. Windows pastes the address into the command line that the mail app registered, so `openable_url()` percent-encodes them in `mailto` addresses.
- **Opening**: `ShellExecuteExW` on Windows, `open` on macOS and `xdg-open` elsewhere, each with the address as one argument and without a shell. The call runs on its own thread, so a slow handler does not freeze the window.
- **`index.html` is unchanged**, and so are browsers, GitHub Pages and `file://`.

## Alternatives Considered

- **`tauri-plugin-opener`** (Rust API only): does the same but adds a plugin and its dependencies. `windows-sys` is already in the workspace and in `Cargo.lock`, and the code needed is small.
- **`onNewWindow` in `tauri.conf.json`**: can only allow or deny a window inside the app, not hand the URL to the system.
- **Calling a Tauri command from `index.html`**: needs changes in the shared page and does not reach links inside the sandboxed description frame.

## Known Limit

WebView2 also reports `window.open()` calls made without a click, and `wry` does not pass on whether there was one. A description script, which runs only after the viewer presses **Run scripts**, can therefore open allowed addresses without a click.

## Steps

1. Add `app/crates/pjpd-app/src/external_link.rs` with its unit tests, and the `windows-sys` features it needs.
2. Set `"create": false` and build the window in `setup` with the handler.
3. Add an entry to `CHANGELOG.md`.
4. Run the Rust checks of `AGENTS.md`, then press the GitHub icon and a link in a description in the built app with real input events: the default browser gets the address, no second app window appears, the page does not move, and the initial file and the samples still load.
