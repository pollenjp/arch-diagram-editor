#Requires -Version 7
# Makes the Windows portable release asset, pjpd-windows-x86_64.zip, and its SHA-256 file
# (the format of sha256sum, ASCII, with an LF line end).
#
# The zip holds one root folder, pjpd-windows-x86_64/:
#
#   pjpd-app.exe        Tauri v2 native desktop editor
#   pjpd-open.exe       windowless .json dispatcher
#   pjpd.exe            per-user HKCU registration and launcher CLI
#   README.md, README.ja.md, LICENSE
#   examples\*.pjpdjson all root examples/*.json staged as read-only .pjpdjson files
#
# The release workflow attaches the zip to the draft release; ci.yml runs the same script on
# every pull request so packaging regressions fail before tagging.
#
#   pwsh -File .github/scripts/windows-dist.ps1 -BinDir app\target\release -Out dist
param(
  [Parameter(Mandatory)] [string] $BinDir,
  [Parameter(Mandatory)] [string] $Out
)
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path "$PSScriptRoot/../..").Path
$name = 'pjpd-windows-x86_64'
$bins = @('pjpd-app.exe', 'pjpd-open.exe', 'pjpd.exe')
$docs = @('README.md', 'README.ja.md', 'LICENSE')

function Resolve-WorkspaceVersion([string] $RootDir) {
  $toml = Join-Path $RootDir 'app/Cargo.toml'
  $inWorkspacePkg = $false
  foreach ($line in Get-Content -LiteralPath $toml) {
    if ($line -match '^\[') {
      $inWorkspacePkg = ($line.Trim() -eq '[workspace.package]')
      continue
    }
    if ($inWorkspacePkg -and $line -match '^version\s*=\s*"(\d+\.\d+\.\d+)"') {
      return $Matches[1]
    }
  }
  throw "Could not find [workspace.package] version in $toml"
}

$version = Resolve-WorkspaceVersion -RootDir $root
$BinDir = (Resolve-Path -LiteralPath $BinDir).Path
foreach ($b in $bins) {
  $p = Join-Path $BinDir $b
  if (-not (Test-Path -LiteralPath $p)) { throw "Missing binary: $p" }
}

$exampleSources = @(Get-ChildItem -LiteralPath (Join-Path $root 'examples') -Filter '*.json' -File | Sort-Object Name)
if ($exampleSources.Count -eq 0) {
  throw "No examples/*.json files found under $root"
}

New-Item -ItemType Directory -Force -Path $Out | Out-Null
$Out = (Resolve-Path -LiteralPath $Out).Path
$stage = Join-Path $Out $name
if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
New-Item -ItemType Directory -Path (Join-Path $stage 'examples') | Out-Null

try {
  foreach ($b in $bins) {
    Copy-Item -LiteralPath (Join-Path $BinDir $b) -Destination (Join-Path $stage $b)
  }
  foreach ($d in $docs) {
    Copy-Item -LiteralPath (Join-Path $root $d) -Destination (Join-Path $stage $d)
  }
  $exampleNames = @()
  foreach ($ex in $exampleSources) {
    $outName = "$($ex.BaseName).pjpdjson"
    Copy-Item -LiteralPath $ex.FullName -Destination (Join-Path (Join-Path $stage 'examples') $outName)
    $exampleNames += $outName
  }

  # Verify the staged pjpd.exe reports the version from app/Cargo.toml.
  $exeVersion = (& (Join-Path $stage 'pjpd.exe') --version) -join "`n"
  if ($LASTEXITCODE -ne 0) { throw "pjpd.exe --version exited with $LASTEXITCODE" }
  if ($exeVersion.Trim() -ne "pjpd $version") {
    throw "pjpd.exe reported '$($exeVersion.Trim())', expected 'pjpd $version'"
  }

  $zip = Join-Path $Out "$name.zip"
  if (Test-Path -LiteralPath $zip) { Remove-Item -Force -LiteralPath $zip }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  # includeBaseDirectory: entries are pjpd-windows-x86_64/<file>, with / as the separator on pwsh 7
  [IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $true)

  # Exact 1:1 entry verification (no missing or unexpected files)
  $want = @(
    $bins
    $docs
    $exampleNames | ForEach-Object { "examples/$_" }
  ) | ForEach-Object { "$name/$_" } | Sort-Object

  $archive = [IO.Compression.ZipFile]::OpenRead($zip)
  try {
    $have = @($archive.Entries | Where-Object { -not $_.FullName.EndsWith('/') } | ForEach-Object { $_.FullName }) | Sort-Object
  } finally {
    $archive.Dispose()
  }
  if (Compare-Object $want $have) {
    throw "Unexpected entries in ${name}.zip.`nExpected: $($want -join ', ')`nActual:   $($have -join ', ')"
  }

  $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLower()
  [IO.File]::WriteAllText("$zip.sha256", "$hash  $name.zip`n", [Text.Encoding]::ASCII)
  $lines = @("${name}.zip ($version) SHA-256: $hash", '', 'Entries:', '') + ($have | ForEach-Object { "- ``$_``" })
  $lines -join "`n"
  if ($env:GITHUB_STEP_SUMMARY) { ($lines + '') -join "`n" | Add-Content -Path $env:GITHUB_STEP_SUMMARY -Encoding utf8 }
} finally {
  if (Test-Path -LiteralPath $stage) { Remove-Item -Recurse -Force -LiteralPath $stage }
}
