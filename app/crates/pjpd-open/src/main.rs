#![cfg_attr(windows, windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

use pjpd_core::classify::classify_path;
use pjpd_core::config::{default_config_path, load_config, resolve_fallback};
use pjpd_core::win_exec::substitute_target;

fn main() -> ExitCode {
    let Some(arg) = std::env::args_os().nth(1) else {
        return ExitCode::SUCCESS;
    };
    let target = PathBuf::from(arg);

    let self_exe = std::env::current_exe().ok();
    let cfg = default_config_path()
        .map(|p| load_config(&p))
        .unwrap_or_default();

    let kind = classify_path(&target, cfg.check_content);
    if kind.is_pjpd() {
        let app_exe = resolve_sibling_app(self_exe.as_deref());
        if Command::new(&app_exe).arg(&target).spawn().is_ok() {
            return ExitCode::SUCCESS;
        }
        show_open_with_dialog(&target);
        return ExitCode::SUCCESS;
    }

    if let Some(tpl) = resolve_fallback(&cfg, self_exe.as_deref(), |p| p.is_file()) {
        let args = substitute_target(&tpl, &target);
        if Command::new(&tpl.executable).args(&args).spawn().is_ok() {
            return ExitCode::SUCCESS;
        }
    }

    show_open_with_dialog(&target);
    ExitCode::SUCCESS
}

fn resolve_sibling_app(self_exe: Option<&Path>) -> PathBuf {
    #[cfg(windows)]
    let bin = "pjpd-app.exe";
    #[cfg(not(windows))]
    let bin = "pjpd-app";

    if let Some(dir) = self_exe.and_then(Path::parent) {
        let sibling = dir.join(bin);
        if sibling.is_file() {
            return sibling;
        }
    }
    PathBuf::from(bin)
}

#[cfg(windows)]
fn show_open_with_dialog(target: &Path) {
    use std::os::windows::ffi::OsStrExt;
    use std::ptr;

    use windows_sys::Win32::UI::Shell::{
        SHOpenWithDialog, OAIF_ALLOW_REGISTRATION, OAIF_EXEC, OPENASINFO,
    };

    let wide_file: Vec<u16> = target
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();

    let info = OPENASINFO {
        pcszFile: wide_file.as_ptr(),
        pcszClass: ptr::null(),
        oaifInFlags: OAIF_ALLOW_REGISTRATION | OAIF_EXEC,
    };

    // SAFETY: `wide_file` outlives the `SHOpenWithDialog` call and is NUL-terminated.
    unsafe {
        let _ = SHOpenWithDialog(ptr::null_mut(), &info);
    }
}

#[cfg(not(windows))]
fn show_open_with_dialog(_target: &Path) {}
