#!/usr/bin/env bash
# shellcheck shell=bash
#
# Prints the notes of a release: the section of CHANGELOG.md for the version, then what the assets
# are. The release workflow (release.yml) gives them to the draft release. ci.yml runs this script
# on every pull request, so that a version mismatch or missing CHANGELOG section fails before a tag
# needs it.
#
#   bash .github/scripts/release-notes.sh [<tag>]
#
# The version is the one in app/Cargo.toml ([workspace.package]). Fails (exit 1, reason on stderr,
# nothing on stdout) unless app/crates/pjpd-app/tauri.conf.json has the same version, the tag (when
# given) is v<version> or v<version>-<pre-release> (such as v0.1.0-rc.1), and CHANGELOG.md has a
# non-empty section "## <version> — <date>".
#
# GitHub shows every line break of a release's notes, so the lines of a paragraph or a list item,
# wrapped in the file, are joined. Lines that start a block (a list item, a heading, a quote, a
# table row, HTML) stay lines of their own, and fenced code is kept as it is.

set -eu -o pipefail

root=$(
  cd -- "$(dirname "$0")/../.." &>/dev/null || exit
  pwd -P
)

die() {
  echo "release-notes.sh: $*" >&2
  exit 1
}

# cargo_version <Cargo.toml>: the version in its [workspace.package] table
cargo_version() {
  awk '
    /^\[/ { table = $0; next }
    table == "[workspace.package]" && /^version *= *"/ {
      sub(/^version *= *"/, "")
      sub(/".*/, "")
      print
      exit
    }
  ' "$1"
}

version=$(cargo_version "${root}/app/Cargo.toml")
[[ -n ${version} ]] || die "app/Cargo.toml has no version in its [workspace.package] table"

tauri_version=$(
  awk -F '"' '/^[[:space:]]*"version"[[:space:]]*:/ { print $4; exit }' \
    "${root}/app/crates/pjpd-app/tauri.conf.json"
)
[[ ${tauri_version} == "${version}" ]] \
  || die "app/crates/pjpd-app/tauri.conf.json has version '${tauri_version}', app/Cargo.toml has ${version}"

if (($# > 0)); then
  case $1 in
    "v${version}" | "v${version}-"?*) ;;
    *) die "the tag $1 is neither v${version} nor v${version}-<pre-release> (${version} is the version in app/Cargo.toml)" ;;
  esac
fi

# The lines between "## <version> …" and the next "## " heading, without surrounding blank lines
section=$(awk -v version="${version}" '
  /^## / { if (found) exit; found = ($2 "" == version ""); next }
  found {
    line[++n] = $0
    if ($0 ~ /[^ \t]/) {
      if (!first) first = n
      last = n
    }
  }
  END { for (i = first; first && i <= last; i++) print line[i] }
' "${root}/CHANGELOG.md")
[[ -n ${section} ]] || die "CHANGELOG.md has no section \"## ${version} — <date>\", or it is empty"

# unwrap: joins the wrapped lines of paragraphs and list items (see the top)
unwrap() {
  awk '
    function flush() { if (buf != "") print buf; buf = "" }
    /^[ \t]*```/ { flush(); fence = !fence; print; next }
    fence { print; next }
    /^[ \t]*$/ { flush(); print ""; next }
    /^[ \t]*([-*+] |[0-9]+[.)] |#|>|\||<)/ { flush(); buf = $0; if ($0 ~ /^[ \t]*#/) flush(); next }
    { if (buf != "") { sub(/^[ \t]+/, ""); buf = buf " " $0 } else buf = $0 }
    END { flush() }
  '
}

{
  printf '## Changes\n\n%s\n\n' "${section}"
  cat <<'EOF'
## Assets

See the [README](https://github.com/pollenjp/pjpd#desktop-app-windows--tauri-v2) for installation
and SHA-256 verification instructions.

- `pjpd-windows-x86_64.msi` — Per-user Windows x64 installer (no Administrator required; installs
  `pjpd-app.exe`, `pjpd-open.exe`, `pjpd.exe`, bundled read-only `examples/*.pjpdjson`, READMEs,
  and `LICENSE`; registers `.pjpdjson` and the optional `.json` dispatcher by default; adds the
  install folder to user `PATH` and creates a Start Menu shortcut; unsigned).
- `pjpd-windows-x86_64.zip` — Portable archive with the exact same 1:1 directory tree.
- Each asset has a companion `.sha256` file (`sha256sum` format).
EOF
} | unwrap
