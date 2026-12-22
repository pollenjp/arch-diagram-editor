use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let app_dir = manifest_dir
        .parent()
        .and_then(Path::parent)
        .expect("pjpd-app must live under app/crates/pjpd-app");
    let repo_root = app_dir
        .parent()
        .expect("app/ must live directly under repository root");

    stage_index_html(repo_root, app_dir);
    stage_examples(repo_root, app_dir);

    tauri_build::build();
}

fn stage_index_html(repo_root: &Path, app_dir: &Path) {
    let src = repo_root.join("index.html");
    let dst_dir = app_dir.join("dist");
    let dst = dst_dir.join("index.html");

    println!("cargo:rerun-if-changed={}", src.display());
    fs::create_dir_all(&dst_dir).expect("create app/dist");

    let bytes = fs::read(&src).expect("read root index.html");
    write_if_changed(&dst, &bytes);
}

fn stage_examples(repo_root: &Path, app_dir: &Path) {
    let src_dir = repo_root.join("examples");
    let dst_dir = app_dir.join("resources").join("examples");

    println!("cargo:rerun-if-changed={}", src_dir.display());
    fs::create_dir_all(&dst_dir).expect("create app/resources/examples");

    let mut expected = HashSet::new();
    let entries = fs::read_dir(&src_dir).expect("read root examples/");
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if !name.ends_with(".json") {
            continue;
        }
        let stem = &name[..name.len() - ".json".len()];
        let out_name = format!("{stem}.pjpdjson");
        println!("cargo:rerun-if-changed={}", path.display());

        let bytes = fs::read(&path).expect("read example json");
        write_if_changed(&dst_dir.join(&out_name), &bytes);
        expected.insert(out_name);
    }

    // Remove stale staged files if an example was removed or renamed.
    if let Ok(existing) = fs::read_dir(&dst_dir) {
        for entry in existing.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                if !expected.contains(name) {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

fn write_if_changed(dst: &Path, bytes: &[u8]) {
    if let Ok(cur) = fs::read(dst) {
        if cur == bytes {
            return;
        }
    }
    fs::write(dst, bytes).expect("write staged asset");
}
