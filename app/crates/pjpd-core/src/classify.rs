//! File classification for `.pjpdjson`, `.pjpd.json`, and plain `.json` files
//! whose top-level `"editor"` object identifies `"pJPD"`.

use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::config::portable_file_name;

/// Maximum prefix bytes inspected when classifying a plain `.json` file.
pub const MAX_INSPECT_BYTES: usize = 16 * 1024;

/// Expected value of `editor.name` in pJPD diagram JSON files.
pub const PJPD_EDITOR_NAME: &str = "pJPD";

/// Classification result for a candidate file path.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileKind {
    /// Matched directly by `.pjpdjson` or `.pjpd.json` extension.
    PjpdByExtension,
    /// Matched a plain `.json` file via top-level `"editor": { "name": "pJPD" }`.
    PjpdByEditorHeader,
    /// Any other file (should be forwarded to the fallback app or Open With).
    Other,
}

impl FileKind {
    /// Returns `true` if the file should be opened in `pjpd-app`.
    pub fn is_pjpd(self) -> bool {
        matches!(
            self,
            FileKind::PjpdByExtension | FileKind::PjpdByEditorHeader
        )
    }
}

/// Returns `true` if `path` ends with `.pjpdjson` or `.pjpd.json` (ASCII case-insensitive).
pub fn is_pjpd_extension(path: &Path) -> bool {
    let Some(name) = portable_file_name(path) else {
        return false;
    };
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".pjpdjson") || lower.ends_with(".pjpd.json")
}

/// Returns `true` if `path` ends with `.json` (ASCII case-insensitive).
pub fn is_json_extension(path: &Path) -> bool {
    let Some(name) = portable_file_name(path) else {
        return false;
    };
    name.to_ascii_lowercase().ends_with(".json")
}

/// Classifies `path`, optionally inspecting up to [`MAX_INSPECT_BYTES`] of a plain `.json` file.
pub fn classify_path(path: &Path, check_content: bool) -> FileKind {
    if is_pjpd_extension(path) {
        return FileKind::PjpdByExtension;
    }
    if !check_content || !is_json_extension(path) {
        return FileKind::Other;
    }
    let Ok(file) = File::open(path) else {
        return FileKind::Other;
    };
    let mut buf = Vec::with_capacity(4096);
    if file
        .take(MAX_INSPECT_BYTES as u64)
        .read_to_end(&mut buf)
        .is_err()
    {
        return FileKind::Other;
    }
    if inspect_json_prefix(&buf) {
        FileKind::PjpdByEditorHeader
    } else {
        FileKind::Other
    }
}

/// Inspects a JSON byte slice (possibly truncated at [`MAX_INSPECT_BYTES`]) and
/// returns `true` iff it starts with a JSON object whose top-level `"editor"`
/// field is an object with `"name": "pJPD"`.
pub fn inspect_json_prefix(raw: &[u8]) -> bool {
    let bytes = raw.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(raw);

    // Fast path: if the entire file fit inside the buffer and is valid JSON.
    if let Ok(serde_json::Value::Object(map)) = serde_json::from_slice::<serde_json::Value>(bytes) {
        return is_pjpd_editor_value(map.get("editor"));
    }

    // Prefix scan for files larger than MAX_INSPECT_BYTES (or truncated prefixes).
    scan_top_level_editor(bytes)
}

fn is_pjpd_editor_value(val: Option<&serde_json::Value>) -> bool {
    let Some(serde_json::Value::Object(ed)) = val else {
        return false;
    };
    matches!(
        ed.get("name").and_then(|v| v.as_str()),
        Some(PJPD_EDITOR_NAME)
    )
}

fn scan_top_level_editor(bytes: &[u8]) -> bool {
    let mut i = skip_ws(bytes, 0);
    if bytes.get(i) != Some(&b'{') {
        return false;
    }
    i += 1;

    loop {
        i = skip_ws(bytes, i);
        match bytes.get(i) {
            Some(&b'}') | None => return false,
            Some(&b'"') => {}
            _ => return false,
        }

        let Some((key_start, key_end)) = scan_json_string(bytes, i) else {
            return false;
        };
        let key: String = match serde_json::from_slice(&bytes[key_start..key_end]) {
            Ok(s) => s,
            Err(_) => return false,
        };
        i = skip_ws(bytes, key_end);
        if bytes.get(i) != Some(&b':') {
            return false;
        }
        i = skip_ws(bytes, i + 1);

        let Some((val_start, val_end)) = scan_json_value(bytes, i) else {
            return false;
        };
        if key == "editor" {
            let Ok(val) = serde_json::from_slice::<serde_json::Value>(&bytes[val_start..val_end])
            else {
                return false;
            };
            return is_pjpd_editor_value(Some(&val));
        }

        i = skip_ws(bytes, val_end);
        match bytes.get(i) {
            Some(&b',') => i += 1,
            Some(&b'}') | None => return false,
            _ => return false,
        }
    }
}

fn skip_ws(bytes: &[u8], mut i: usize) -> usize {
    while let Some(&b) = bytes.get(i) {
        if matches!(b, b' ' | b'\t' | b'\r' | b'\n') {
            i += 1;
        } else {
            break;
        }
    }
    i
}

/// Scans a JSON string starting at `start` (which must be `b'"'`), returning `(start, end_exclusive)`.
fn scan_json_string(bytes: &[u8], start: usize) -> Option<(usize, usize)> {
    if bytes.get(start) != Some(&b'"') {
        return None;
    }
    let mut i = start + 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => {
                i += 2;
                if i > bytes.len() {
                    return None;
                }
            }
            b'"' => return Some((start, i + 1)),
            _ => i += 1,
        }
    }
    None
}

/// Scans a balanced JSON value starting at `start`, returning `(start, end_exclusive)`.
fn scan_json_value(bytes: &[u8], start: usize) -> Option<(usize, usize)> {
    let &first = bytes.get(start)?;
    match first {
        b'"' => scan_json_string(bytes, start),
        b'{' | b'[' => {
            let mut i = start;
            let mut depth = 0usize;
            while i < bytes.len() {
                match bytes[i] {
                    b'"' => {
                        let (_, end) = scan_json_string(bytes, i)?;
                        i = end;
                    }
                    b'{' | b'[' => {
                        depth += 1;
                        i += 1;
                    }
                    b'}' | b']' => {
                        depth = depth.checked_sub(1)?;
                        i += 1;
                        if depth == 0 {
                            return Some((start, i));
                        }
                    }
                    _ => i += 1,
                }
            }
            None
        }
        _ => {
            // Primitive: number, true, false, null.
            let mut i = start;
            while i < bytes.len() {
                if matches!(bytes[i], b',' | b'}' | b']' | b' ' | b'\t' | b'\r' | b'\n') {
                    break;
                }
                i += 1;
            }
            if i > start {
                Some((start, i))
            } else {
                None
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::path::PathBuf;

    #[test]
    fn extension_matching_is_case_insensitive() {
        assert!(is_pjpd_extension(Path::new("arch.pjpdjson")));
        assert!(is_pjpd_extension(Path::new("ARCH.PJPDJSON")));
        assert!(is_pjpd_extension(Path::new("arch.pjpd.json")));
        assert!(is_pjpd_extension(Path::new("C:\\tmp\\Arch.PJPD.JSON")));
        assert!(!is_pjpd_extension(Path::new("package.json")));
        assert!(!is_pjpd_extension(Path::new("notes.txt")));

        assert!(is_json_extension(Path::new("diagram.json")));
        assert!(is_json_extension(Path::new("DIAGRAM.JSON")));
        assert!(!is_json_extension(Path::new("diagram.pjpdjson")));
    }

    #[test]
    fn inspect_prefix_accepts_pretty_minified_and_bom() {
        let pretty = br#"{
  "editor": { "name": "pJPD", "url": "https://github.com/pollenjp/pjpd", "license": "MIT" },
  "id": "demo",
  "nodes": []
}"#;
        assert!(inspect_json_prefix(pretty));

        let minified = br#"{"editor":{"name":"pJPD"},"nodes":[]}"#;
        assert!(inspect_json_prefix(minified));

        let mut with_bom = vec![0xEF, 0xBB, 0xBF];
        with_bom.extend_from_slice(minified);
        assert!(inspect_json_prefix(&with_bom));
    }

    #[test]
    fn inspect_prefix_handles_truncated_large_file() {
        let mut big = String::from(
            "{\n  \"id\": \"large\",\n  \"editor\": {\"name\": \"pJPD\", \"license\": \"MIT\"},\n  \"nodes\": [",
        );
        for i in 0..600 {
            big.push_str(&format!("{{\"id\":\"n{i}\",\"label\":\"Node {i}\"}},"));
        }
        // Simulate truncation right at 16 KiB boundary.
        let truncated = &big.as_bytes()[..MAX_INSPECT_BYTES.min(big.len())];
        assert!(inspect_json_prefix(truncated));
    }

    #[test]
    fn inspect_prefix_rejects_other_editors_and_malformed() {
        assert!(!inspect_json_prefix(
            br#"{"name":"my-pkg","version":"1.0"}"#
        ));
        assert!(!inspect_json_prefix(br#"{"editor":{"name":"pjpd"}}"#));
        assert!(!inspect_json_prefix(br#"{"editor":{"name":"Other"}}"#));
        assert!(!inspect_json_prefix(br#"{"editor":"pJPD"}"#));
        assert!(!inspect_json_prefix(br#"[{"editor":{"name":"pJPD"}}]"#));
        assert!(!inspect_json_prefix(b"\xff\xfe\x00\x01invalid"));
        assert!(!inspect_json_prefix(b""));
    }

    #[test]
    fn classify_path_reads_real_file_with_check_content() {
        let tmp = temp_test_dir("classify");
        let pjpd_ext = tmp.join("a.pjpdjson");
        let pjpd_compound = tmp.join("b.pjpd.json");
        let plain_pjpd = tmp.join("c.json");
        let plain_other = tmp.join("d.json");

        std::fs::write(&pjpd_ext, b"{}").unwrap();
        std::fs::write(&pjpd_compound, b"{}").unwrap();
        let mut f = File::create(&plain_pjpd).unwrap();
        writeln!(
            f,
            "{{\"editor\":{{\"name\":\"pJPD\"}},\"nodes\":[{{\"id\":\"a\"}}]}}"
        )
        .unwrap();
        std::fs::write(&plain_other, br#"{"compilerOptions":{"strict":true}}"#).unwrap();

        assert_eq!(classify_path(&pjpd_ext, false), FileKind::PjpdByExtension);
        assert_eq!(
            classify_path(&pjpd_compound, false),
            FileKind::PjpdByExtension
        );
        assert_eq!(
            classify_path(&plain_pjpd, true),
            FileKind::PjpdByEditorHeader
        );
        assert_eq!(classify_path(&plain_pjpd, false), FileKind::Other);
        assert_eq!(classify_path(&plain_other, true), FileKind::Other);

        let _ = std::fs::remove_dir_all(&tmp);
    }

    fn temp_test_dir(tag: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        p.push(format!(
            "pjpd_core_test_{}_{}_{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&p).unwrap();
        p
    }
}
