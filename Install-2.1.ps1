# Quick Tools Pro: installs this folder as the "Quick Tool Pro 2.1" panel for
# the current Windows user. No admin needed. Run it again after updating the
# files (git pull) to refresh the panel. The released 2.0 panel is not touched.
# Earlier installs of this panel (the old "(dev)" one) are removed first.
param(
    [string]$Dest = (Join-Path $env:APPDATA "Adobe\CEP\extensions\com.xcmotion.quicktoolpro.v21"),
    [string]$RegRoot = "HKCU:\Software\Adobe"
)
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$id = "com.xcmotion.quicktoolpro.v21"

try {
    foreach ($need in @("CSXS\manifest.xml", "index.html", "jsx\QuickToolsPro2.0.jsx")) {
        if (-not (Test-Path -LiteralPath (Join-Path $src $need))) { throw "Missing $need next to this script." }
    }

    # Remove earlier installs of this panel: the old "(dev)" folder, and any
    # other folder that already carries the 2.1 ID (two copies would clash).
    $parent = Split-Path -Parent $Dest
    if (Test-Path -LiteralPath $parent) {
        foreach ($d in Get-ChildItem -LiteralPath $parent -Directory) {
            if ($d.FullName -eq $Dest) { continue }
            $mf = Join-Path $d.FullName "CSXS\manifest.xml"
            $old = $d.Name -eq "com.xcmotion.quicktoolpro.dev"
            if (-not $old -and (Test-Path -LiteralPath $mf)) {
                $old = ([IO.File]::ReadAllText($mf)) -match ('ExtensionBundleId="' + [regex]::Escape($id) + '"')
            }
            if ($old) {
                Remove-Item -LiteralPath $d.FullName -Recurse -Force
                Write-Host "Removed old install: $($d.FullName)"
            }
        }
    }

    if (Test-Path -LiteralPath $Dest) { Remove-Item -LiteralPath $Dest -Recurse -Force }
    New-Item -ItemType Directory -Path $Dest -Force | Out-Null
    foreach ($item in @("CSXS", "client", "icons", "js", "jsx", "index.html")) {
        Copy-Item -LiteralPath (Join-Path $src $item) -Destination $Dest -Recurse -Force
    }

    # Own ID, debug port and menu name, so it can sit next to the released 2.0 panel.
    $mf = Join-Path $Dest "CSXS\manifest.xml"
    $x = [IO.File]::ReadAllText($mf)
    $x = $x.Replace('ExtensionBundleId="com.xcmotion.quicktoolpro"', 'ExtensionBundleId="' + $id + '"')
    $x = $x.Replace('ExtensionBundleName="Quick Tools Pro 2.0"', 'ExtensionBundleName="Quick Tools Pro 2.1"')
    $x = $x.Replace('Id="com.xcmotion.quicktoolpro"', 'Id="' + $id + '.panel"')
    $x = $x.Replace('Port="8088"', 'Port="8090"')
    $x = $x.Replace('<Menu>Quick Tool Pro 2.0</Menu>', '<Menu>Quick Tool Pro 2.1</Menu>')
    if ($x -notmatch 'quicktoolpro\.v21\.panel' -or $x -notmatch 'Quick Tool Pro 2\.1</Menu>') { throw "Could not update CSXS\manifest.xml" }
    [IO.File]::WriteAllText($mf, $x, (New-Object Text.UTF8Encoding($false)))

    # Let After Effects load unsigned panels (CSXS 9 = AE 2019, newer ones included).
    foreach ($v in 9..30) {
        $key = "$RegRoot\CSXS.$v"
        if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
        Set-ItemProperty -Path $key -Name PlayerDebugMode -Value "1" -Type String
    }

    Write-Host ""
    Write-Host "Installed: $Dest" -ForegroundColor Green
    Write-Host ""
    Write-Host "Restart After Effects, then open:"
    Write-Host "  Window > Extensions > Quick Tool Pro 2.1"
    Write-Host ""
} catch {
    Write-Host ""
    Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
    Write-Host ""
    exit 1
}
