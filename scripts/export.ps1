# Export diagram JSON files to SVG and PNG using headless Edge or Chromium.
# Byte-identical output to scripts/export.sh.
#
#   powershell -ExecutionPolicy Bypass -File scripts/export.ps1 [-Out <dir>] [-Scale <n>] [-Align] [-Compare] [-Layers <id,...>] [-NoBase] [-Hidden dim|hide] [-Route [-WriteJson]] [-Lang ja|en] [-Legend | -NoLegend] [-Browser <path>] [-TimeoutSec <n>] <diagram>.json...
#
# -Route runs Auto-route in the exported view before drawing (and before measuring for -Align). -WriteJson also writes the
# routed bends back into each diagram JSON (only when they change): the edges' pts, or layerPos.<id>.pts when exactly one
# layer is exported. Like -Align with the frame, it rebuilds <diagram>.html next to the JSON when there is one.
# A JSON written back starts with "editor" (the editor's name, repository and license), as Export JSON does; a JSON
# without it, or with another one, gets it once even when nothing else changes.
# -Legend draws the legend (the kinds of boxes and lines the image shows) below the drawing, -NoLegend leaves it out;
# without either, as the diagram says ("legend", or else whether it uses edge kinds or group kinds), except with -Align
# and -Compare, which leave it out so that the images keep the same size. -Align measures the drawing alone.
#
# Saved with UTF-8 BOM (EF BB BF) for Windows PowerShell 5.1 compatibility.
param(
  [Parameter(Mandatory = $true, Position = 0, ValueFromRemainingArguments = $true)][string[]]$Json,
  [string]$Out,
  [ValidateRange(1, 8)][int]$Scale = 2,
  [switch]$Align,
  [switch]$Compare,
  [string]$Layers,
  [switch]$NoBase,
  [string]$Hidden,
  [switch]$Route,
  [switch]$WriteJson,
  [string]$Lang,
  [switch]$Legend,
  [switch]$NoLegend,
  [string]$Browser,
  [ValidateRange(1, 3600)][int]$TimeoutSec = 120
)
$ErrorActionPreference = 'Stop'

function Fail([string]$Message) {
  [Console]::Error.WriteLine($Message)
  exit 1
}

$here = Split-Path -Parent $PSCommandPath
$buildPs1 = Join-Path $here 'build.ps1'
$utf8 = New-Object System.Text.UTF8Encoding $false
$onLinux = [bool](Get-Variable IsLinux -ValueOnly -ErrorAction SilentlyContinue)
$onWindows = [Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT

if ($Hidden -and $Hidden -notin @('dim', 'hide')) { Fail "-Hidden must be dim or hide: $Hidden" }
if ($Lang -and $Lang -notin @('ja', 'en')) { Fail "-Lang must be ja or en: $Lang" }
if ($Compare -and $Json.Count -lt 2) { Fail '-Compare requires at least 2 diagrams' }
if ($WriteJson -and -not $Route) { Fail '-WriteJson requires -Route' }
if ($Legend -and $NoLegend) { Fail '-Legend and -NoLegend cannot be used together' }
# Images to compare keep the size of their frame: no legend unless -Legend asks for it.
if (-not $Legend -and ($Align -or $Compare)) { $NoLegend = [switch]$true }

if (-not $Browser) { $Browser = $env:PJPD_BROWSER }
if (-not $Browser) { $Browser = $env:ARCH_DIAGRAM_BROWSER }
if (-not $Browser) { $Browser = $env:PJP_ARCH_EDITOR_BROWSER }
if (-not $Browser) {
  $cands = @()
  foreach ($root in @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA)) {
    if ($root) {
      $cands += (Join-Path $root 'Microsoft\Edge\Application\msedge.exe')
      $cands += (Join-Path $root 'Google\Chrome\Application\chrome.exe')
    }
  }
  foreach ($c in $cands) { if (Test-Path -LiteralPath $c -PathType Leaf) { $Browser = $c; break } }
}
if (-not $Browser) {
  foreach ($n in @('msedge', 'chrome', 'chromium')) {
    $cmd = Get-Command $n -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { $Browser = $cmd.Source; break }
  }
}
if (-not $Browser) { Fail 'Edge/Chrome/Chromium not found. Pass a path via -Browser.' }
if (-not (Test-Path -LiteralPath $Browser -PathType Leaf)) {
  $cmd = Get-Command $Browser -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $cmd) { Fail "Browser not found: $Browser" }
  $Browser = $cmd.Source
}

$paths = @()
$names = @()
foreach ($j in $Json) {
  if (-not (Test-Path -LiteralPath $j -PathType Leaf)) { Fail "Diagram JSON not found: $j" }
  $full = (Resolve-Path -LiteralPath $j).ProviderPath
  $name = [IO.Path]::GetFileNameWithoutExtension($full)
  if ($Out -and ($names -contains $name)) { Fail "Duplicate diagram stem with -Out would overwrite output: $name" }
  $paths += $full
  $names += $name
}
if ($Out) {
  if (-not [IO.Path]::IsPathRooted($Out)) { $Out = Join-Path (Get-Location).ProviderPath $Out }
  [void][IO.Directory]::CreateDirectory($Out)
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('pjpd-export.' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($work)
$script:runs = 0

function Stop-Leftover {
  if (-not $onWindows) { return }
  try {
    Get-CimInstance Win32_Process -ErrorAction Stop |
      Where-Object { $_.CommandLine -and $_.CommandLine.Contains($work) } |
      ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate -ErrorAction SilentlyContinue | Out-Null }
  }
  catch { }
}

function Get-ErrTail([Threading.Tasks.Task[string]]$Task) {
  if (-not $Task.Wait(2000)) { return '' }
  return (($Task.Result -split "`r?`n" | Where-Object { $_ }) | Select-Object -Last 3) -join ' '
}

function Invoke-Page([string]$JsonPath, [string]$Hash) {
  $script:runs++
  $html = Join-Path $work "page-$($script:runs).html"
  $profileDir = Join-Path $work "profile-$($script:runs)"
  & $buildPs1 $JsonPath $html | Out-Null
  $url = ([Uri]::new($html)).AbsoluteUri + '#' + $Hash
  $argList = @('--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    "--user-data-dir=`"$profileDir`"", '--virtual-time-budget=20000', '--dump-dom', "`"$url`"")
  if ($onLinux) { $argList = @('--no-sandbox') + $argList }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $Browser
  $psi.Arguments = $argList -join ' '
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardOutputEncoding = $utf8
  $psi.StandardErrorEncoding = $utf8
  $p = [Diagnostics.Process]::Start($psi)
  $errRead = $p.StandardError.ReadToEndAsync()
  $sb = New-Object System.Text.StringBuilder
  $buf = New-Object char[] 65536
  $tail = ''
  $state = 'timeout'
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSec)
  $read = $p.StandardOutput.ReadAsync($buf, 0, $buf.Length)
  while ($true) {
    $left = [int][Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalMilliseconds)
    if ($left -le 0) { break }
    if (-not $read.Wait([Math]::Min($left, 500))) { continue }
    $n = $read.Result
    if ($n -eq 0) { $state = 'eof'; break }
    [void]$sb.Append($buf, 0, $n)
    $tail = $tail + [string]::new($buf, 0, $n)
    if ($tail.Length -gt 64) { $tail = $tail.Substring($tail.Length - 64) }
    if ($tail.TrimEnd().EndsWith('</html>')) { $state = 'html'; break }
    $read = $p.StandardOutput.ReadAsync($buf, 0, $buf.Length)
  }
  if ($state -eq 'timeout') {
    try { if (-not $p.HasExited) { $p.Kill() } } catch { }
    $got = if ($sb.Length -gt 0) { "partial output ($($sb.Length) chars)" } else { 'no output' }
    Fail "${JsonPath}: Browser timed out after $TimeoutSec seconds ($got; adjust with -TimeoutSec. $Browser stderr: $(Get-ErrTail $errRead))"
  }
  $text = $sb.ToString()
  $m = [regex]::Match($text, '(?s)<pre id="pjp-export">(.*?)</pre>')
  $fields = @{}
  if ($m.Success) {
    foreach ($line in ($m.Groups[1].Value -split "`n")) {
      $line = $line.TrimEnd("`r")
      $i = $line.IndexOf(' ')
      if ($i -lt 0) { $fields[$line] = '' } elseif (-not $fields.ContainsKey($line.Substring(0, $i))) { $fields[$line.Substring(0, $i)] = $line.Substring($i + 1) }
    }
  }
  if (-not $fields.ContainsKey('done')) {
    Fail "${JsonPath}: Failed to read export result ($Browser stderr: $(Get-ErrTail $errRead))"
  }
  if ($fields.ContainsKey('error')) {
    Fail ("${JsonPath}: " + $utf8.GetString([Convert]::FromBase64String($fields['error'])))
  }
  return $fields
}

try {
  # The view to export (also measured by -Align): layer filter, language, routing.
  $extraHash = ''
  if ($PSBoundParameters.ContainsKey('Layers')) { $extraHash += ";layers=$Layers" }
  if ($NoBase) { $extraHash += ';base=0' }
  if ($Hidden) { $extraHash += ";hidden=$Hidden" }
  if ($Lang) { $extraHash += ";lang=$Lang" }
  if ($Legend) { $extraHash += ';legend=1' }
  if ($NoLegend) { $extraHash += ';legend=0' }
  if ($Route) { $extraHash += ';route' }

  $frameArg = $null
  if ($Align) {
    $x0 = $null; $y0 = $null; $x1 = $null; $y1 = $null
    foreach ($j in $paths) {
      $f = Invoke-Page $j "pjp-export;measure$extraHash"
      $b = $f['box'] -split ' ' | ForEach-Object { [int]$_ }
      if ($null -eq $x0) { $x0 = $b[0]; $y0 = $b[1]; $x1 = $b[0] + $b[2]; $y1 = $b[1] + $b[3] }
      else {
        $x0 = [Math]::Min($x0, $b[0]); $y0 = [Math]::Min($y0, $b[1])
        $x1 = [Math]::Max($x1, $b[0] + $b[2]); $y1 = [Math]::Max($y1, $b[1] + $b[3])
      }
    }
    $frameArg = "$x0,$y0,$($x1 - $x0),$($y1 - $y0)"
    Write-Output "# aligned frame: x $x0, y $y0, w $($x1 - $x0), h $($y1 - $y0)"
  }

  if ($WriteJson) { $extraHash += ';write' }

  $pngs = @()
  $sizes = @()
  for ($i = 0; $i -lt $paths.Count; $i++) {
    $j = $paths[$i]
    $name = $names[$i]
    $dir = if ($Out) { $Out } else { Split-Path -Parent $j }
    if ($frameArg) {
      $f = Invoke-Page $j "pjp-export;scale=$Scale;frame=$frameArg$extraHash"
    }
    else {
      $f = Invoke-Page $j "pjp-export;scale=$Scale$extraHash"
    }
    if (($frameArg -or $WriteJson) -and $f['json'] -ne '-') {
      [IO.File]::WriteAllBytes($j, [Convert]::FromBase64String($f['json']))
      Write-Output "$j (updated $($f['changed']))"
      $htmlPath = [IO.Path]::ChangeExtension($j, '.html')
      if (Test-Path -LiteralPath $htmlPath -PathType Leaf) {
        & $buildPs1 $j $htmlPath | Out-Null
        Write-Output "$htmlPath (rebuilt)"
      }
    }
    $svgPath = Join-Path $dir "$name.svg"
    $pngPath = Join-Path $dir "$name.png"
    [IO.File]::WriteAllBytes($svgPath, [Convert]::FromBase64String($f['svg']))
    [IO.File]::WriteAllBytes($pngPath, [Convert]::FromBase64String($f['png']))
    $pngs += $pngPath
    $sizes += $f['size']
    Write-Output $svgPath
    Write-Output "$pngPath ($($f['size'] -replace ' ', 'x') px, frame $($f['frame']))"
  }

  if ($Compare) {
    if (@($sizes | Select-Object -Unique).Count -gt 1) {
      [Console]::Error.WriteLine("# Note: image sizes differ ($($sizes -join ', ')). Use -Align or a shared frame in JSON to align them.")
    }
    $items = @()
    for ($i = 0; $i -lt $pngs.Count; $i++) {
      $n = $names[$i].Replace('\', '\\').Replace('"', '\"')
      $items += '{"name":"' + $n + '","png":"data:image/png;base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($pngs[$i])) + '"}'
    }
    $tplPath = Join-Path $here '..\assets\compare.html'
    $tpl = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $tplPath).ProviderPath, $utf8).TrimEnd([char[]]"`r`n")
    $mark = '__PJPD_COMPARE_IMAGES__'
    $k = $tpl.IndexOf($mark)
    if ($k -lt 0) { Fail "Template missing placeholder ${mark}: $tplPath" }
    $cmpDir = if ($Out) { $Out } else { Split-Path -Parent $paths[0] }
    $cmpPath = Join-Path $cmpDir 'compare.html'
    [IO.File]::WriteAllText($cmpPath, $tpl.Substring(0, $k) + '[' + ($items -join ',') + ']' + $tpl.Substring($k + $mark.Length) + "`n", $utf8)
    Write-Output $cmpPath
  }
}
finally {
  Stop-Leftover
  Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
}
