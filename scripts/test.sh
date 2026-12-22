#!/usr/bin/env bash
# shellcheck shell=bash
#
# Full test suite for pJPD (pollenJP Diagram):
# - Headless Chromium DOM & interaction tests (interact, tricky, stale, broken, layers, labels, standalone, header, hashGzip,
#   hashSaved, hashFile, hashBuilt, hashGh, detail, detailPhone, fold, foldSaved, foldSteps, foldPhone, steps, stepsHash,
#   stepsStale, stepsPhone, layerPos, samples, samplesStamped, samplesBuilt, layouts, expressive, nested, legacyStorage,
#   compare, compareLegacy, comparePhone)
# - Node descriptions: no network traffic from the sandboxed description frame, with or without its scripts allowed
#   (Chromium NetLog), and real clicks on its links and its Run scripts button (go tool detail-clicks, CDP)
# - Icons: no network traffic from an icon that reaches for other hosts (Chromium NetLog)
# - Export CLI tests (export.sh, export.ps1 byte-parity, --align, --compare, --gif, --layers, --hidden hide, --route, --write-json,
#   also of a tree laid out top to bottom, and the "editor" first in what they write back)
# - Build CLI tests (build.sh, build.ps1 byte-parity, BOM/CRLF handling, the samples a built HTML carries)
#
#   scripts/test.sh
#   PJPD_KEEP=1 scripts/test.sh
set -eu -o pipefail

repo_dir=$(cd -- "$(dirname -- "$(readlink -f -- "$0")")/.." &>/dev/null && pwd -P)
flake_dir="${repo_dir}/nix"

have() { command -v "$1" &>/dev/null; }

browser=${PJPD_BROWSER:-${ARCH_DIAGRAM_BROWSER:-${PJP_ARCH_EDITOR_BROWSER:-}}}
if [[ -z ${browser} ]]; then
  for b in chromium chromium-browser google-chrome; do
    if have "${b}"; then
      browser=${b}
      break
    fi
  done
fi

if [[ -z ${browser} ]]; then
  if [[ -z ${PJPD_TEST_REEXEC:-} ]] && have nix && [[ -d ${flake_dir} ]]; then
    export PJPD_TEST_REEXEC=1
    exec nix develop "path:${flake_dir}" --command "$0" "$@"
  fi
  echo "Chromium not found. With nix installed, this script re-execs into nix/ devShell." >&2
  exit 1
fi
browser_bin=$(command -v "${browser}")

if ! have go; then
  if [[ -z ${PJPD_TEST_MISE_REEXEC:-} ]] && have mise; then
    export PJPD_TEST_MISE_REEXEC=1
    exec mise exec -C "${repo_dir}" -- "$0" "$@"
  fi
  echo "Go not found. Install Go (or mise with mise.toml) to run the test helpers." >&2
  exit 1
fi

go_tool() { go -C "${repo_dir}" tool "$@"; }

keep_work=${PJPD_KEEP:-${ARCH_DIAGRAM_KEEP:-}}
work=$(mktemp -d "${TMPDIR:-/tmp}/pjpd-test.XXXXXX")
if [[ -z ${keep_work} ]]; then
  trap 'rm -rf -- "${work}"' EXIT
fi

build=${repo_dir}/scripts/build.sh
fixtures=${repo_dir}/scripts/fixtures
test_js=$(<"${repo_dir}/scripts/editor-test.js")
failed=0

inject() {
  local page=$1 suite=$2 pre=${3:-} html head_part tail_part
  html=$(<"${page}")
  if [[ -n ${pre} ]]; then
    head_part=${html%%<head>*}
    tail_part=${html#*<head>}
    html="${head_part}<head><script>${pre}</script>${tail_part}"
  fi
  head_part=${html%</body>*}
  tail_part=${html##*</body>}
  printf '%s<script>window.ARCH_TEST=%s</script><script>%s</script></body>%s\n' \
    "${head_part}" "'${suite}'" "${test_js}" "${tail_part}" >"${page}"
}

dump_page_diagnostics() {
  local suite_name=$1 dump=$2 stderr_file=$3 attempts=$4 dump_bytes=0 diag_line
  if [[ -f ${dump} ]]; then
    dump_bytes=$(wc -c <"${dump}" | tr -d '[:space:]')
  fi
  echo "# diag ${suite_name}: attempts=${attempts}, dump_bytes=${dump_bytes}"
  if [[ -s ${stderr_file} ]]; then
    echo "# diag ${suite_name}: last 40 lines of stderr (${stderr_file}):"
    while IFS= read -r diag_line || [[ -n ${diag_line} ]]; do
      printf '# stderr: %s\n' "${diag_line}"
    done < <(tail -n 40 "${stderr_file}")
  else
    echo "# diag ${suite_name}: stderr is empty (${stderr_file})"
  fi
  if [[ -s ${dump} ]]; then
    echo "# diag ${suite_name}: last 20 lines of dom (${dump}):"
    while IFS= read -r diag_line || [[ -n ${diag_line} ]]; do
      printf '# dom: %s\n' "${diag_line}"
    done < <(tail -n 20 "${dump}")
  else
    echo "# diag ${suite_name}: dom dump is empty (${dump})"
  fi
}

# run_page <suite> <page> [<query>] [<WIDTH,HEIGHT>] [<extra browser flag>…]
run_page() {
  local suite_name=$1 page=$2 query=${3:-} size=${4:-1400,900} dump stderr_file result='' url
  local attempt=0 max_attempts=3
  local -a extra=("${@:5}")
  dump=${work}/${suite_name}.dom.html
  stderr_file=${work}/${suite_name}.stderr
  url="file://${page}${query}"
  while ((attempt < max_attempts)); do
    attempt=$((attempt + 1))
    "${browser}" --headless=new --no-sandbox --disable-gpu --no-first-run --no-default-browser-check \
      --user-data-dir="${work}/profile-${suite_name}-${attempt}" --window-size="${size}" --virtual-time-budget=60000 \
      "${extra[@]+"${extra[@]}"}" --dump-dom "${url}" >"${dump}" 2>"${stderr_file}" || true
    result=$(sed -n '/<pre id="test-result">/,/<\/pre>/p' "${dump}" \
      | sed -e 's/<pre id="test-result">//' -e 's/<\/pre>.*//' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e 's/&quot;/"/g' -e 's/&amp;/\&/g')
    if [[ -n ${result} ]] && grep -q '^# done$' <<<"${result}"; then
      break
    fi
  done
  echo "## ${suite_name}"
  if [[ -z ${result} ]]; then
    echo "not ok - ${suite_name}: missing #test-result (${dump} and ${stderr_file})"
    dump_page_diagnostics "${suite_name}" "${dump}" "${stderr_file}" "${attempt}"
    failed=$((failed + 1))
    return
  fi
  printf '%s\n' "${result}" | grep -v '^$' | grep -v '^# done$' || true
  if grep -q '^not ok' <<<"${result}"; then
    failed=$((failed + $(grep -c '^not ok' <<<"${result}")))
  fi
  if ! grep -q '^# done$' <<<"${result}"; then
    echo "not ok - ${suite_name}: missing # done marker"
    dump_page_diagnostics "${suite_name}" "${dump}" "${stderr_file}" "${attempt}"
    failed=$((failed + 1))
  fi
}

# 1. Core interaction + auto-routing (webapp.ja.json)
"${build}" "${repo_dir}/examples/webapp.ja.json" "${work}/interact.html" >/dev/null
inject "${work}/interact.html" interact
run_page interact "${work}/interact.html" "?lang=ja"

# 2. Special characters, custom kinds, frame, layout rules (tricky.json)
"${build}" "${fixtures}/tricky.json" "${work}/tricky.html" >/dev/null
inject "${work}/tricky.html" tricky
run_page tricky "${work}/tricky.html" "?lang=ja"

# 3. Stale localStorage detection
"${build}" "${repo_dir}/examples/webapp.json" "${work}/stale.html" >/dev/null
inject "${work}/stale.html" stale "localStorage.setItem('pjpd:example-webapp',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'only',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[]}}))"
run_page stale "${work}/stale.html" "?lang=ja"

# 4. Broken embedded JSON
"${build}" "${fixtures}/broken.json" "${work}/broken.html" >/dev/null
inject "${work}/broken.html" broken
run_page broken "${work}/broken.html" "?lang=ja"

# 5. Layer management + auto-routing integration (webapp-layers.ja.json)
"${build}" "${repo_dir}/examples/webapp-layers.ja.json" "${work}/layers.html" >/dev/null
inject "${work}/layers.html" layers
run_page layers "${work}/layers.html" "?lang=ja"

# 6. Edge labels keep off the boxes after auto-routing: every examples/*.json and scripts/fixtures/label-column.json (a column
#    of boxes joined by straight vertical lines with Japanese labels). The diagrams go to the standalone page in <head> as
#    window.LABEL_CASES, so one browser run checks them all ('<' as \u003c, since a description may hold a </script>).
label_cases='window.LABEL_CASES=['
for label_json in "${repo_dir}"/examples/*.json "${fixtures}/label-column.json"; do
  label_data=$(<"${label_json}")
  label_cases+="{name:'$(basename -- "${label_json}" .json)',data:${label_data//</\\u003c}},"
done
label_cases+='];'
cp "${repo_dir}/index.html" "${work}/labels.html"
inject "${work}/labels.html" labels "${label_cases}"
run_page labels "${work}/labels.html" "?lang=ja"

# window.__examples: examples/*.json, for the suites that compare with them or serve them as GitHub would.
examples_js='window.__examples={'
for f in "${repo_dir}"/examples/*.json; do
  ex=$(<"${f}")
  examples_js+="\"$(basename -- "${f}" .json)\":${ex//</\\u003c},"
done
examples_js+='};'

# 7. Standalone mode (unembedded index.html): default sample, i18n (LANG menu), samples (from a fake GitHub that serves
#    window.__examples), Load JSON, Download JSON, toolbar, LOCAL ONLY badge
cp "${repo_dir}/index.html" "${work}/standalone.html"
inject "${work}/standalone.html" standalone "${examples_js}"
run_page standalone "${work}/standalone.html" "?lang=en"

# 8. Header on a phone width (headless keeps the window at least 500px wide, so the suite pins the page to 375px):
#    remembered expanded toolbar, ?theme= overriding localStorage, THEME & LANG menus, LOCAL ONLY tooltip, canvas hint, full-width canvas
cp "${repo_dir}/index.html" "${work}/header.html"
inject "${work}/header.html" header "localStorage.setItem('pjpd:toolbar','open');localStorage.setItem('pjpd:theme','light')"
run_page header "${work}/header.html" "?lang=ja&theme=dark" 500,812

# 9. Diagram passed in the URL fragment (#load= gzip/plain/broken, saved edits of the same id, #file= bar, built HTML).
#    window.alert is replaced in <head> so that error messages can be checked without a dialog.
capture_alerts="window.__alerts=[];window.alert=m=>window.__alerts.push(String(m));"
incoming_json='{"id":"url-incoming","title":"URL で渡した図","groups":[{"id":"ug","label":"受け取り"}],"nodes":[{"id":"u1","label":"受け口","kind":"service","group":"ug"},{"id":"u2","label":"保存先","kind":"db","group":"ug"}],"edges":[["u1","u2","書く"]]}'
# Same bytes as `gzip -c x.json | basenc --base64url -w0 | tr -d =` (and without gzip for --plain).
payload() {
  go_tool test-helper payload "$1" <<<"${incoming_json}"
}
cp "${repo_dir}/index.html" "${work}/hash-gzip.html"
inject "${work}/hash-gzip.html" hashGzip "${capture_alerts}"
run_page hashGzip "${work}/hash-gzip.html" "?lang=ja#load=$(payload gzip)"
cp "${repo_dir}/index.html" "${work}/hash-saved.html"
inject "${work}/hash-saved.html" hashSaved "${capture_alerts}localStorage.setItem('pjpd:url-incoming',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'old',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}))"
run_page hashSaved "${work}/hash-saved.html" "#load=$(payload plain)"
cp "${repo_dir}/index.html" "${work}/hash-file.html"
inject "${work}/hash-file.html" hashFile "${capture_alerts}"
run_page hashFile "${work}/hash-file.html" "?lang=ja#file=C%3A%5CUsers%5Cme%5CDiagrams%5Cmy%20diagram%231.json"
"${build}" "${repo_dir}/examples/webapp.json" "${work}/hash-built.html" >/dev/null
inject "${work}/hash-built.html" hashBuilt "${capture_alerts}"
run_page hashBuilt "${work}/hash-built.html" "?lang=ja#load=$(payload gzip)"

# 9a. Diagram from a public GitHub repository (#gh=, Load JSON → Open from GitHub). CI does not reach GitHub, so <head>
#     replaces window.fetch: window.__ghFiles maps a URL to a body text ({status, body} or 'network' for failures) and every
#     other URL answers 404 like a private repository or a missing file; window.__fetches records each call. The page opens
#     with scripts/fixtures/steps.json served at a raw.githubusercontent.com URL and &step=2.
gh_start='https://raw.githubusercontent.com/example/diagrams/main/docs/system%20map.json'
gh_steps=$(<"${fixtures}/steps.json")
fake_fetch="window.fetch=(url,opt)=>{url=String(url);window.__fetches.push({url,opt:opt||{}});const f=window.__ghFiles[url];"
fake_fetch+="if(f==='network')return Promise.reject(new TypeError('Failed to fetch'));"
fake_fetch+="if(f==null)return Promise.resolve(new Response('404: Not Found',{status:404}));"
fake_fetch+="if(typeof f==='object')return Promise.resolve(new Response(f.body||'',{status:f.status}));"
fake_fetch+="return Promise.resolve(new Response(f,{status:200}));};"
gh_fetch="window.__fetches=[];window.__ghFiles={'${gh_start}':JSON.stringify(${gh_steps//</\\u003c})};${fake_fetch}"
cp "${repo_dir}/index.html" "${work}/hash-gh.html"
inject "${work}/hash-gh.html" hashGh "${capture_alerts}${gh_fetch}"
run_page hashGh "${work}/hash-gh.html" "?lang=ja#gh=example/diagrams/main/docs/system%20map.json&step=2"

# 9b. Node descriptions (detail / detailFormat): the panel, text vs. HTML, the sandboxed frame, links, Run scripts,
#     editing, JSON round trip. detail runs with a NetLog. No *.probe.invalid host (scripts/fixtures/detail.json points
#     every kind of request at one, also from descriptions whose scripts the suite allows) may show up in it, while the
#     page's and an unsandboxed frame's control requests must, and so must the navigation that an allowed script can
#     always make (navigate.residual.invalid), so the log is known to record such traffic. The other *.residual.invalid
#     hosts are what an allowed script can still reach; they are listed, not failed. Sandboxed frames stay in the page's
#     process here: --virtual-time-budget does not drive an out-of-process frame, whose scripts would stall (the clicks
#     in 9c run with the default process model, in real time). window.__examples holds examples/*.json, to compare
#     with the built-in samples.
netlog=${work}/detail.netlog.json
"${build}" "${fixtures}/detail.json" "${work}/detail.html" >/dev/null
inject "${work}/detail.html" detail "${capture_alerts}${examples_js}"
run_page detail "${work}/detail.html" "?lang=ja" 1400,900 --log-net-log="${netlog}" --disable-features=IsolateSandboxedIframes
echo "## detail-netlog"
for host in page-control.invalid frame-control.invalid navigate.residual.invalid; do
  if [[ -f ${netlog} ]] && grep -qF "${host}" "${netlog}"; then
    echo "ok - NetLog records the control request to ${host}"
  else
    echo "not ok - NetLog does not record the control request to ${host} (${netlog})"
    failed=$((failed + 1))
  fi
done
leaked=$(grep -oE '[a-z0-9-]+\.probe\.invalid' "${netlog}" 2>/dev/null | sort -u | tr '\n' ' ' || true)
if [[ -f ${netlog} && -z ${leaked} ]]; then
  echo "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from the description frame"
else
  echo "not ok - The description frame reached: ${leaked:-(no NetLog)}"
  failed=$((failed + 1))
fi
residual=$(grep -oE '[a-z0-9-]+\.residual\.invalid' "${netlog}" 2>/dev/null | sort -u | tr '\n' ' ' || true)
echo "# note - With its scripts allowed, a description can still reach: ${residual:-(nothing)}"

# 9c. Real clicks (CDP over a pipe, in real time, default process model): a link in an HTML description opens a new,
#     normal tab without an opener or a referrer, while javascript:, relative and #anchor links open nothing; Run scripts
#     ignores a double-click and an early press, and a single press runs the scripts, after which a button's onclick runs
#     inside the frame and a javascript: link still opens nothing; a page that a running script moves the frame to is not
#     shown unless it agrees to the frame's CSP, and then it is held to it.
echo "## detail-clicks"
clicks=$(go_tool detail-clicks "${browser_bin}" "${work}/clicks" 2>"${work}/detail-clicks.stderr" || true)
if [[ -z ${clicks} ]]; then
  echo "not ok - detail-clicks: no output (${work}/detail-clicks.stderr)"
  failed=$((failed + 1))
else
  printf '%s\n' "${clicks}"
  failed=$((failed + $(grep -c '^not ok' <<<"${clicks}" || true)))
  if ! grep -q '^# done$' <<<"${clicks}"; then
    echo "not ok - detail-clicks: missing # done marker"
    failed=$((failed + 1))
  fi
fi
"${build}" "${fixtures}/detail.json" "${work}/detail-phone.html" >/dev/null
inject "${work}/detail-phone.html" detailPhone
run_page detailPhone "${work}/detail-phone.html" "?lang=ja" 500,812

# 9c'. Folding the panels right of the canvas: the grips of the description panel and of the side panel (fold / show), their
#      locks, where the grips sit (apart in height, never on each other), what is remembered in localStorage and what is not
#      written to the diagram JSON (fold); opening with folded, locked panels saved (foldSaved); the step text folding with
#      the description panel (foldSteps); the phone layout (foldPhone).
"${build}" "${fixtures}/detail.json" "${work}/fold.html" >/dev/null
inject "${work}/fold.html" fold
run_page fold "${work}/fold.html" "?lang=ja"
"${build}" "${fixtures}/detail.json" "${work}/fold-saved.html" >/dev/null
inject "${work}/fold-saved.html" foldSaved "localStorage.setItem('pjpd/panels',JSON.stringify({detail:{fold:false,lock:true},edit:{fold:true,lock:true}}))"
run_page foldSaved "${work}/fold-saved.html" "?lang=ja"
"${build}" "${fixtures}/steps.json" "${work}/fold-steps.html" >/dev/null
inject "${work}/fold-steps.html" foldSteps
run_page foldSteps "${work}/fold-steps.html" "?lang=ja"
"${build}" "${fixtures}/detail.json" "${work}/fold-phone.html" >/dev/null
inject "${work}/fold-phone.html" foldPhone
run_page foldPhone "${work}/fold-phone.html" "?lang=ja" 500,812

# 9d. Steps (top-level "steps", scripts/fixtures/steps.json): reading and checking steps, the step bar (buttons, ← →,
#     slider), cumulative / current-only highlighting, the step text in the description panel, layers, deleting, Export
#     JSON / Diff / Image (steps); #step=N alone and with #load= / #file=, also behind the notice for saved edits of the
#     same id (stepsHash) and of an older build (stepsStale); the phone layout (stepsPhone).
"${build}" "${fixtures}/steps.json" "${work}/steps.html" >/dev/null
inject "${work}/steps.html" steps
run_page steps "${work}/steps.html" "?lang=ja"
"${build}" "${fixtures}/steps.json" "${work}/steps-hash.html" >/dev/null
inject "${work}/steps-hash.html" stepsHash "${capture_alerts}"
run_page stepsHash "${work}/steps-hash.html" "?lang=ja#step=2"
"${build}" "${fixtures}/steps.json" "${work}/steps-stale.html" >/dev/null
inject "${work}/steps-stale.html" stepsStale "${capture_alerts}localStorage.setItem('pjpd:steps-test',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'old',label:'old edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}))"
run_page stepsStale "${work}/steps-stale.html" "?lang=ja#step=2"
"${build}" "${fixtures}/steps.json" "${work}/steps-phone.html" >/dev/null
inject "${work}/steps-phone.html" stepsPhone
run_page stepsPhone "${work}/steps-phone.html" "?lang=ja" 500,812

# 9e. Per-layer positions (layerPos, examples/webapp-layer-pos.ja.json): reading and checking them, which view draws which
#     positions, moving / Auto-route / Layout L→R in a layer's view, the layer bar and side panel, Ctrl+Z, saving, Export
#     JSON / Diff / Image, deleting a layer, and groups that wrap what they show with "Hide".
"${build}" "${repo_dir}/examples/webapp-layer-pos.ja.json" "${work}/layer-pos.html" >/dev/null
inject "${work}/layer-pos.html" layerPos
run_page layerPos "${work}/layer-pos.html" "?lang=ja"

# 9f. Samples (the Samples dropdown): the page carries the default one and reads the others from examples/ of this repository
#     on GitHub, through the fake fetch of 9a serving examples/*.json at their raw.githubusercontent.com URLs (main, or the
#     repository and commit that the GitHub Pages workflow writes in: samplesStamped); an HTML built by build.sh carries
#     them all and never goes to the network (samplesBuilt).
samples_files() {
  local base=$1 files_js="window.__fetches=[];window.__ghFiles={" f ex
  for f in "${repo_dir}"/examples/*.json; do
    ex=$(<"${f}")
    files_js+="'${base}$(basename -- "${f}")':JSON.stringify(${ex//</\\u003c}),"
  done
  printf '%s};' "${files_js}"
}
stamp=example/fork/0123456789abcdef0123456789abcdef01234567
cp "${repo_dir}/index.html" "${work}/samples.html"
inject "${work}/samples.html" samples "${capture_alerts}${examples_js}$(samples_files https://raw.githubusercontent.com/pollenjp/pjpd/main/examples/)${fake_fetch}"
run_page samples "${work}/samples.html" "?lang=ja"
sed "s|__PJPD_SAMPLES_SRC__|${stamp}|" "${repo_dir}/index.html" >"${work}/samples-stamped.html"
inject "${work}/samples-stamped.html" samplesStamped "$(samples_files "https://raw.githubusercontent.com/${stamp}/examples/")${fake_fetch}"
run_page samplesStamped "${work}/samples-stamped.html" "?lang=ja"
"${build}" "${repo_dir}/examples/webapp-layers.json" "${work}/samples-built.html" >/dev/null
inject "${work}/samples-built.html" samplesBuilt "${capture_alerts}${examples_js}"
run_page samplesBuilt "${work}/samples-built.html" "?lang=ja"

# 9g. Layouts tb and tree (examples/network-site.json and small diagrams): reading them, the Layout buttons (also in a layer
#     shown alone), direction tb and Auto-route, labels clear of other lines and group frames, Export JSON, --write-json.
"${build}" "${repo_dir}/examples/network-site.json" "${work}/layouts.html" >/dev/null
inject "${work}/layouts.html" layouts
run_page layouts "${work}/layouts.html" "?lang=ja"

# 9h. Edge kinds, edge descriptions, badges, icons, the "code" format and the legend (scripts/fixtures/expressive.json, also
#     as window.__expressive to reload it). Runs with a NetLog: one node's icon reaches for *.probe.invalid hosts in every
#     way an SVG can (CSS @import, url() fills and fonts, <image>, <use>, <foreignObject>, <script>), which an icon drawn as
#     an image never loads; the page's own control request (expressive-control.invalid) shows that the log records traffic.
expressive_js=$(<"${fixtures}/expressive.json")
expressive_log=${work}/expressive.netlog.json
"${build}" "${fixtures}/expressive.json" "${work}/expressive.html" >/dev/null
inject "${work}/expressive.html" expressive "window.__expressive=${expressive_js//</\\u003c};"
run_page expressive "${work}/expressive.html" "?lang=ja" 1400,900 --log-net-log="${expressive_log}"
echo "## expressive-netlog"
if [[ -f ${expressive_log} ]] && grep -qF expressive-control.invalid "${expressive_log}"; then
  echo "ok - NetLog records the control request to expressive-control.invalid"
else
  echo "not ok - NetLog does not record the control request to expressive-control.invalid (${expressive_log})"
  failed=$((failed + 1))
fi
icon_leaks=$(grep -oE '[a-z0-9-]+\.probe\.invalid' "${expressive_log}" 2>/dev/null | sort -u | tr '\n' ' ' || true)
if [[ -f ${expressive_log} && -z ${icon_leaks} ]]; then
  echo "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from an icon"
else
  echo "not ok - An icon reached: ${icon_leaks:-(no NetLog)}"
  failed=$((failed + 1))
fi

# 9i. Nested groups (groups[].parent for the layouts, nesting read from the positions) and group kinds (groupKinds,
#     groups[].kind): scripts/fixtures/nested.json, also as window.__nested to load it again with the other layouts.
nested_js=$(<"${fixtures}/nested.json")
"${build}" "${fixtures}/nested.json" "${work}/nested.html" >/dev/null
inject "${work}/nested.html" nested "window.__nested=${nested_js//</\\u003c};"
run_page nested "${work}/nested.html" "?lang=ja"

# 9j. Legacy localStorage key fallback (arch-diagram-editor:* / pjp-arch-editor:* / arch-diagram-editor/panels /
#     arch-diagram-editor/allowed-scripts): existing saved preferences and edits are read from legacy keys, and writes go
#     to the new pjpd:* / pjpd/* keys.
"${build}" "${fixtures}/detail.json" "${work}/legacy-storage.html" >/dev/null
legacy_pre="localStorage.setItem('arch-diagram-editor:theme','dark');"
legacy_pre+="localStorage.setItem('arch-diagram-editor:lang','ja');"
legacy_pre+="localStorage.setItem('arch-diagram-editor:toolbar','open');"
legacy_pre+="localStorage.setItem('arch-diagram-editor/panels',JSON.stringify({detail:{fold:false,lock:true},edit:{fold:true,lock:true}}));"
legacy_pre+="localStorage.setItem('arch-diagram-editor:detail-test',JSON.stringify({v:2,base:'deadbeef',state:{groups:[],nodes:[{id:'legacy-node',label:'legacy edit',sub:'',kind:'service',x:0,y:0,w:170,h:60,status:'new',note:''}],edges:[],layers:[]}}));"
legacy_pre+="localStorage.setItem('arch-diagram-editor:detail-test:view',JSON.stringify({all:true,active:[],showBase:true,hiddenMode:'hide',barOpen:true,stepMode:'cur',legend:true}));"
inject "${work}/legacy-storage.html" legacyStorage "${legacy_pre}"
run_page legacyStorage "${work}/legacy-storage.html"

# 9k. Official icon packs (.zip / .svg) and iconKey matching, priority (GCP Core > Category > Legacy, K8s unlabeled > labeled),
#     ZIP bomb guard, Export JSON non-redistribution default vs base64 embedding, and NetLog zero external traffic check.
iconpack_log=${work}/iconpack.netlog.json
cp "${repo_dir}/index.html" "${work}/iconpack.html"
inject "${work}/iconpack.html" iconPack
run_page iconPack "${work}/iconpack.html" "?lang=ja" 1400,900 --log-net-log="${iconpack_log}"
echo "## iconpack-netlog"
if [[ -f ${iconpack_log} ]] && grep -qF iconpack-control.invalid "${iconpack_log}"; then
  echo "ok - NetLog records the control request to iconpack-control.invalid"
else
  echo "not ok - NetLog does not record the control request to iconpack-control.invalid (${iconpack_log})"
  failed=$((failed + 1))
fi
pack_leaks=$(grep -oE '[a-z0-9-]+\.probe\.invalid' "${iconpack_log}" 2>/dev/null | sort -u | tr '\n' ' ' || true)
if [[ -f ${iconpack_log} && -z ${pack_leaks} ]]; then
  echo "ok - No request, DNS lookup or preconnect to any *.probe.invalid host from a loaded ZIP icon pack"
else
  echo "not ok - A ZIP icon pack SVG reached: ${pack_leaks:-(no NetLog)}"
  failed=$((failed + 1))
fi

# 10. Headless export CLI tests
echo "## export"
check() {
  local label=$1
  shift
  if "$@" >/dev/null 2>&1; then
    echo "ok - ${label}"
  else
    echo "not ok - ${label}"
    failed=$((failed + 1))
  fi
}

exp=${work}/export
mkdir -p "${exp}/sh" "${exp}/ps1"
cp "${repo_dir}/examples/webapp-before.json" "${repo_dir}/examples/webapp-after.json" "${exp}/sh/"
cp "${repo_dir}/examples/webapp-before.json" "${repo_dir}/examples/webapp-after.json" "${exp}/ps1/"
"${build}" "${exp}/sh/webapp-before.json" >/dev/null

export_flags=(--align --compare --out "${exp}/sh/out")
if have magick; then
  export_flags+=(--gif)
fi
check "export.sh --align --compare runs" \
  "${repo_dir}/scripts/export.sh" "${export_flags[@]}" "${exp}/sh/webapp-before.json" "${exp}/sh/webapp-after.json"

frame='"frame": {"x":10,"y":-15,"w":1550,"h":430},'
before_png=${exp}/sh/out/webapp-before.png
after_png=${exp}/sh/out/webapp-after.png
both_have_line() { grep -qxF "  $1" "$2" && grep -qxF "  $1" "$3"; }
png_wh() { od -An -tx1 -j16 -N8 "$1" | tr -d ' \n'; }
same_size() { [[ $(png_wh "$1") == "$(png_wh "$2")" && $(png_wh "$1") == "$3" ]]; }
same_px() { go_tool pngcmp "${before_png}" "${after_png}" "$@"; }
differ_px() { ! same_px "$@"; }
inked_px() {
  local captured
  captured=$(go_tool pngcmp "${before_png}" "${before_png}" "$@")
  grep -q '^inked [1-9]' <<<"${captured}"
}
svg_plain() { ! grep -q 'var(' "$1" && grep -qF "$2" "$1"; }
count_pngs() { [[ $(grep -o 'data:image/png;base64' "$1" | wc -l) == "$2" ]]; }
realign_keeps() {
  local log
  log=$("${repo_dir}/scripts/export.sh" --align --out "${exp}/sh/out2" "${exp}/sh/webapp-before.json" "${exp}/sh/webapp-after.json")
  [[ ${log} != *"updated frame"* ]] && cmp -s "${exp}/sh/webapp-before.json" "${exp}/before.aligned.json"
}
broken_stops() {
  ! "${repo_dir}/scripts/export.sh" --out "${exp}/broken" "${fixtures}/broken.json" 2>"${exp}/broken.err" \
    && grep -q 'nope' "${exp}/broken.err"
}

check "--align writes union bounding frame to both JSONs" \
  both_have_line "${frame}" "${exp}/sh/webapp-before.json" "${exp}/sh/webapp-after.json"
check "--align rebuilds adjacent HTML with updated frame" grep -qF "${frame%,}" "${exp}/sh/webapp-before.html"
check "Both PNGs have identical dimensions (3100x860 at 2x)" same_size "${before_png}" "${after_png}" 00000c1c0000035c
check "Unchanged node (database) matches pixel-for-pixel" same_px 2166 196 328 108
check "Unchanged node (browser) matches pixel-for-pixel" same_px 66 356 328 76
check "Changed node (search) differs in pixels" differ_px 2166 536 328 108
check "Compared region contains non-white pixels" inked_px 2166 196 328 108
check "SVG has no CSS var() and uses frame viewBox" svg_plain "${exp}/sh/out/webapp-after.svg" 'viewBox="10 -15 1550 430"'
check "compare.html embeds 2 PNGs" count_pngs "${exp}/sh/out/compare.html" 2
if have magick; then
  gif_frames() {
    local head6 frames
    head6=$(head -c 6 "$1")
    frames=$(magick identify "$1" | wc -l)
    [[ ${head6} == GIF89a && ${frames} == "$2" ]]
  }
  check "--gif produces 2-frame GIF" gif_frames "${exp}/sh/out/compare.gif" 2
else
  echo "# ImageMagick not available; skipping --gif check"
fi
cp "${exp}/sh/webapp-before.json" "${exp}/before.aligned.json"
check "Re-running --align does not rewrite already aligned JSON" realign_keeps
check "Diagram without frame exports using auto bounding box" "${repo_dir}/scripts/export.sh" --out "${exp}/lr" "${repo_dir}/examples/webapp.json"
check "Broken JSON stops with validation error" broken_stops

layers_json=${repo_dir}/examples/webapp-layers.ja.json
check "export.sh --layers flow --no-base --hidden dim runs" \
  "${repo_dir}/scripts/export.sh" --layers flow --no-base --hidden dim --out "${exp}/sh/layers-dim" "${layers_json}"
check "export.sh --layers flow --no-base --hidden hide runs" \
  "${repo_dir}/scripts/export.sh" --layers flow --no-base --hidden hide --out "${exp}/sh/layers-hide" "${layers_json}"
check "export.sh --lang en exports English endpoint tag (END)" \
  "${repo_dir}/scripts/export.sh" --layers flow --no-base --hidden dim --lang en --out "${exp}/sh/layers-en" "${layers_json}"
layers_dim_ok() { grep -q 'lv-context' "$1" && grep -q 'lv-dim' "$1" && grep -q '>端点</text>' "$1"; }
layers_en_ok() { grep -q 'lv-context' "$1" && grep -q '>END</text>' "$1"; }
layers_hide_ok() { grep -q 'lv-context' "$1" && ! grep -q 'data-n="idp"' "$1"; }
check "Layer dim SVG includes lv-context, lv-dim, and 端点 tag" layers_dim_ok "${exp}/sh/layers-dim/webapp-layers.ja.svg"
check "Layer dim SVG with --lang en includes END tag" layers_en_ok "${exp}/sh/layers-en/webapp-layers.ja.svg"
check "Layer hide SVG omits hidden node (idp)" layers_hide_ok "${exp}/sh/layers-hide/webapp-layers.ja.svg"
bad_layer_stops() {
  ! "${repo_dir}/scripts/export.sh" --layers nope --out "${exp}/bad-layer" "${layers_json}" 2>"${exp}/bad-layer.err" \
    && grep -q 'nope' "${exp}/bad-layer.err"
}
check "Unknown --layers stops with error" bad_layer_stops
# The viewBox of the root <svg> (the first one; markers have their own).
viewbox_of() { sed -n '/viewBox=/{s/.*viewBox="\([^"]*\)".*/\1/p;q;}' "$1"; }
# Hidden nodes take no room: the hide view of flow is smaller than the dim view (which draws everything).
hide_is_smaller() {
  local dim_box hide_box
  dim_box=$(viewbox_of "${exp}/sh/layers-dim/webapp-layers.ja.svg")
  hide_box=$(viewbox_of "${exp}/sh/layers-hide/webapp-layers.ja.svg")
  [[ -n ${dim_box} && -n ${hide_box} && ${dim_box} != "${hide_box}" ]] \
    && (($(cut -d' ' -f3 <<<"${hide_box}") * $(cut -d' ' -f4 <<<"${hide_box}") < $(cut -d' ' -f3 <<<"${dim_box}") * $(cut -d' ' -f4 <<<"${dim_box}")))
}
check "--hidden hide: the image covers only what it draws (smaller than --hidden dim)" hide_is_smaller

# The legend: below the drawing by default for a diagram that uses edge kinds (expressive.json), --no-legend leaves it out
# (an image as tall as the drawing), --legend puts it under a diagram without them; a diagram without edge kinds and
# without the flags gets none, as before.
expressive_json=${fixtures}/expressive.json
check "export.sh draws the legend of a diagram with edge kinds by default" \
  "${repo_dir}/scripts/export.sh" --out "${exp}/legend-on" "${expressive_json}"
check "export.sh --no-legend runs" "${repo_dir}/scripts/export.sh" --no-legend --out "${exp}/legend-off" "${expressive_json}"
check "export.sh --legend runs on a diagram without edge kinds" "${repo_dir}/scripts/export.sh" --legend --out "${exp}/legend-forced" "${repo_dir}/examples/webapp.json"
has_legend() { grep -qF '<g class="legend"' "$1"; }
no_legend() { ! grep -qF 'class="legend"' "$1"; }
legend_taller() {
  local on off
  on=$(png_wh "${exp}/legend-on/expressive.png")
  off=$(png_wh "${exp}/legend-off/expressive.png")
  [[ ${on:0:8} == "${off:0:8}" || $((16#${on:0:8})) -gt $((16#${off:0:8})) ]] && (($((16#${on:8:8})) > $((16#${off:8:8}))))
}
both_legends_stop() {
  ! "${repo_dir}/scripts/export.sh" --legend --no-legend --out "${exp}/legend-both" "${expressive_json}" 2>"${exp}/legend-both.err" \
    && grep -qF -- '--legend and --no-legend cannot be used together' "${exp}/legend-both.err"
}
check "The image of a diagram with edge kinds has the legend" has_legend "${exp}/legend-on/expressive.svg"
check "--no-legend leaves it out" no_legend "${exp}/legend-off/expressive.svg"
check "The legend makes the image taller (and not narrower)" legend_taller
check "--legend puts it under a diagram without edge kinds" has_legend "${exp}/legend-forced/webapp.svg"
check "A diagram without edge kinds exports without a legend, as before" no_legend "${exp}/lr/webapp.svg"
check "--legend and --no-legend together stop" both_legends_stop
# Images to compare (--align, --compare, --gif) keep the size of their frame: no legend unless --legend asks for it.
mkdir -p "${exp}/legend-align"
cp "${expressive_json}" "${exp}/legend-align/a.json"
cp "${expressive_json}" "${exp}/legend-align/b.json"
check "export.sh --align runs on diagrams with edge kinds" "${repo_dir}/scripts/export.sh" --align --out "${exp}/legend-align/out" "${exp}/legend-align/a.json" "${exp}/legend-align/b.json"
check "--align leaves the legend out by default" no_legend "${exp}/legend-align/out/a.svg"

# --route / --write-json: an lr diagram gets its routed bends and positions (layout keep), once; a second run writes
# nothing. The layer of webapp-layer-pos.json with its own positions gets layerPos.jobs.pts and keeps the shared pts.
mkdir -p "${exp}/route"
cp "${repo_dir}/examples/webapp.json" "${exp}/route/webapp.json"
go_tool test-helper strip-layer-pos "${repo_dir}/examples/webapp-layer-pos.json" "${exp}/route/layer-pos.json"
mkdir -p "${exp}/route-ps1"
cp "${exp}/route/webapp.json" "${exp}/route/layer-pos.json" "${exp}/route-ps1/"
route_log=${exp}/route/log
write_once() {
  "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/out1" "${exp}/route/webapp.json" >"${route_log}" \
    && grep -qF 'webapp.json (updated positions (layout keep), pts)' "${route_log}"
}
lr_routed() {
  go_tool test-helper check-lr-routed "${exp}/route/webapp.json"
}
write_again_keeps() {
  cp "${exp}/route/webapp.json" "${exp}/route/webapp.first.json"
  "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/out2" "${exp}/route/webapp.json" >"${route_log}" \
    && ! grep -qF 'updated' "${route_log}" && cmp -s "${exp}/route/webapp.json" "${exp}/route/webapp.first.json" \
    && cmp -s "${exp}/route/out1/webapp.svg" "${exp}/route/out2/webapp.svg"
}
write_layer() {
  "${repo_dir}/scripts/export.sh" --layers jobs --hidden hide --route --write-json --out "${exp}/route/jobs1" "${exp}/route/layer-pos.json" >"${route_log}" \
    && grep -qF 'layer-pos.json (updated pts of layer jobs)' "${route_log}"
}
layer_pts_only() {
  go_tool test-helper check-layer-pts-only "${repo_dir}/examples/webapp-layer-pos.json" "${exp}/route/layer-pos.json"
}
write_layer_again_keeps() {
  cp "${exp}/route/layer-pos.json" "${exp}/route/layer-pos.first.json"
  "${repo_dir}/scripts/export.sh" --layers jobs --hidden hide --route --write-json --out "${exp}/route/jobs2" "${exp}/route/layer-pos.json" >"${route_log}" \
    && ! grep -qF 'updated' "${route_log}" && cmp -s "${exp}/route/layer-pos.json" "${exp}/route/layer-pos.first.json"
}
write_needs_route() {
  ! "${repo_dir}/scripts/export.sh" --write-json --out "${exp}/route/x" "${exp}/route/webapp.json" 2>"${exp}/route/err" \
    && grep -qF -- '--write-json requires --route' "${exp}/route/err"
}
check "export.sh --route --write-json writes the routed bends (and positions of an lr diagram) into the JSON" write_once
check "The written lr diagram has positions and bends" lr_routed
check "A second --route --write-json writes nothing and draws the same SVG (idempotent)" write_again_keeps
check "export.sh --layers jobs --route --write-json writes layerPos.jobs.pts" write_layer
check "Routing the jobs view leaves the shared pts and all positions as they are" layer_pts_only
check "A second --layers jobs --route --write-json writes nothing (idempotent)" write_layer_again_keeps
check "--write-json without --route stops" write_needs_route

# A tree (layout tree, roots) laid out top to bottom: --write-json writes its positions with layout keep and direction tb
# (right after "layout"), so that routing it again gives the same bends; a second run writes nothing.
cp "${repo_dir}/examples/network-site.json" "${exp}/route/network-site.json"
write_tree_once() {
  "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/tree1" "${exp}/route/network-site.json" >"${route_log}" \
    && grep -qF 'network-site.json (updated positions (layout keep), pts)' "${route_log}"
}
tree_kept() {
  go_tool test-helper check-tree-kept "${exp}/route/network-site.json"
}
write_tree_again_keeps() {
  cp "${exp}/route/network-site.json" "${exp}/route/network-site.first.json"
  "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/tree2" "${exp}/route/network-site.json" >"${route_log}" \
    && ! grep -qF 'updated' "${route_log}" && cmp -s "${exp}/route/network-site.json" "${exp}/route/network-site.first.json" \
    && cmp -s "${exp}/route/tree1/network-site.svg" "${exp}/route/tree2/network-site.svg"
}
check "export.sh --route --write-json writes a tree's positions and bends (layout keep, direction tb)" write_tree_once
check "The written tree keeps direction tb right after layout, its roots, positions and bends" tree_kept
check "A second --route --write-json of the tree writes nothing and draws the same SVG (idempotent)" write_tree_again_keeps

# "editor" (this editor's name, repository and license) first in what export.sh writes back. A JSON without it (written
# before it) or with another editor's elsewhere gets it, also when nothing else changes, and nothing else changes with it:
# the result is the JSON the earlier runs wrote. A second run writes nothing.
# set_editor <from> <to> <"editor" as JSON, or - to leave it out>: <to> is <from> with its "editor" last, or without one.
set_editor() {
  go_tool test-helper set-editor "$@"
}
write_editor_only() {
  set_editor "${exp}/route/webapp.first.json" "${exp}/route/editor-elsewhere.json" '{"name": "another-editor", "license": "Apache-2.0"}' \
    && "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/editor1" "${exp}/route/editor-elsewhere.json" >"${route_log}" \
    && grep -qF 'editor-elsewhere.json (updated editor)' "${route_log}" \
    && cmp -s "${exp}/route/editor-elsewhere.json" "${exp}/route/webapp.first.json"
}
write_editor_again_keeps() {
  "${repo_dir}/scripts/export.sh" --route --write-json --out "${exp}/route/editor2" "${exp}/route/editor-elsewhere.json" >"${route_log}" \
    && ! grep -qF 'updated' "${route_log}" && cmp -s "${exp}/route/editor-elsewhere.json" "${exp}/route/webapp.first.json"
}
align_writes_editor() {
  local log
  mkdir -p "${exp}/no-editor" \
    && set_editor "${exp}/sh/webapp-before.json" "${exp}/no-editor/webapp-before.json" - \
    && set_editor "${exp}/sh/webapp-after.json" "${exp}/no-editor/webapp-after.json" - \
    && log=$("${repo_dir}/scripts/export.sh" --align --out "${exp}/no-editor/img" "${exp}/no-editor/webapp-before.json" "${exp}/no-editor/webapp-after.json") \
    && [[ ${log} == *'webapp-before.json (updated editor)'* && ${log} == *'webapp-after.json (updated editor)'* ]] \
    && cmp -s "${exp}/no-editor/webapp-before.json" "${exp}/sh/webapp-before.json" \
    && cmp -s "${exp}/no-editor/webapp-after.json" "${exp}/sh/webapp-after.json"
}
check "--write-json puts this editor's \"editor\" first, in place of another one elsewhere, and changes nothing else" write_editor_only
check "A second --write-json after it writes nothing (idempotent)" write_editor_again_keeps
check "--align writes \"editor\" into aligned JSONs without it, and only that" align_writes_editor

if have pwsh; then
  check "export.ps1 -Align -Compare runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/ps1/out" -Align -Compare -Browser "${browser}" "${exp}/ps1/webapp-before.json" "${exp}/ps1/webapp-after.json"
  for f in webapp-before.json webapp-after.json out/webapp-before.svg out/webapp-after.svg out/webapp-before.png out/webapp-after.png out/compare.html; do
    check "export.ps1 matches export.sh (${f})" cmp -s "${exp}/sh/${f}" "${exp}/ps1/${f}"
  done
  check "export.ps1 -Layers flow -NoBase -Hidden dim runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/ps1/layers-dim" -Layers flow -NoBase -Hidden dim -Browser "${browser}" "${layers_json}"
  for ext in svg png; do
    check "export.ps1 matches export.sh layer output (webapp-layers.ja.${ext})" \
      cmp -s "${exp}/sh/layers-dim/webapp-layers.ja.${ext}" "${exp}/ps1/layers-dim/webapp-layers.ja.${ext}"
  done
  check "export.ps1 -Legend runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/ps1/legend-on" -Legend -Browser "${browser}" "${expressive_json}"
  check "export.ps1 -NoLegend runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/ps1/legend-off" -NoLegend -Browser "${browser}" "${expressive_json}"
  for f in legend-on/expressive.svg legend-on/expressive.png legend-off/expressive.svg legend-off/expressive.png; do
    check "export.ps1 matches export.sh with the legend flags (${f})" cmp -s "${exp}/${f}" "${exp}/ps1/${f}"
  done
  ps1_both_legends_stop() {
    ! pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" -Out "${exp}/ps1/legend-both" -Legend -NoLegend -Browser "${browser}" \
      "${expressive_json}" 2>"${exp}/ps1/legend-both.err" && grep -qF -- '-Legend and -NoLegend cannot be used together' "${exp}/ps1/legend-both.err"
  }
  check "export.ps1 -Legend -NoLegend stops" ps1_both_legends_stop
  check "export.ps1 -Route -WriteJson runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/route-ps1/out1" -Route -WriteJson -Browser "${browser}" "${exp}/route-ps1/webapp.json"
  check "export.ps1 -Route -WriteJson writes the same JSON as export.sh" cmp -s "${exp}/route/webapp.first.json" "${exp}/route-ps1/webapp.json"
  check "export.ps1 -Layers jobs -Hidden hide -Route -WriteJson runs" pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" \
    -Out "${exp}/route-ps1/jobs1" -Layers jobs -Hidden hide -Route -WriteJson -Browser "${browser}" "${exp}/route-ps1/layer-pos.json"
  check "export.ps1 writes the same layerPos.jobs.pts as export.sh" cmp -s "${exp}/route/layer-pos.first.json" "${exp}/route-ps1/layer-pos.json"
  for f in out1/webapp.svg out1/webapp.png jobs1/layer-pos.svg jobs1/layer-pos.png; do
    check "export.ps1 matches export.sh with routing (${f})" cmp -s "${exp}/route/${f}" "${exp}/route-ps1/${f}"
  done
  ps1_needs_route() {
    ! pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" -Out "${exp}/route-ps1/x" -WriteJson -Browser "${browser}" \
      "${exp}/route-ps1/webapp.json" 2>"${exp}/route-ps1/err" && grep -qF -- '-WriteJson requires -Route' "${exp}/route-ps1/err"
  }
  check "export.ps1 -WriteJson without -Route stops" ps1_needs_route

  real_browser=$(command -v "${browser}")
  fake_browser() {
    printf '#!/usr/bin/env bash\nREAL=%q\n( %s ) &\nexit 0\n' "${real_browser}" "$2" >"${exp}/$1"
    chmod +x "${exp}/$1"
  }
  # shellcheck disable=SC2016 # Expanded inside the child subshell, not here.
  fake_browser late.sh 'sleep 2; exec "$REAL" "$@"'
  # shellcheck disable=SC2016
  fake_browser linger.sh '"$REAL" "$@"; exec sleep 20'
  fake_browser silent.sh 'exec sleep 20'
  ps1_export() {
    local b_bin=$1 target_dir=$2
    shift 2
    pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/export.ps1" -Out "${target_dir}" -Browser "${exp}/${b_bin}" "$@" \
      "${exp}/ps1/webapp-after.json"
  }
  same_as_sh() { ps1_export "$1" "${exp}/$1.out" && cmp -s "${exp}/sh/out/webapp-after.png" "${exp}/$1.out/webapp-after.png"; }
  times_out() {
    ! ps1_export silent.sh "${exp}/silent.out" -TimeoutSec 3 2>"${exp}/silent.err" \
      && grep -q 'timed out after 3 seconds' "${exp}/silent.err"
  }
  check "export.ps1 waits for detached child browser output" same_as_sh late.sh
  check "export.ps1 finishes once </html> arrives even if child lingers" same_as_sh linger.sh
  check "export.ps1 reports timeout cleanly" times_out
else
  echo "# pwsh not available; skipping export.ps1 parity checks"
fi

# 11. Compare page written by export.sh --compare: the theme and LANG menus work like the editor's (keyboard, Esc, outside press).
#    compare: wide window, opened without ?lang= or ?theme= and with Japanese and dark saved in localStorage (the detection must pick them up).
#    comparePhone: 500px window (narrow-screen layout), opened with ?lang=ja&theme=light and pinned to 375px and 320px like the header suite.
if [[ -f ${exp}/sh/out/compare.html ]]; then
  cp "${exp}/sh/out/compare.html" "${work}/compare.html"
  inject "${work}/compare.html" compare "localStorage.setItem('pjpd:lang','ja');localStorage.setItem('pjpd:theme','dark')"
  run_page compare "${work}/compare.html"
  cp "${exp}/sh/out/compare.html" "${work}/compare-legacy.html"
  inject "${work}/compare-legacy.html" compareLegacy "localStorage.setItem('arch-diagram-editor:lang','ja');localStorage.setItem('arch-diagram-editor:theme','dark')"
  run_page compareLegacy "${work}/compare-legacy.html"
  cp "${exp}/sh/out/compare.html" "${work}/compare-phone.html"
  inject "${work}/compare-phone.html" comparePhone
  run_page comparePhone "${work}/compare-phone.html" "?lang=ja&theme=light" 500,812
else
  echo "## compare"
  echo "not ok - compare: export.sh did not write compare.html"
  failed=$((failed + 1))
fi

# 12. build.sh / build.ps1 checks
echo "## build"
if "${build}" "${work}/no-such.json" "${work}/x.html" 2>/dev/null; then
  echo "not ok - missing JSON did not fail"
  failed=$((failed + 1))
else
  echo "ok - missing JSON fails"
fi
printf '{"id":"bom"}\r\n\r\n' >"${work}/crlf.json"
printf '\xEF\xBB\xBF{"id":"bom"}\r\n' >"${work}/bom.json"
"${build}" "${work}/crlf.json" "${work}/crlf.html" >/dev/null
"${build}" "${work}/bom.json" "${work}/bom.html" >/dev/null
if cmp -s "${work}/crlf.html" "${work}/bom.html"; then
  echo "ok - trailing CRLF and leading UTF-8 BOM are stripped identically"
else
  echo "not ok - trailing CRLF and leading BOM produced different output"
  failed=$((failed + 1))
fi

carries_samples() {
  go_tool test-helper check-carries-samples "$1" "${repo_dir}/examples"
}
if carries_samples "${work}/crlf.html"; then
  echo "ok - A built HTML carries every examples/*.json as its samples (in byte order of the names)"
else
  echo "not ok - A built HTML does not carry examples/*.json as its samples"
  failed=$((failed + 1))
fi

if have pwsh; then
  for f in "${repo_dir}/examples/webapp.json" "${fixtures}/tricky.json" "${work}/crlf.json" "${work}/bom.json"; do
    base=$(basename -- "${f}" .json)
    "${build}" "${f}" "${work}/${base}.sh.html" >/dev/null
    pwsh -NoProfile -NonInteractive -File "${repo_dir}/scripts/build.ps1" "${f}" "${work}/${base}.ps1.html" >/dev/null
    if cmp -s "${work}/${base}.sh.html" "${work}/${base}.ps1.html"; then
      echo "ok - build.ps1 matches build.sh (${base})"
    else
      echo "not ok - build.ps1 differs from build.sh (${base})"
      failed=$((failed + 1))
    fi
  done
else
  echo "# pwsh not available; skipping build.ps1 parity checks"
fi

if [[ -n ${keep_work} ]]; then
  echo "# artifacts kept at: ${work}"
fi
if ((failed > 0)); then
  echo "# failed: ${failed}"
  exit 1
fi
echo "# all tests passed"
