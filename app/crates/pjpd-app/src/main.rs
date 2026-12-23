#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod external_link;

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use pjpd_core::examples::{
    canonical_example_id, discover_examples_dir, is_path_inside_dir, list_examples_in_dir,
    load_example_localized_from_dir, ExampleMeta,
};
use serde::Serialize;
use tauri::webview::{NewWindowResponse, WebviewWindowBuilder};
use tauri::{AppHandle, Manager, State, Window};
use tauri_plugin_dialog::DialogExt;

static TMP_COUNTER: AtomicU64 = AtomicU64::new(1);

struct AppState {
    initial_file: Option<PathBuf>,
    examples_dir: Option<PathBuf>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadedDiagram {
    path: Option<String>,
    content: String,
    read_only: bool,
    example_id: Option<String>,
}

fn read_diagram_from_disk(
    path: &Path,
    examples_dir: Option<&Path>,
) -> Result<LoadedDiagram, String> {
    let raw =
        fs::read_to_string(path).map_err(|e| format!("failed to read {}: {e}", path.display()))?;
    let content = raw.strip_prefix('\u{feff}').unwrap_or(&raw).to_string();

    let in_examples = examples_dir
        .map(|dir| is_path_inside_dir(path, dir))
        .unwrap_or(false);
    let os_readonly = fs::metadata(path)
        .map(|m| m.permissions().readonly())
        .unwrap_or(false);

    Ok(LoadedDiagram {
        path: Some(path.to_string_lossy().into_owned()),
        content,
        read_only: in_examples || os_readonly,
        example_id: None,
    })
}

fn atomic_write_utf8(path: &Path, content: &str) -> Result<(), String> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("diagram.pjpdjson");
    let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_path = parent.join(format!(
        ".{file_name}.pjpd.tmp.{}.{seq}",
        std::process::id()
    ));

    let write_res = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp_path)?;
        f.write_all(content.as_bytes())?;
        let _ = f.sync_all();
        Ok(())
    })();

    if let Err(e) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("failed to write temporary file: {e}"));
    }

    if let Err(e) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(format!("failed to replace {}: {e}", path.display()));
    }

    Ok(())
}

fn ensure_writable_target(path: &Path, examples_dir: Option<&Path>) -> Result<(), String> {
    if let Some(dir) = examples_dir {
        if is_path_inside_dir(path, dir) {
            return Err(
                "bundled example files are read-only; please use Save As to save a copy"
                    .to_string(),
            );
        }
    }
    Ok(())
}

#[tauri::command]
fn get_initial_file(state: State<'_, AppState>) -> Result<Option<LoadedDiagram>, String> {
    let Some(ref path) = state.initial_file else {
        return Ok(None);
    };
    read_diagram_from_disk(path, state.examples_dir.as_deref()).map(Some)
}

#[tauri::command]
fn read_diagram_file(path: String, state: State<'_, AppState>) -> Result<LoadedDiagram, String> {
    read_diagram_from_disk(Path::new(&path), state.examples_dir.as_deref())
}

#[tauri::command]
fn save_diagram_file(
    path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let target = PathBuf::from(&path);
    ensure_writable_target(&target, state.examples_dir.as_deref())?;
    atomic_write_utf8(&target, &content)
}

#[tauri::command]
async fn open_file_dialog(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<LoadedDiagram>, String> {
    let examples_dir = state.examples_dir.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .add_filter("pJPD Diagrams", &["pjpdjson", "json"])
            .add_filter("All Files", &["*"])
            .blocking_pick_file()
    })
    .await
    .map_err(|e| format!("file dialog task failed: {e}"))?;

    let Some(fp) = picked else {
        return Ok(None);
    };
    let path = fp
        .into_path()
        .map_err(|e| format!("selected file is not a local path: {e}"))?;
    read_diagram_from_disk(&path, examples_dir.as_deref()).map(Some)
}

#[tauri::command]
async fn save_file_dialog(
    app: AppHandle,
    default_name: Option<String>,
    content: String,
    state: State<'_, AppState>,
) -> Result<Option<String>, String> {
    let examples_dir = state.examples_dir.clone();
    let suggested = default_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("diagram.pjpdjson")
        .to_string();

    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog()
            .file()
            .set_file_name(&suggested)
            .add_filter("pJPD Diagram (*.pjpdjson)", &["pjpdjson"])
            .add_filter("JSON (*.json)", &["json"])
            .blocking_save_file()
    })
    .await
    .map_err(|e| format!("save dialog task failed: {e}"))?;

    let Some(fp) = picked else {
        return Ok(None);
    };
    let path = fp
        .into_path()
        .map_err(|e| format!("selected destination is not a local path: {e}"))?;
    ensure_writable_target(&path, examples_dir.as_deref())?;
    atomic_write_utf8(&path, &content)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn list_examples(state: State<'_, AppState>) -> Result<Vec<ExampleMeta>, String> {
    let Some(ref dir) = state.examples_dir else {
        return Ok(Vec::new());
    };
    list_examples_in_dir(dir).map_err(|e| format!("failed to list examples: {e}"))
}

#[tauri::command]
fn load_example(
    id: String,
    lang: Option<String>,
    state: State<'_, AppState>,
) -> Result<LoadedDiagram, String> {
    let dir = state
        .examples_dir
        .as_deref()
        .ok_or_else(|| "examples directory is not available".to_string())?;
    let canonical_id = canonical_example_id(&id).to_string();
    let (_path, content) = load_example_localized_from_dir(dir, &id, lang.as_deref())
        .map_err(|e| format!("failed to load example {id}: {e}"))?;
    Ok(LoadedDiagram {
        path: None,
        content,
        read_only: true,
        example_id: Some(canonical_id),
    })
}

#[tauri::command]
fn set_window_title(window: Window, title: String) -> Result<(), String> {
    window
        .set_title(&title)
        .map_err(|e| format!("failed to set window title: {e}"))
}

fn parse_initial_file_arg() -> Option<PathBuf> {
    for arg in std::env::args_os().skip(1) {
        let s = arg.to_string_lossy();
        if s.starts_with('-') {
            continue;
        }
        let p = PathBuf::from(arg);
        if p.exists() {
            return Some(p);
        }
        return Some(p);
    }
    None
}

fn resolve_examples_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(res_dir) = app.path().resource_dir() {
        candidates.push(res_dir.join("examples"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            candidates.push(exe_dir.join("examples"));
            candidates.push(exe_dir.join("resources").join("examples"));
        }
    }
    // Development fallback: staged app/resources/examples and repository root examples/.
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    if let Some(app_dir) = manifest_dir.parent().and_then(Path::parent) {
        candidates.push(app_dir.join("resources").join("examples"));
        if let Some(repo_root) = app_dir.parent() {
            candidates.push(repo_root.join("examples"));
        }
    }
    discover_examples_dir(&candidates)
}

/// Creates the window that `tauri.conf.json` describes (`"create": false` there keeps Tauri from doing it).
///
/// Building it here allows a new-window handler, without which the webview drops every `target="_blank"` link. Call it
/// only after `AppState` is managed: the page invokes commands as soon as it loads.
fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .ok_or(tauri::Error::WindowNotFound)?;
    WebviewWindowBuilder::from_config(app, config)?
        .on_new_window(|url, _features| {
            external_link::open_external(&url);
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

fn main() {
    let initial_file = parse_initial_file_arg();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(move |app| {
            let examples_dir = resolve_examples_dir(app.handle());
            app.manage(AppState {
                initial_file: initial_file.clone(),
                examples_dir,
            });
            create_main_window(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_initial_file,
            read_diagram_file,
            save_diagram_file,
            open_file_dialog,
            save_file_dialog,
            list_examples,
            load_example,
            set_window_title,
        ])
        .run(tauri::generate_context!())
        .expect("error while running pJPD desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn atomic_write_and_examples_readonly_guard() {
        let dir = std::env::temp_dir().join(format!(
            "pjpd_app_test_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let examples_dir = dir.join("examples");
        fs::create_dir_all(&examples_dir).unwrap();

        let ex_file = examples_dir.join("webapp.pjpdjson");
        fs::write(&ex_file, r#"{"id":"ex","nodes":[]}"#).unwrap();

        // Reading a file inside examples_dir always marks it read_only = true.
        let loaded_ex = read_diagram_from_disk(&ex_file, Some(&examples_dir)).unwrap();
        assert!(loaded_ex.read_only);
        assert!(ensure_writable_target(&ex_file, Some(&examples_dir)).is_err());

        // Reading and atomically saving a regular user file works and replaces content.
        let user_file = dir.join("diagram.pjpdjson");
        atomic_write_utf8(&user_file, "{\"id\":\"v1\"}\n").unwrap();
        let loaded_user = read_diagram_from_disk(&user_file, Some(&examples_dir)).unwrap();
        assert!(!loaded_user.read_only);
        assert_eq!(loaded_user.content, "{\"id\":\"v1\"}\n");

        atomic_write_utf8(&user_file, "{\"id\":\"v2\"}\n").unwrap();
        let reloaded = read_diagram_from_disk(&user_file, Some(&examples_dir)).unwrap();
        assert_eq!(reloaded.content, "{\"id\":\"v2\"}\n");

        let _ = fs::remove_dir_all(&dir);
    }
}
