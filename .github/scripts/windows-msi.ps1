#Requires -Version 7
# Makes the Windows per-user MSI release asset, pjpd-windows-x86_64.msi, and its SHA-256 file
# (the format of sha256sum, ASCII, with an LF line end), using WiX Toolset v3 (preinstalled on
# GitHub's windows-2025 runners).
#
# Embeds the exact same 1:1 files as pjpd-windows-x86_64.zip (.github/scripts/windows-dist.ps1)
# in a strictly per-user x64 MSI (design: docs/superpowers/specs/2026-12-22-windows-release-installer-design.md).
#
#   pwsh -File .github/scripts/windows-msi.ps1 -BinDir app\target\release -Out dist
param(
  [Parameter(Mandatory)] [string] $BinDir,
  [Parameter(Mandatory)] [string] $Out,
  [string] $Version = '',
  [string] $WixBin = ''
)
$ErrorActionPreference = 'Stop'

$root = (Resolve-Path "$PSScriptRoot/../..").Path
$name = 'pjpd-windows-x86_64'
$bins = @('pjpd-app.exe', 'pjpd-open.exe', 'pjpd.exe')
$docs = @('README.md', 'README.ja.md', 'LICENSE')

function Resolve-ProductVersion([string] $RootDir, [string] $Override) {
  if ($Override) {
    if ($Override -notmatch '^\d+\.\d+\.\d+$') {
      throw "MSI ProductVersion must be X.Y.Z, got '$Override'"
    }
    return $Override
  }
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

function Resolve-WixBin([string] $Override) {
  $candidates = @()
  if ($Override) { $candidates += $Override }
  if ($env:WIX) { $candidates += (Join-Path $env:WIX 'bin') }
  $candidates += 'C:\Program Files (x86)\WiX Toolset v3.14\bin'
  $cmd = Get-Command candle.exe -ErrorAction SilentlyContinue
  if ($cmd) { $candidates += (Split-Path -Parent $cmd.Source) }
  foreach ($dir in $candidates) {
    if ($dir -and (Test-Path -LiteralPath (Join-Path $dir 'candle.exe')) -and (Test-Path -LiteralPath (Join-Path $dir 'light.exe'))) {
      return (Resolve-Path -LiteralPath $dir).Path
    }
  }
  throw "WiX Toolset v3 (candle.exe and light.exe) not found. Checked: $($candidates -join ', ')"
}

function Write-ExamplesWxs([string] $OutPath, [string[]] $ExampleFiles) {
  $seenIds = @{}
  $fileLines = [System.Collections.Generic.List[string]]::new()
  foreach ($fileName in $ExampleFiles) {
    $stem = [IO.Path]::GetFileNameWithoutExtension($fileName)
    $sanitized = $stem -replace '[^A-Za-z0-9_]', '_'
    $id = "Example_$sanitized"
    if ($id.Length -gt 72) {
      throw "Generated WiX File Id '$id' exceeds 72 characters for '$fileName'"
    }
    if ($seenIds.ContainsKey($id)) {
      throw "Duplicate WiX File Id '$id' for '$fileName' and '$($seenIds[$id])'"
    }
    $seenIds[$id] = $fileName
    $escapedFile = [Security.SecurityElement]::Escape($fileName)
    $fileLines.Add("        <File Id=`"$id`" Source=`"`$(var.StageDir)\examples\$escapedFile`" KeyPath=`"no`" />")
  }

  $xml = @"
<?xml version="1.0" encoding="UTF-8"?>
<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi">
  <Fragment>
    <ComponentGroup Id="ExamplesComponents">
      <ComponentRef Id="ExamplesFilesComp" />
    </ComponentGroup>

    <DirectoryRef Id="EXAMPLESDIR">
      <Component Id="ExamplesFilesComp" Guid="0567D344-3C92-41EB-A9E2-6A4C2D932731">
$($fileLines -join "`n")
        <RemoveFolder Id="RemoveExamplesDir" Directory="EXAMPLESDIR" On="uninstall" />
        <RegistryValue Root="HKCU"
                       Key="Software\pollenjp\pJPD"
                       Name="ExampleFiles"
                       Type="integer"
                       Value="1"
                       KeyPath="yes" />
      </Component>
    </DirectoryRef>
  </Fragment>
</Wix>
"@
  [IO.File]::WriteAllText($OutPath, "$xml`n", [Text.UTF8Encoding]::new($false))
}

$productVersion = Resolve-ProductVersion -RootDir $root -Override $Version
$wix = Resolve-WixBin -Override $WixBin
$candle = Join-Path $wix 'candle.exe'
$light = Join-Path $wix 'light.exe'

$wxs = Join-Path $root 'installer/windows/pjpd.wxs'
$licenseRtf = Join-Path $root 'installer/windows/LICENSE.rtf'
$appIcon = Join-Path $root 'app/crates/pjpd-app/icons/icon.ico'
if (-not (Test-Path -LiteralPath $wxs)) { throw "Missing WiX source: $wxs" }
if (-not (Test-Path -LiteralPath $licenseRtf)) { throw "Missing license RTF: $licenseRtf" }
if (-not (Test-Path -LiteralPath $appIcon)) { throw "Missing app icon: $appIcon" }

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

$work = Join-Path $Out "$name-msi-work"
$stage = Join-Path $work 'stage'
if (Test-Path -LiteralPath $work) { Remove-Item -Recurse -Force -LiteralPath $work }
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

  # Verify the staged pjpd.exe reports the matching version before embedding it.
  $exeVersion = (& (Join-Path $stage 'pjpd.exe') --version) -join "`n"
  if ($LASTEXITCODE -ne 0) { throw "pjpd.exe --version exited with $LASTEXITCODE" }
  if ($exeVersion.Trim() -ne "pjpd $productVersion") {
    throw "pjpd.exe reported '$($exeVersion.Trim())', expected 'pjpd $productVersion'"
  }

  $examplesWxs = Join-Path $work 'examples.wxs'
  Write-ExamplesWxs -OutPath $examplesWxs -ExampleFiles $exampleNames

  $pjpdWixobj = Join-Path $work 'pjpd.wixobj'
  $examplesWixobj = Join-Path $work 'examples.wixobj'
  $msi = Join-Path $Out "$name.msi"
  $wixpdb = Join-Path $work "$name.wixpdb"
  if (Test-Path -LiteralPath $msi) { Remove-Item -Force -LiteralPath $msi }

  & $candle -nologo -wx -arch x64 `
    "-dProductVersion=$productVersion" `
    "-dStageDir=$stage" `
    "-dLicenseRtf=$licenseRtf" `
    "-dAppIcon=$appIcon" `
    -out "$work\" `
    $wxs $examplesWxs
  if ($LASTEXITCODE -ne 0) { throw "candle.exe failed with exit code $LASTEXITCODE" }

  # ICE91 warns that per-user profile directories (LocalAppDataFolder) do not vary with ALLUSERS;
  # expected for a strictly per-user installer (InstallScope="perUser"). All other ICEs stay fatal (-wx).
  & $light -nologo -wx -ext WixUIExtension -ext WixUtilExtension -sice:ICE91 -pdbout $wixpdb -out $msi $pjpdWixobj $examplesWixobj
  if ($LASTEXITCODE -ne 0) { throw "light.exe failed with exit code $LASTEXITCODE" }

  # Verify the built MSI's ProductVersion, ProductName, per-user scope, ARPPRODUCTICON,
  # and feature default levels via msi.dll.
  if (-not ('PjpdMsiReader' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class PjpdMsiReader {
  [DllImport("msi.dll", CharSet = CharSet.Unicode)]
  static extern uint MsiOpenDatabaseW(string szDatabasePath, IntPtr szPersist, out IntPtr phDatabase);
  [DllImport("msi.dll", CharSet = CharSet.Unicode)]
  static extern uint MsiDatabaseOpenViewW(IntPtr hDatabase, string szQuery, out IntPtr phView);
  [DllImport("msi.dll")]
  static extern uint MsiViewExecute(IntPtr hView, IntPtr hRecord);
  [DllImport("msi.dll")]
  static extern uint MsiViewFetch(IntPtr hView, out IntPtr phRecord);
  [DllImport("msi.dll", CharSet = CharSet.Unicode)]
  static extern uint MsiRecordGetStringW(IntPtr hRecord, int iField, StringBuilder szValueBuf, ref int pcchValueBuf);
  [DllImport("msi.dll")]
  static extern uint MsiCloseHandle(IntPtr hAny);

  public static string QuerySingle(string msiPath, string sql) {
    IntPtr db = IntPtr.Zero, view = IntPtr.Zero, rec = IntPtr.Zero;
    try {
      uint r = MsiOpenDatabaseW(msiPath, IntPtr.Zero, out db);
      if (r != 0) throw new InvalidOperationException("MsiOpenDatabaseW failed: " + r);
      r = MsiDatabaseOpenViewW(db, sql, out view);
      if (r != 0) throw new InvalidOperationException("MsiDatabaseOpenViewW failed: " + r);
      r = MsiViewExecute(view, IntPtr.Zero);
      if (r != 0) throw new InvalidOperationException("MsiViewExecute failed: " + r);
      r = MsiViewFetch(view, out rec);
      if (r == 259) return null; // ERROR_NO_MORE_ITEMS
      if (r != 0) throw new InvalidOperationException("MsiViewFetch failed: " + r);
      int len = 0;
      r = MsiRecordGetStringW(rec, 1, null, ref len);
      if (r != 0 && r != 234) throw new InvalidOperationException("MsiRecordGetStringW (size) failed: " + r);
      var sb = new StringBuilder(len + 1);
      len = sb.Capacity;
      r = MsiRecordGetStringW(rec, 1, sb, ref len);
      if (r != 0) throw new InvalidOperationException("MsiRecordGetStringW failed: " + r);
      return sb.ToString();
    } finally {
      if (rec != IntPtr.Zero) MsiCloseHandle(rec);
      if (view != IntPtr.Zero) MsiCloseHandle(view);
      if (db != IntPtr.Zero) MsiCloseHandle(db);
    }
  }

  public static string GetProperty(string msiPath, string propName) {
    return QuerySingle(msiPath, "SELECT Value FROM Property WHERE Property='" + propName.Replace("'", "''") + "'");
  }

  public static string GetFeatureLevel(string msiPath, string featureName) {
    return QuerySingle(msiPath, "SELECT Level FROM Feature WHERE Feature='" + featureName.Replace("'", "''") + "'");
  }
}
'@
  }

  $gotVersion = [PjpdMsiReader]::GetProperty($msi, 'ProductVersion')
  $gotName = [PjpdMsiReader]::GetProperty($msi, 'ProductName')
  $gotAllUsers = [PjpdMsiReader]::GetProperty($msi, 'ALLUSERS')
  $gotArpIcon = [PjpdMsiReader]::GetProperty($msi, 'ARPPRODUCTICON')
  $gotDispatcherLevel = [PjpdMsiReader]::GetFeatureLevel($msi, 'JsonDispatcher')
  $gotCoreLevel = [PjpdMsiReader]::GetFeatureLevel($msi, 'Core')
  $gotPathLevel = [PjpdMsiReader]::GetFeatureLevel($msi, 'PathExe')
  $gotStartMenuLevel = [PjpdMsiReader]::GetFeatureLevel($msi, 'StartMenuShortcut')
  $gotDesktopLevel = [PjpdMsiReader]::GetFeatureLevel($msi, 'DesktopShortcut')

  if ($gotVersion -ne $productVersion) { throw "MSI ProductVersion is '$gotVersion', expected '$productVersion'" }
  if ($gotName -ne 'pJPD') { throw "MSI ProductName is '$gotName', expected 'pJPD'" }
  if ($gotAllUsers) { throw "MSI defines ALLUSERS='$gotAllUsers'; must be strictly per-user" }
  if ($gotArpIcon -ne 'PjpdIcon.ico') { throw "MSI ARPPRODUCTICON is '$gotArpIcon', expected 'PjpdIcon.ico'" }
  if ($gotCoreLevel -ne '1') { throw "MSI Feature Core Level is '$gotCoreLevel', expected '1'" }
  if ($gotDispatcherLevel -ne '1') { throw "MSI Feature JsonDispatcher Level is '$gotDispatcherLevel', expected '1' (enabled by default)" }
  if ($gotPathLevel -ne '1') { throw "MSI Feature PathExe Level is '$gotPathLevel', expected '1'" }
  if ($gotStartMenuLevel -ne '1') { throw "MSI Feature StartMenuShortcut Level is '$gotStartMenuLevel', expected '1'" }
  if ($gotDesktopLevel -ne '1000') { throw "MSI Feature DesktopShortcut Level is '$gotDesktopLevel', expected '1000'" }

  $hash = (Get-FileHash -LiteralPath $msi -Algorithm SHA256).Hash.ToLower()
  [IO.File]::WriteAllText("$msi.sha256", "$hash  $name.msi`n", [Text.Encoding]::ASCII)
  $lines = @(
    "${name}.msi ($productVersion) SHA-256: $hash"
    "Bundled examples: $($exampleNames.Count)"
  )
  $lines -join "`n"
  if ($env:GITHUB_STEP_SUMMARY) { ($lines + '') -join "`n" | Add-Content -Path $env:GITHUB_STEP_SUMMARY -Encoding utf8 }
} finally {
  if (Test-Path -LiteralPath $work) { Remove-Item -Recurse -Force -LiteralPath $work }
}
