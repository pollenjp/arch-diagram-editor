//! Dynamic discovery and read-only loading of `examples/*.pjpdjson` files.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Metadata for a discovered example diagram.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExampleMeta {
    pub id: String,
    pub title: String,
    pub path: String,
}

/// Validates that an example `id` contains only `[A-Za-z0-9._-]` and is not `.` or `..`.
pub fn is_valid_example_id(id: &str) -> bool {
    !id.is_empty()
        && id != "."
        && id != ".."
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
}

/// Picks the first existing candidate directory that contains `.pjpdjson` (preferred)
/// or `.json` files.
pub fn discover_examples_dir(candidates: &[PathBuf]) -> Option<PathBuf> {
    for dir in candidates {
        if dir_has_ext(dir, ".pjpdjson") {
            return Some(dir.clone());
        }
    }
    for dir in candidates {
        if dir_has_ext(dir, ".json") {
            return Some(dir.clone());
        }
    }
    None
}

fn dir_has_ext(dir: &Path, ext_lower: &str) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    entries.flatten().any(|e| {
        e.file_type().map(|t| t.is_file()).unwrap_or(false)
            && e.file_name()
                .to_str()
                .map(|n| n.to_ascii_lowercase().ends_with(ext_lower))
                .unwrap_or(false)
    })
}

/// Lists example diagrams in `dir`, preferring `.pjpdjson` files and falling back to `.json`
/// (for development runs against the repository's `examples/` directory).
pub fn list_examples_in_dir(dir: &Path) -> io::Result<Vec<ExampleMeta>> {
    let use_pjpdjson = dir_has_ext(dir, ".pjpdjson");
    let suffix = if use_pjpdjson { ".pjpdjson" } else { ".json" };

    let mut out = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() {
            continue;
        }
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if !lower.ends_with(suffix) {
            continue;
        }
        let stem = &name[..name.len() - suffix.len()];
        if !is_valid_example_id(stem) {
            continue;
        }
        let title = read_diagram_title(&path).unwrap_or_else(|| stem.to_string());
        out.push(ExampleMeta {
            id: stem.to_string(),
            title,
            path: path.to_string_lossy().into_owned(),
        });
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(out)
}

/// Loads an example diagram by validated `id` from `dir` (UTF-8, BOM stripped).
pub fn load_example_from_dir(dir: &Path, id: &str) -> io::Result<(PathBuf, String)> {
    if !is_valid_example_id(id) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("invalid example id: {id:?}"),
        ));
    }
    let pjpd_path = dir.join(format!("{id}.pjpdjson"));
    let target = if pjpd_path.is_file() {
        pjpd_path
    } else {
        let json_path = dir.join(format!("{id}.json"));
        if json_path.is_file() {
            json_path
        } else {
            return Err(io::Error::new(
                io::ErrorKind::NotFound,
                format!("example not found: {id}"),
            ));
        }
    };
    let raw = fs::read_to_string(&target)?;
    let stripped = raw.strip_prefix('\u{feff}').unwrap_or(&raw).to_string();
    Ok((target, stripped))
}

/// Returns `true` if `path` resolves inside `dir` (used to enforce read-only mode
/// even when an example file is opened directly from File Explorer).
pub fn is_path_inside_dir(path: &Path, dir: &Path) -> bool {
    let Ok(canon_dir) = fs::canonicalize(dir) else {
        return false;
    };
    let Ok(canon_path) = fs::canonicalize(path) else {
        return false;
    };
    canon_path.starts_with(&canon_dir)
}

fn read_diagram_title(path: &Path) -> Option<String> {
    let raw = fs::read_to_string(path).ok()?;
    let trimmed = raw.strip_prefix('\u{feff}').unwrap_or(&raw);
    let val: serde_json::Value = serde_json::from_str(trimmed).ok()?;
    val.get("title")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_example_ids_against_traversal() {
        assert!(is_valid_example_id("webapp"));
        assert!(is_valid_example_id("ecommerce-layers"));
        assert!(is_valid_example_id("aws.iam_v1"));
        assert!(!is_valid_example_id(""));
        assert!(!is_valid_example_id("."));
        assert!(!is_valid_example_id(".."));
        assert!(!is_valid_example_id("../secret"));
        assert!(!is_valid_example_id("a/b"));
        assert!(!is_valid_example_id(r"a\b"));
    }

    #[test]
    fn lists_loads_and_detects_inside_dir() {
        let dir = std::env::temp_dir().join(format!(
            "pjpd_examples_test_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();

        let b_path = dir.join("zeta.pjpdjson");
        let a_path = dir.join("alpha.pjpdjson");
        fs::write(&b_path, r#"{"title":"Zeta Sample","nodes":[]}"#).unwrap();
        fs::write(&a_path, "\u{feff}{\"title\":\"Alpha Sample\",\"nodes\":[]}").unwrap();
        fs::write(dir.join("ignored.txt"), "hello").unwrap();

        let items = list_examples_in_dir(&dir).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].id, "alpha");
        assert_eq!(items[0].title, "Alpha Sample");
        assert_eq!(items[1].id, "zeta");
        assert_eq!(items[1].title, "Zeta Sample");

        let (loaded_path, content) = load_example_from_dir(&dir, "alpha").unwrap();
        assert_eq!(loaded_path, a_path);
        assert!(content.starts_with('{'));
        assert!(is_path_inside_dir(&a_path, &dir));
        assert!(!is_path_inside_dir(std::env::temp_dir().as_path(), &dir));

        assert!(load_example_from_dir(&dir, "../escape").is_err());

        let _ = fs::remove_dir_all(&dir);
    }
}
