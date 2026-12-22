//! Dynamic discovery and read-only loading of `examples/*.pjpdjson` files.

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Metadata for a discovered example diagram.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExampleMeta {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title_ja: Option<String>,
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

/// Returns the canonical base example ID by stripping a trailing `.ja` locale suffix
/// when the remaining stem is itself a valid example ID.
pub fn canonical_example_id(id: &str) -> &str {
    split_localized_stem(id).0
}

fn split_localized_stem(stem: &str) -> (&str, bool) {
    if let Some(base) = stem.strip_suffix(".ja") {
        if is_valid_example_id(base) {
            return (base, true);
        }
    }
    (stem, false)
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

#[derive(Default)]
struct ExampleVariants {
    en_title: Option<String>,
    en_path: Option<String>,
    ja_title: Option<String>,
    ja_path: Option<String>,
}

/// Lists example diagrams in `dir`, preferring `.pjpdjson` files and falling back to `.json`
/// (for development runs against the repository's `examples/` directory).
///
/// Bilingual pairs (`<id>.pjpdjson` and `<id>.ja.pjpdjson`, or `.json`) are grouped into a
/// single logical [`ExampleMeta`] entry with `id = <id>` so `.ja` variants are not duplicated.
pub fn list_examples_in_dir(dir: &Path) -> io::Result<Vec<ExampleMeta>> {
    let use_pjpdjson = dir_has_ext(dir, ".pjpdjson");
    let suffix = if use_pjpdjson { ".pjpdjson" } else { ".json" };

    let mut grouped: BTreeMap<String, ExampleVariants> = BTreeMap::new();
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
        let (base, is_ja) = split_localized_stem(stem);
        let title = read_diagram_title(&path).unwrap_or_else(|| base.to_string());
        let path_str = path.to_string_lossy().into_owned();
        let slot = grouped.entry(base.to_string()).or_default();
        if is_ja {
            slot.ja_title = Some(title);
            slot.ja_path = Some(path_str);
        } else {
            slot.en_title = Some(title);
            slot.en_path = Some(path_str);
        }
    }

    let out = grouped
        .into_iter()
        .filter_map(|(id, v)| {
            let title = v.en_title.or_else(|| v.ja_title.clone())?;
            let path = v.en_path.or(v.ja_path)?;
            Some(ExampleMeta {
                id,
                title,
                title_ja: v.ja_title,
                path,
            })
        })
        .collect();
    Ok(out)
}

/// Loads an example diagram by validated `id` and optional UI language (`"en"` or `"ja"`)
/// from `dir` (UTF-8, BOM stripped), falling back to the sibling language file if only one
/// language variant exists on disk.
pub fn load_example_localized_from_dir(
    dir: &Path,
    id: &str,
    lang: Option<&str>,
) -> io::Result<(PathBuf, String)> {
    if !is_valid_example_id(id) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("invalid example id: {id:?}"),
        ));
    }
    let (base, explicit_ja) = split_localized_stem(id);
    let prefer_ja = explicit_ja || lang.is_some_and(|l| l.eq_ignore_ascii_case("ja"));
    let stems = if prefer_ja {
        [format!("{base}.ja"), base.to_string()]
    } else {
        [base.to_string(), format!("{base}.ja")]
    };

    let mut found = None;
    for stem in &stems {
        let pjpd_path = dir.join(format!("{stem}.pjpdjson"));
        if pjpd_path.is_file() {
            found = Some(pjpd_path);
            break;
        }
        let json_path = dir.join(format!("{stem}.json"));
        if json_path.is_file() {
            found = Some(json_path);
            break;
        }
    }

    let Some(target) = found else {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            format!("example not found: {id}"),
        ));
    };
    let raw = fs::read_to_string(&target)?;
    let stripped = raw.strip_prefix('\u{feff}').unwrap_or(&raw).to_string();
    Ok((target, stripped))
}

/// Loads an example diagram by validated `id` from `dir` (UTF-8, BOM stripped).
pub fn load_example_from_dir(dir: &Path, id: &str) -> io::Result<(PathBuf, String)> {
    load_example_localized_from_dir(dir, id, None)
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
        let a_ja_path = dir.join("alpha.ja.pjpdjson");
        let j_only_path = dir.join("jaonly.ja.pjpdjson");
        fs::write(&b_path, r#"{"title":"Zeta Sample","nodes":[]}"#).unwrap();
        fs::write(&a_path, "\u{feff}{\"title\":\"Alpha Sample\",\"nodes\":[]}").unwrap();
        fs::write(&a_ja_path, r#"{"title":"アルファ見本","nodes":[]}"#).unwrap();
        fs::write(&j_only_path, r#"{"title":"日本語専用","nodes":[]}"#).unwrap();
        fs::write(dir.join("ignored.txt"), "hello").unwrap();

        let items = list_examples_in_dir(&dir).unwrap();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].id, "alpha");
        assert_eq!(items[0].title, "Alpha Sample");
        assert_eq!(items[0].title_ja.as_deref(), Some("アルファ見本"));
        assert_eq!(items[1].id, "jaonly");
        assert_eq!(items[1].title, "日本語専用");
        assert_eq!(items[1].title_ja.as_deref(), Some("日本語専用"));
        assert_eq!(items[2].id, "zeta");
        assert_eq!(items[2].title, "Zeta Sample");
        assert_eq!(items[2].title_ja, None);

        let (loaded_path, content) = load_example_from_dir(&dir, "alpha").unwrap();
        assert_eq!(loaded_path, a_path);
        assert!(content.starts_with('{'));
        assert!(content.contains("Alpha Sample"));

        let (loaded_ja_path, ja_content) =
            load_example_localized_from_dir(&dir, "alpha", Some("ja")).unwrap();
        assert_eq!(loaded_ja_path, a_ja_path);
        assert!(ja_content.contains("アルファ見本"));

        // Falls back gracefully when only one language file exists.
        let (fallback_en, _) = load_example_localized_from_dir(&dir, "zeta", Some("ja")).unwrap();
        assert_eq!(fallback_en, b_path);
        let (fallback_ja, _) = load_example_localized_from_dir(&dir, "jaonly", Some("en")).unwrap();
        assert_eq!(fallback_ja, j_only_path);

        assert_eq!(canonical_example_id("alpha.ja"), "alpha");
        assert_eq!(canonical_example_id("alpha"), "alpha");

        assert!(is_path_inside_dir(&a_path, &dir));
        assert!(!is_path_inside_dir(std::env::temp_dir().as_path(), &dir));

        assert!(load_example_from_dir(&dir, "../escape").is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn deduplicates_repository_bilingual_examples() {
        let repo_examples = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(Path::parent)
            .and_then(Path::parent)
            .expect("repository root")
            .join("examples");
        let items = list_examples_in_dir(&repo_examples).unwrap();
        assert_eq!(items.len(), 12);
        for item in &items {
            assert!(!item.id.ends_with(".ja"), "unexpected .ja id: {}", item.id);
            assert!(
                item.title_ja.is_some(),
                "missing Japanese title for {}",
                item.id
            );
            let (en_path, en_json) =
                load_example_localized_from_dir(&repo_examples, &item.id, Some("en")).unwrap();
            let (ja_path, ja_json) =
                load_example_localized_from_dir(&repo_examples, &item.id, Some("ja")).unwrap();
            assert_ne!(en_path, ja_path);
            assert!(en_json.contains(&item.title));
            assert!(ja_json.contains(item.title_ja.as_deref().unwrap()));
        }
    }
}
