//! Opens links that leave the app in the operating system's default application.
//!
//! The webview only reports a new-window request (`target="_blank"`, `window.open`). The URL can come from a diagram
//! that somebody else wrote, so it is untrusted: only a few schemes are let through, and no shell ever parses it.

use tauri::Url;

/// Returns the address to hand to the operating system, or `None` when the link must not be opened.
///
/// Only `http`, `https` and `mailto` pass; `file:`, `javascript:`, `data:`, custom protocols and so on do not.
pub fn openable_url(url: &Url) -> Option<String> {
    match url.scheme() {
        "http" | "https" => Some(url.as_str().to_string()),
        // `Url` keeps quotes and spaces in a mailto path as they are. Windows pastes the address into the command line
        // registered by the mail app, where a quote would end the argument and start another one.
        "mailto" => Some(escape_unsafe(url.as_str())),
        _ => None,
    }
}

fn escape_unsafe(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '"' | '\'' | ' ' | '<' | '>' | '\\' | '^' | '`' | '{' | '|' | '}' => {
                out.push_str(&format!("%{:02X}", c as u32));
            }
            _ => out.push(c),
        }
    }
    out
}

/// Opens `url` in the default application when its scheme is allowed, and drops it otherwise.
///
/// Returns at once: the operating system is called from a separate thread, so a slow handler cannot freeze the window.
pub fn open_external(url: &Url) {
    let Some(address) = openable_url(url) else {
        eprintln!("pjpd-app: ignored a link with the scheme {}", url.scheme());
        return;
    };
    std::thread::spawn(move || {
        if let Err(e) = open_with_os(&address) {
            eprintln!("pjpd-app: failed to open a link: {e}");
        }
    });
}

#[cfg(windows)]
fn open_with_os(address: &str) -> std::io::Result<()> {
    use windows_sys::Win32::System::Com::{
        CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
    };
    use windows_sys::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOASYNC, SHELLEXECUTEINFOW};
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let verb: Vec<u16> = "open\0".encode_utf16().collect();
    let file: Vec<u16> = address.encode_utf16().chain(Some(0)).collect();

    // SAFETY: `verb` and `file` are NUL-terminated and outlive the call, the other fields may be zero, and COM is
    // uninitialized only when this thread initialized it.
    unsafe {
        let com = CoInitializeEx(
            std::ptr::null(),
            (COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) as u32,
        );
        let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
        // This thread ends right after the call, so the call must not leave work behind on it.
        info.fMask = SEE_MASK_NOASYNC;
        info.lpVerb = verb.as_ptr();
        info.lpFile = file.as_ptr();
        info.nShow = SW_SHOWNORMAL;
        let result = if ShellExecuteExW(&mut info) != 0 {
            Ok(())
        } else {
            Err(std::io::Error::last_os_error())
        };
        if com >= 0 {
            CoUninitialize();
        }
        result
    }
}

#[cfg(not(windows))]
fn open_with_os(address: &str) -> std::io::Result<()> {
    let opener = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    let status = std::process::Command::new(opener).arg(address).status()?;
    if status.success() {
        Ok(())
    } else {
        Err(std::io::Error::other(format!("{opener}: {status}")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn openable(s: &str) -> Option<String> {
        openable_url(&Url::parse(s).unwrap())
    }

    #[test]
    fn web_and_mail_links_are_opened() {
        for s in [
            "https://github.com/pollenjp/pjpd",
            "http://example.com/a?b=c&d=%20e#f",
            "mailto:someone@example.com?subject=Hello%20there&body=a",
        ] {
            assert_eq!(openable(s).as_deref(), Some(s));
        }
        assert_eq!(
            openable("HTTPS://EXAMPLE.COM/").as_deref(),
            Some("https://example.com/")
        );
    }

    #[test]
    fn other_schemes_are_dropped() {
        for s in [
            "file:///C:/Windows/System32/calc.exe",
            "file://server.example/share/tool.exe",
            "javascript:alert(1)",
            "data:text/html,<b>x</b>",
            "blob:https://example.com/0",
            "about:blank",
            "ftp://example.com/",
            "tauri://localhost/",
            "ms-settings:defaultapps",
            "vscode://file/c:/a.txt",
            "C:/Windows/System32/calc.exe",
        ] {
            assert_eq!(openable(s), None, "{s}");
        }
    }

    #[test]
    fn opened_addresses_hold_no_quotes_or_spaces() {
        for s in [
            "https://example.com/a\" --flag \"b?c=\" d#\" e",
            "mailto:a@example.com\" --flag \"b",
            "mailto:a@example.com?subject=\" /x \"b#\" c",
        ] {
            let out = openable(s).unwrap();
            assert!(!out.contains(['"', ' ']), "{out}");
        }
        assert_eq!(
            openable("mailto:a@example.com\" --flag").as_deref(),
            Some("mailto:a@example.com%22%20--flag")
        );
    }
}
