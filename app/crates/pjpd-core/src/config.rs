//! Dispatcher configuration (`%APPDATA%\pjpd\dispatcher.json`) and loop guard.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::win_exec::{parse_command_template, CommandTemplate};

/// Current schema version for `dispatcher.json`.
pub const DISPATCHER_CONFIG_VERSION: u32 = 1;

/// Configuration stored in `%APPDATA%\pjpd\dispatcher.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DispatcherConfig {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default = "default_check_content")]
    pub check_content: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fallback_command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub original_json_command: Option<String>,
}

fn default_schema_version() -> u32 {
    DISPATCHER_CONFIG_VERSION
}

fn default_check_content() -> bool {
    true
}

impl Default for DispatcherConfig {
    fn default() -> Self {
        Self {
            schema_version: DISPATCHER_CONFIG_VERSION,
            check_content: true,
            fallback_command: None,
            original_json_command: None,
        }
    }
}

/// Returns the default per-user path for `dispatcher.json`.
pub fn default_config_path() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("APPDATA")
            .map(|base| PathBuf::from(base).join("pjpd").join("dispatcher.json"))
    }
    #[cfg(not(windows))]
    {
        if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME") {
            return Some(PathBuf::from(xdg).join("pjpd").join("dispatcher.json"));
        }
        std::env::var_os("HOME").map(|h| {
            PathBuf::from(h)
                .join(".config")
                .join("pjpd")
                .join("dispatcher.json")
        })
    }
}

/// Loads `dispatcher.json`, returning defaults if missing or malformed.
pub fn load_config(path: &Path) -> DispatcherConfig {
    load_config_strict(path).unwrap_or_default()
}

/// Loads `dispatcher.json`, propagating I/O and parse errors.
pub fn load_config_strict(path: &Path) -> io::Result<DispatcherConfig> {
    let raw = fs::read_to_string(path)?;
    let trimmed = raw.strip_prefix('\u{feff}').unwrap_or(&raw);
    serde_json::from_str(trimmed).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))
}

/// Writes `dispatcher.json` (UTF-8 without BOM), creating parent directories as needed.
pub fn save_config(path: &Path, cfg: &DispatcherConfig) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut json = serde_json::to_string_pretty(cfg)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;
    json.push('\n');
    fs::write(path, json)
}

/// Extracts the final path segment treating both `/` and `\` as path separators
/// so Windows paths stored in config are handled identically on Linux and Windows.
pub fn portable_file_name(path: &Path) -> Option<&str> {
    let raw = path.to_str()?;
    let trimmed = raw.trim_end_matches(['/', '\\']);
    if trimmed.is_empty() {
        return None;
    }
    let last = trimmed.rsplit(['/', '\\']).next()?;
    if last.is_empty() || (last.len() == 2 && last.ends_with(':')) {
        return None;
    }
    Some(last)
}

/// Returns `true` if `candidate` appears to refer to `pjpd-open` itself,
/// preventing an infinite dispatcher spawn loop.
pub fn is_self_dispatcher(candidate: &Path, self_exe: Option<&Path>) -> bool {
    if let Some(file_name) = portable_file_name(candidate) {
        let lower = file_name.to_ascii_lowercase();
        if lower == "pjpd-open.exe" || lower == "pjpd-open" {
            return true;
        }
    }

    if let Some(me) = self_exe {
        if paths_match(candidate, me) {
            return true;
        }
    }
    false
}

/// Returns `true` if `candidate` is Windows' built-in `OpenWith.exe` picker stub
/// (returned by `AssocQueryStringW` when `.json` has no default editor assigned).
pub fn is_windows_open_with_stub(candidate: &Path) -> bool {
    portable_file_name(candidate)
        .map(|n| n.eq_ignore_ascii_case("openwith.exe"))
        .unwrap_or(false)
}

/// Returns `true` if a Windows shell command string resolves to `pjpd-open`.
pub fn command_targets_self(cmd: &str, self_exe: Option<&Path>) -> bool {
    let Some(tpl) = parse_command_template(cmd) else {
        return false;
    };
    is_self_dispatcher(Path::new(&tpl.executable), self_exe)
}

/// Returns `true` if a Windows shell command string is Windows' `OpenWith.exe` stub.
pub fn command_is_open_with_stub(cmd: &str) -> bool {
    let Some(tpl) = parse_command_template(cmd) else {
        return false;
    };
    is_windows_open_with_stub(Path::new(&tpl.executable))
}

/// Resolves a safe, non-self-referencing fallback command whose executable exists.
/// Returns `None` if no valid fallback is configured (caller should show Windows "Open With").
pub fn resolve_fallback<F>(
    cfg: &DispatcherConfig,
    self_exe: Option<&Path>,
    exists: F,
) -> Option<CommandTemplate>
where
    F: Fn(&Path) -> bool,
{
    let raw = cfg.fallback_command.as_deref()?.trim();
    if raw.is_empty() {
        return None;
    }
    let tpl = parse_command_template(raw)?;
    let exe_path = Path::new(&tpl.executable);
    if is_self_dispatcher(exe_path, self_exe) || is_windows_open_with_stub(exe_path) {
        return None;
    }
    if !exists(exe_path) {
        return None;
    }
    Some(tpl)
}

fn paths_match(a: &Path, b: &Path) -> bool {
    if let (Ok(ca), Ok(cb)) = (fs::canonicalize(a), fs::canonicalize(b)) {
        return ca == cb;
    }
    normalize_path_cmp(a) == normalize_path_cmp(b)
}

fn normalize_path_cmp(p: &Path) -> String {
    let s = p.to_string_lossy().replace('/', "\\");
    #[cfg(windows)]
    {
        s.to_ascii_lowercase()
    }
    #[cfg(not(windows))]
    {
        s
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn config_roundtrip_and_defaults() {
        let tmp = std::env::temp_dir().join(format!("pjpd_cfg_test_{}.json", std::process::id()));
        let cfg = DispatcherConfig {
            schema_version: 1,
            check_content: true,
            fallback_command: Some(r#""C:\Tools\Code.exe" "%1""#.to_string()),
            original_json_command: Some(r#""C:\Tools\Code.exe" "%1""#.to_string()),
        };
        save_config(&tmp, &cfg).unwrap();
        let loaded = load_config_strict(&tmp).unwrap();
        assert_eq!(loaded, cfg);
        let _ = fs::remove_file(&tmp);
    }

    #[test]
    fn loop_guard_rejects_self_dispatcher_by_name_and_path() {
        let cfg_by_name = DispatcherConfig {
            fallback_command: Some(r#""C:\Program Files\pJPD\PJPD-OPEN.EXE" "%1""#.to_string()),
            ..Default::default()
        };
        assert!(resolve_fallback(&cfg_by_name, None, |_| true).is_none());

        let renamed = PathBuf::from(r"C:\Custom\my-dispatcher.exe");
        let cfg_by_path = DispatcherConfig {
            fallback_command: Some(r#""C:\Custom\my-dispatcher.exe" "%1""#.to_string()),
            ..Default::default()
        };
        assert!(resolve_fallback(&cfg_by_path, Some(&renamed), |_| true).is_none());
    }

    #[test]
    fn detects_windows_open_with_stub() {
        assert!(command_is_open_with_stub(
            r#"C:\WINDOWS\system32\OpenWith.exe "%1""#
        ));
        assert!(command_is_open_with_stub(
            r#"/mnt/c/Windows/System32/OpenWith.exe "%1""#
        ));
        assert!(!command_is_open_with_stub(
            r#""C:\Program Files\VS Code\Code.exe" "%1""#
        ));
    }

    #[test]
    fn resolve_fallback_rejects_windows_open_with_stub() {
        let cfg = DispatcherConfig {
            fallback_command: Some(r#"C:\WINDOWS\system32\OpenWith.exe "%1""#.to_string()),
            ..Default::default()
        };
        assert!(resolve_fallback(&cfg, None, |_| true).is_none());
    }

    #[test]
    fn portable_file_name_handles_windows_and_posix_paths() {
        assert_eq!(
            portable_file_name(Path::new(r"C:\Program Files\pJPD\PJPD-OPEN.EXE")),
            Some("PJPD-OPEN.EXE")
        );
        assert_eq!(
            portable_file_name(Path::new("/usr/local/bin/pjpd-open")),
            Some("pjpd-open")
        );
        assert_eq!(portable_file_name(Path::new(r"C:\")), None);
        assert_eq!(portable_file_name(Path::new("/")), None);
        assert_eq!(portable_file_name(Path::new("")), None);
    }

    #[test]
    fn resolve_fallback_rejects_missing_and_accepts_valid() {
        let cfg = DispatcherConfig {
            fallback_command: Some(r#""C:\Windows\notepad.exe" "%1""#.to_string()),
            ..Default::default()
        };
        assert!(resolve_fallback(&cfg, None, |_| false).is_none());
        let resolved = resolve_fallback(&cfg, None, |_| true).unwrap();
        assert_eq!(resolved.executable, r"C:\Windows\notepad.exe");
        assert_eq!(resolved.args, vec!["%1"]);
    }
}
