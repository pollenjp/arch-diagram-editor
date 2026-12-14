# Build a standalone architecture diagram editor HTML file from a diagram JSON
# and the shared template (index.html), with every examples/*.json as the
# samples of the Samples dropdown. Byte-identical output to scripts/build.sh.
#
#   powershell -ExecutionPolicy Bypass -File scripts/build.ps1 <diagram>.json [<output>.html]
#
# Saved with UTF-8 BOM (EF BB BF) for Windows PowerShell 5.1 compatibility.
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$JsonPath,
  [Parameter(Position = 1)][string]$OutPath
)
$ErrorActionPreference = 'Stop'

$mark = '__ARCH_DIAGRAM_JSON__'
$samplesMark = '__ARCH_SAMPLES_JSON__'
$tplPath = Join-Path (Split-Path -Parent $PSCommandPath) '..\index.html'
$examplesDir = Join-Path (Split-Path -Parent $PSCommandPath) '..\examples'
if (-not (Test-Path -LiteralPath $JsonPath -PathType Leaf)) {
  [Console]::Error.WriteLine("Diagram JSON not found: $JsonPath")
  exit 1
}
$jsonFull = (Resolve-Path -LiteralPath $JsonPath).ProviderPath
if (-not $OutPath) {
  $OutPath = [IO.Path]::ChangeExtension($jsonFull, '.html')
}
$utf8 = New-Object System.Text.UTF8Encoding $false
$tpl = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $tplPath).ProviderPath, $utf8).TrimEnd([char[]]"`r`n")
$json = [IO.File]::ReadAllText($jsonFull, $utf8).TrimEnd([char[]]"`r`n")
if (-not $json.Trim()) {
  [Console]::Error.WriteLine("Diagram JSON is empty: $JsonPath")
  exit 1
}
$i = $tpl.IndexOf($mark)
if ($i -lt 0 -or $tpl.IndexOf($mark, $i + $mark.Length) -ge 0) {
  [Console]::Error.WriteLine("Template must contain exactly one $mark placeholder: $tplPath")
  exit 1
}
$j = $tpl.IndexOf($samplesMark)
if ($j -lt $i -or $tpl.IndexOf($samplesMark, $j + $samplesMark.Length) -ge 0) {
  [Console]::Error.WriteLine("Template must contain exactly one $samplesMark placeholder after ${mark}: $tplPath")
  exit 1
}
# The samples: examples/<name>.json with a plain name, not empty, BOM and trailing line breaks stripped, in byte order of
# the file names (like LC_ALL=C sort in build.sh).
$samples = New-Object System.Text.StringBuilder
[void]$samples.Append('{')
if (Test-Path -LiteralPath $examplesDir -PathType Container) {
  [string[]]$names = @(Get-ChildItem -LiteralPath $examplesDir -File | Where-Object { $_.Name -cmatch '\.json$' } | ForEach-Object { $_.Name })
  [Array]::Sort($names, [StringComparer]::Ordinal)
  $sep = ''
  foreach ($fileName in $names) {
    $sampleName = $fileName.Substring(0, $fileName.Length - 5)
    if ($sampleName -cnotmatch '^[A-Za-z0-9._-]+$') { continue }
    $sample = [IO.File]::ReadAllText((Join-Path $examplesDir $fileName), $utf8).TrimEnd([char[]]"`r`n")
    if (-not $sample.Trim()) { continue }
    [void]$samples.Append($sep + '"' + $sampleName + '":' + $sample)
    $sep = ','
  }
}
[void]$samples.Append('}')
$lt = '\' + 'u003c'
$html = $tpl.Substring(0, $i) + $json.Replace('<', $lt) + $tpl.Substring($i + $mark.Length, $j - $i - $mark.Length) +
  $samples.ToString().Replace('<', $lt) + $tpl.Substring($j + $samplesMark.Length) + "`n"
if (-not [IO.Path]::IsPathRooted($OutPath)) {
  $OutPath = Join-Path (Get-Location).ProviderPath $OutPath
}
$outFull = [IO.Path]::GetFullPath($OutPath)
[IO.File]::WriteAllText($outFull, $html, $utf8)
Write-Output $outFull
