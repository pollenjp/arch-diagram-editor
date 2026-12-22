//! Windows `HKCU` Registry store, `AssocQueryStringW`, and `SHChangeNotify` helpers.

use std::io;
use std::os::windows::ffi::OsStrExt;
use std::ptr;

use pjpd_core::registry::RegistryStore;
use windows_sys::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_MORE_DATA, ERROR_SUCCESS};
use windows_sys::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteTreeW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, KEY_WRITE,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows_sys::Win32::UI::Shell::{
    AssocQueryStringW, SHChangeNotify, ShellExecuteW, ASSOCF_NONE, ASSOCSTR_COMMAND,
    SHCNE_ASSOCCHANGED, SHCNF_IDLIST,
};
use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

/// Per-user `HKEY_CURRENT_USER` registry backend.
pub struct HkcuRegistryStore;

fn to_wide(s: &str) -> Vec<u16> {
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

fn win32_err(code: u32) -> io::Error {
    io::Error::from_raw_os_error(code as i32)
}

struct OwnedHkey(HKEY);

impl Drop for OwnedHkey {
    fn drop(&mut self) {
        if !self.0.is_null() {
            // SAFETY: `self.0` was opened by `RegCreateKeyExW` or `RegOpenKeyExW`.
            unsafe {
                RegCloseKey(self.0);
            }
        }
    }
}

impl RegistryStore for HkcuRegistryStore {
    fn set_sz(&mut self, subkey: &str, name: Option<&str>, value: &str) -> io::Result<()> {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        // SAFETY: `subkey_w` is NUL-terminated; `hkey` is initialized on `ERROR_SUCCESS`.
        let status = unsafe {
            RegCreateKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                ptr::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                ptr::null(),
                &mut hkey,
                ptr::null_mut(),
            )
        };
        if status != ERROR_SUCCESS {
            return Err(win32_err(status));
        }
        let _guard = OwnedHkey(hkey);

        let name_w = name.map(to_wide);
        let name_ptr = name_w.as_ref().map_or(ptr::null(), |v| v.as_ptr());
        let val_w = to_wide(value);
        let byte_len = (val_w.len() * std::mem::size_of::<u16>()) as u32;

        // SAFETY: `val_w` is NUL-terminated UTF-16 and `byte_len` matches its byte length.
        let set_status = unsafe {
            RegSetValueExW(
                hkey,
                name_ptr,
                0,
                REG_SZ,
                val_w.as_ptr().cast::<u8>(),
                byte_len,
            )
        };
        if set_status != ERROR_SUCCESS {
            return Err(win32_err(set_status));
        }
        Ok(())
    }

    fn get_sz(&self, subkey: &str, name: Option<&str>) -> io::Result<Option<String>> {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        // SAFETY: `subkey_w` is NUL-terminated.
        let status =
            unsafe { RegOpenKeyExW(HKEY_CURRENT_USER, subkey_w.as_ptr(), 0, KEY_READ, &mut hkey) };
        if status == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if status != ERROR_SUCCESS {
            return Err(win32_err(status));
        }
        let _guard = OwnedHkey(hkey);

        let name_w = name.map(to_wide);
        let name_ptr = name_w.as_ref().map_or(ptr::null(), |v| v.as_ptr());
        let mut reg_type = 0u32;
        let mut byte_len = 0u32;

        // SAFETY: Querying size with null data pointer is safe per Win32 API contract.
        let q1 = unsafe {
            RegQueryValueExW(
                hkey,
                name_ptr,
                ptr::null_mut(),
                &mut reg_type,
                ptr::null_mut(),
                &mut byte_len,
            )
        };
        if q1 == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if q1 != ERROR_SUCCESS && q1 != ERROR_MORE_DATA {
            return Err(win32_err(q1));
        }
        if byte_len == 0 {
            return Ok(Some(String::new()));
        }

        let u16_len = (byte_len as usize).div_ceil(2);
        let mut buf = vec![0u16; u16_len];
        let mut actual_len = (buf.len() * 2) as u32;
        // SAFETY: `buf` is sized to hold `actual_len` bytes.
        let q2 = unsafe {
            RegQueryValueExW(
                hkey,
                name_ptr,
                ptr::null_mut(),
                &mut reg_type,
                buf.as_mut_ptr().cast::<u8>(),
                &mut actual_len,
            )
        };
        if q2 != ERROR_SUCCESS {
            return Err(win32_err(q2));
        }
        let used_u16 = (actual_len as usize) / 2;
        let slice = &buf[..used_u16.min(buf.len())];
        let nul_pos = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
        Ok(Some(String::from_utf16_lossy(&slice[..nul_pos])))
    }

    fn delete_value(&mut self, subkey: &str, name: &str) -> io::Result<()> {
        let subkey_w = to_wide(subkey);
        let mut hkey: HKEY = ptr::null_mut();
        // SAFETY: `subkey_w` is NUL-terminated.
        let status = unsafe {
            RegOpenKeyExW(
                HKEY_CURRENT_USER,
                subkey_w.as_ptr(),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            )
        };
        if status == ERROR_FILE_NOT_FOUND {
            return Ok(());
        }
        if status != ERROR_SUCCESS {
            return Err(win32_err(status));
        }
        let _guard = OwnedHkey(hkey);

        let name_w = to_wide(name);
        // SAFETY: `name_w` is NUL-terminated.
        let del = unsafe { RegDeleteValueW(hkey, name_w.as_ptr()) };
        if del == ERROR_SUCCESS || del == ERROR_FILE_NOT_FOUND {
            Ok(())
        } else {
            Err(win32_err(del))
        }
    }

    fn delete_tree(&mut self, subkey: &str) -> io::Result<()> {
        let subkey_w = to_wide(subkey);
        // SAFETY: `subkey_w` is NUL-terminated.
        let status = unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, subkey_w.as_ptr()) };
        if status == ERROR_SUCCESS || status == ERROR_FILE_NOT_FOUND {
            Ok(())
        } else {
            Err(win32_err(status))
        }
    }
}

/// Queries the current Windows open command for `.json` via `AssocQueryStringW`.
pub fn query_json_open_command() -> Option<String> {
    let ext = to_wide(".json");
    let verb = to_wide("open");
    let mut len = 0u32;

    // SAFETY: Querying required length with null output buffer.
    let hr1 = unsafe {
        AssocQueryStringW(
            ASSOCF_NONE,
            ASSOCSTR_COMMAND,
            ext.as_ptr(),
            verb.as_ptr(),
            ptr::null_mut(),
            &mut len,
        )
    };
    // S_FALSE (1) or S_OK (0) with len > 0 indicates a valid length was returned.
    if hr1 < 0 || len == 0 {
        return None;
    }

    let mut buf = vec![0u16; len as usize];
    // SAFETY: `buf` has capacity `len` UTF-16 code units.
    let hr2 = unsafe {
        AssocQueryStringW(
            ASSOCF_NONE,
            ASSOCSTR_COMMAND,
            ext.as_ptr(),
            verb.as_ptr(),
            buf.as_mut_ptr(),
            &mut len,
        )
    };
    if hr2 < 0 {
        return None;
    }
    let nul_pos = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let s = String::from_utf16_lossy(&buf[..nul_pos]).trim().to_string();
    if s.is_empty() {
        None
    } else {
        Some(s)
    }
}

/// Notifies Windows Shell that file associations have changed.
pub fn notify_assoc_changed() {
    // SAFETY: Standard Win32 shell notification with null item pointers.
    unsafe {
        SHChangeNotify(
            SHCNE_ASSOCCHANGED as i32,
            SHCNF_IDLIST,
            ptr::null(),
            ptr::null(),
        );
    }
}

/// Opens Windows Default Apps Settings (`ms-settings:defaultapps`).
pub fn open_default_apps_settings() {
    let verb = to_wide("open");
    let target = to_wide("ms-settings:defaultapps");
    // SAFETY: `verb` and `target` are NUL-terminated UTF-16 strings.
    unsafe {
        ShellExecuteW(
            ptr::null_mut(),
            verb.as_ptr(),
            target.as_ptr(),
            ptr::null(),
            ptr::null(),
            SW_SHOWNORMAL,
        );
    }
}
