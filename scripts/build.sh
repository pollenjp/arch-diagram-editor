#!/usr/bin/env bash
# shellcheck shell=bash
#
# Build a standalone architecture diagram editor HTML file from a diagram JSON
# and the shared template (index.html).
#
#   scripts/build.sh <diagram>.json [<output>.html]
#
# Splits index.html at __ARCH_DIAGRAM_JSON__ and inserts the JSON in between
# (validation happens when the editor opens). Escapes every '<' in JSON as
# '\u003c' so '</script>' or '<!--' cannot prematurely close the script tag.
# Produces byte-identical output to scripts/build.ps1.
set -eu -o pipefail

if [[ $# -lt 1 || $# -gt 2 || $1 == -h || $1 == --help ]]; then
  echo "Usage: build.sh <diagram>.json [<output>.html]" >&2
  exit 2
fi

here=$(cd -- "$(dirname -- "$(readlink -f -- "$0")")" &>/dev/null && pwd -P)
tpl_path="${here}/../index.html"
json_path=$1
out_path=${2:-${json_path%.json}.html}
mark=__ARCH_DIAGRAM_JSON__

if [[ ! -f ${json_path} ]]; then
  echo "Diagram JSON not found: ${json_path}" >&2
  exit 1
fi

trim_eol() {
  local v=$1
  while [[ ${v} == *[$'\r\n'] ]]; do v=${v%?}; done
  printf '%s' "${v}"
}
tpl=$(trim_eol "$(<"${tpl_path}")")
json=$(trim_eol "$(<"${json_path}")")
json=${json#$'\xEF\xBB\xBF'}
if [[ -z ${json//[[:space:]]/} ]]; then
  echo "Diagram JSON is empty: ${json_path}" >&2
  exit 1
fi

before=${tpl%%"${mark}"*}
after=${tpl#*"${mark}"}
if [[ ${before} == "${tpl}" || ${after} == *"${mark}"* ]]; then
  echo "Template must contain exactly one ${mark} placeholder: ${tpl_path}" >&2
  exit 1
fi

printf '%s%s%s\n' "${before}" "${json//</\\u003c}" "${after}" >"${out_path}"
echo "${out_path}"
