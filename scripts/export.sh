#!/usr/bin/env bash
# shellcheck shell=bash
#
# Export diagram JSON files to SVG and PNG using headless Chromium.
# Windows equivalent: scripts/export.ps1 (byte-identical output).
#
#   scripts/export.sh [--out <dir>] [--scale <n>] [--align] [--compare] [--gif]
#                     [--layers <id,...>] [--no-base] [--hidden dim|hide]
#                     [--route [--write-json]] [--lang ja|en] [--legend | --no-legend] <diagram>.json...
#
# --route runs Auto-route in the exported view before drawing (and before measuring for --align). --write-json also writes
# the routed bends back into each diagram JSON (only when they change): the edges' pts, or layerPos.<id>.pts when exactly
# one layer is exported. Like --align with the frame, it rebuilds <diagram>.html next to the JSON when there is one.
# A JSON written back starts with "editor" (the editor's name, repository and license), as Export JSON does; a JSON
# without it, or with another one, gets it once even when nothing else changes.
# --legend draws the legend (the kinds of boxes and lines the image shows) below the drawing, --no-legend leaves it out;
# without either, as the diagram says ("legend", or else whether it uses edge kinds or group kinds), except with --align,
# --compare and --gif, which leave it out so that the images keep the same size. --align measures the drawing alone.
set -eu -o pipefail

usage() {
  echo "Usage: export.sh [--out <dir>] [--scale <n>] [--align] [--compare] [--gif] [--layers <id,...>] [--no-base] [--hidden dim|hide] [--route [--write-json]] [--lang ja|en] [--legend | --no-legend] <diagram>.json..." >&2
  exit 2
}

here=$(cd -- "$(dirname -- "$(readlink -f -- "$0")")" &>/dev/null && pwd -P)
repo_dir=$(cd -- "${here}/.." &>/dev/null && pwd -P)
flake_dir="${repo_dir}/nix"

args=("$@")
dest_dir=
scale=2
align=
compare=
gif=
layers_set=
layers_arg=
no_base=
hidden_mode=
route=
write_json=
lang_arg=
legend_arg=
jsons=()
while (($# > 0)); do
  case $1 in
    --out)
      (($# >= 2)) || usage
      dest_dir=$2
      shift 2
      ;;
    --scale)
      (($# >= 2)) || usage
      scale=$2
      shift 2
      ;;
    --align)
      align=1
      shift
      ;;
    --compare)
      compare=1
      shift
      ;;
    --gif)
      gif=1
      shift
      ;;
    --layers)
      (($# >= 2)) || usage
      layers_set=1
      layers_arg=$2
      shift 2
      ;;
    --no-base)
      no_base=1
      shift
      ;;
    --hidden)
      (($# >= 2)) || usage
      hidden_mode=$2
      shift 2
      ;;
    --route)
      route=1
      shift
      ;;
    --write-json)
      write_json=1
      shift
      ;;
    --lang)
      (($# >= 2)) || usage
      lang_arg=$2
      shift 2
      ;;
    --legend | --no-legend)
      if [[ -n ${legend_arg} && ${legend_arg} != "$1" ]]; then
        echo "--legend and --no-legend cannot be used together" >&2
        exit 2
      fi
      legend_arg=$1
      shift
      ;;
    -h | --help) usage ;;
    -*)
      echo "Unknown argument: $1" >&2
      usage
      ;;
    *)
      jsons+=("$1")
      shift
      ;;
  esac
done
((${#jsons[@]} > 0)) || usage
if [[ ! ${scale} =~ ^[1-8]$ ]]; then
  echo "--scale must be an integer between 1 and 8: ${scale}" >&2
  exit 2
fi
if [[ -n ${hidden_mode} && ${hidden_mode} != dim && ${hidden_mode} != hide ]]; then
  echo "--hidden must be dim or hide: ${hidden_mode}" >&2
  exit 2
fi
if [[ -n ${lang_arg} && ${lang_arg} != ja && ${lang_arg} != en ]]; then
  echo "--lang must be ja or en: ${lang_arg}" >&2
  exit 2
fi
if [[ -n ${compare}${gif} ]] && ((${#jsons[@]} < 2)); then
  echo "--compare and --gif require at least 2 diagrams" >&2
  exit 2
fi
if [[ -n ${write_json} && -z ${route} ]]; then
  echo "--write-json requires --route" >&2
  exit 2
fi

have() { command -v "$1" &>/dev/null; }

browser=${ARCH_DIAGRAM_BROWSER:-${PJP_ARCH_EDITOR_BROWSER:-}}
if [[ -z ${browser} ]]; then
  for b in chromium chromium-browser google-chrome; do
    if have "${b}"; then
      browser=${b}
      break
    fi
  done
fi
if [[ -z ${browser} ]] || { [[ -n ${gif} ]] && ! have magick; }; then
  if [[ -z ${ARCH_DIAGRAM_EXPORT_REEXEC:-} ]] && have nix && [[ -d ${flake_dir} ]]; then
    export ARCH_DIAGRAM_EXPORT_REEXEC=1
    exec nix develop "path:${flake_dir}" --command "$0" "${args[@]}"
  fi
  echo "Chromium (and ImageMagick 'magick' for --gif) not found. With nix installed, this script re-execs into nix/ devShell." >&2
  exit 1
fi

stems=()
for j in "${jsons[@]}"; do
  if [[ ! -f ${j} ]]; then
    echo "Diagram JSON not found: ${j}" >&2
    exit 1
  fi
  stem=$(basename -- "${j}" .json)
  for seen in "${stems[@]}"; do
    if [[ ${seen} == "${stem}" && -n ${dest_dir} ]]; then
      echo "Duplicate diagram stem with --out would overwrite output: ${stem}" >&2
      exit 1
    fi
  done
  stems+=("${stem}")
done
if [[ -n ${dest_dir} ]]; then
  mkdir -p -- "${dest_dir}"
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/arch-diagram-export.XXXXXX")
trap 'rm -rf -- "${work}"' EXIT
runs=0

run_page() {
  local json=$1 hash=$2 html dump msg
  runs=$((runs + 1))
  html=${work}/page-${runs}.html
  dump=${work}/page-${runs}.dom.html
  "${here}/build.sh" "${json}" "${html}" >/dev/null
  "${browser}" --headless=new --no-sandbox --disable-gpu --no-first-run --no-default-browser-check \
    --user-data-dir="${work}/profile" --virtual-time-budget=20000 \
    --dump-dom "file://${html}#${hash}" >"${dump}" 2>"${work}/stderr" || true
  sed -n '/<pre id="pjp-export">/,/<\/pre>/p' "${dump}" \
    | sed -e 's/.*<pre id="pjp-export">//' -e 's/<\/pre>.*//' >"${work}/result"
  if ! grep -qx 'done' "${work}/result"; then
    echo "${json}: failed to read export result (${browser}: $(tail -n 3 "${work}/stderr" | tr '\n' ' '))" >&2
    exit 1
  fi
  msg=$(awk '$1 == "error" { print $2 }' "${work}/result")
  if [[ -n ${msg} ]]; then
    echo "${json}: $(base64 -d <<<"${msg}")" >&2
    exit 1
  fi
}
field() { awk -v k="$1" '$1 == k { $1 = ""; sub(/^ /, ""); print; exit }' "${work}/result"; }

# The view to export (also measured by --align): layer filter, language, routing.
extra_hash=
if [[ -n ${layers_set} ]]; then
  extra_hash+=";layers=${layers_arg}"
fi
if [[ -n ${no_base} ]]; then
  extra_hash+=";base=0"
fi
if [[ -n ${hidden_mode} ]]; then
  extra_hash+=";hidden=${hidden_mode}"
fi
if [[ -n ${lang_arg} ]]; then
  extra_hash+=";lang=${lang_arg}"
fi
# Images to compare keep the size of their frame: no legend unless --legend asks for it.
if [[ -z ${legend_arg} && -n ${align}${compare}${gif} ]]; then
  legend_arg=--no-legend
fi
if [[ ${legend_arg} == --legend ]]; then
  extra_hash+=";legend=1"
elif [[ ${legend_arg} == --no-legend ]]; then
  extra_hash+=";legend=0"
fi
if [[ -n ${route} ]]; then
  extra_hash+=";route"
fi

frame_arg=
if [[ -n ${align} ]]; then
  x0='' y0='' x1='' y1=''
  for j in "${jsons[@]}"; do
    run_page "${j}" "pjp-export;measure${extra_hash}"
    read -r bx by bw bh <<<"$(field box)"
    if [[ -z ${x0} ]]; then
      x0=${bx} y0=${by} x1=$((bx + bw)) y1=$((by + bh))
    else
      x0=$((bx < x0 ? bx : x0)) y0=$((by < y0 ? by : y0))
      x1=$((bx + bw > x1 ? bx + bw : x1)) y1=$((by + bh > y1 ? by + bh : y1))
    fi
  done
  frame_arg="${x0},${y0},$((x1 - x0)),$((y1 - y0))"
  echo "# aligned frame: x ${x0}, y ${y0}, w $((x1 - x0)), h $((y1 - y0))"
fi

if [[ -n ${write_json} ]]; then
  extra_hash+=";write"
fi

pngs=()
sizes=()
for i in "${!jsons[@]}"; do
  j=${jsons[i]}
  stem=${stems[i]}
  dir=${dest_dir:-$(dirname -- "${j}")}
  if [[ -n ${frame_arg} ]]; then
    run_page "${j}" "pjp-export;scale=${scale};frame=${frame_arg}${extra_hash}"
  else
    run_page "${j}" "pjp-export;scale=${scale}${extra_hash}"
  fi
  if [[ -n ${frame_arg}${write_json} ]]; then
    new_json=$(field json)
    if [[ ${new_json} != - ]]; then
      base64 -d <<<"${new_json}" >"${j}"
      echo "${j} (updated $(field changed))"
      html_path=${j%.json}.html
      if [[ -f ${html_path} ]]; then
        "${here}/build.sh" "${j}" "${html_path}" >/dev/null
        echo "${html_path} (rebuilt)"
      fi
    fi
  fi
  field svg | base64 -d >"${dir}/${stem}.svg"
  field png | base64 -d >"${dir}/${stem}.png"
  pngs+=("${dir}/${stem}.png")
  sizes+=("$(field size)")
  echo "${dir}/${stem}.svg"
  echo "${dir}/${stem}.png ($(field size | tr ' ' 'x') px, frame $(field frame))"
done

if [[ -n ${compare} ]]; then
  for s in "${sizes[@]}"; do
    if [[ ${s} != "${sizes[0]}" ]]; then
      echo "# Note: image sizes differ (${sizes[*]}). Use --align or a shared frame in JSON to align them." >&2
      break
    fi
  done
  items=
  for i in "${!pngs[@]}"; do
    n=${stems[i]//\\/\\\\}
    n=${n//\"/\\\"}
    items+="${items:+,}{\"name\":\"${n}\",\"png\":\"data:image/png;base64,$(base64 -w0 <"${pngs[i]}")\"}"
  done
  tpl=$(<"${repo_dir}/assets/compare.html")
  mark=__ARCH_COMPARE_IMAGES__
  cmp_path=${dest_dir:-$(dirname -- "${jsons[0]}")}/compare.html
  printf '%s%s%s\n' "${tpl%%"${mark}"*}" "[${items}]" "${tpl#*"${mark}"}" >"${cmp_path}"
  echo "${cmp_path}"
fi

if [[ -n ${gif} ]]; then
  gif_path=${dest_dir:-$(dirname -- "${jsons[0]}")}/compare.gif
  magick -delay 120 -loop 0 "${pngs[@]}" "${gif_path}"
  echo "${gif_path}"
fi
