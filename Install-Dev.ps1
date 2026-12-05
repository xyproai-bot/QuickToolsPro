# Quick Tools Pro: installs this folder as the "Quick Tool Pro 2.0 (dev)" panel
# for the current Windows user. No admin needed. Run it again after updating
# the files (git pull) to refresh the panel. The released panel is not touched.
param(
    [string]$Dest = (Join-Path $env:APPDATA "Adobe\CEP\extensions\com.xcmotion.quicktoolpro.dev"),
    [string]$RegRoot = "HKCU:\Software\Adobe"
)
$ErrorActionPreference = "Stop"
$src = Split-Path -Parent $MyInvocation.MyCommand.Path

try {
    foreach ($need in @("CSXS\manifest.xml", "index.html", "jsx\QuickToolsPro2.0.jsx")) {
        if (-not (Test-Path -LiteralPath (Join-Path $src $need))) { throw "Missing $need next to this script." }
    }

    if (Test-Path -LiteralPath $Dest) { Remove-Item -LiteralPath $Dest -Recurse -Force }
    New-Item -ItemType Directory -Path $Dest -Force | Out-Null
    foreach ($item in @("CSXS", "client", "icons", "js", "jsx", "index.html")) {
        Copy-Item -LiteralPath (Join-Path $src $item) -Destination $Dest -Recurse -Force
    }

    # Own ID, debug port and menu name, so it can sit next to the released panel.
    $mf = Join-Path $Dest "CSXS\manifest.xml"
    $x = [IO.File]::ReadAllText($mf)
    $x = $x.Replace('ExtensionBundleId="com.xcmotion.quicktoolpro"', 'ExtensionBundleId="com.xcmotion.quicktoolpro.dev"')
    $x = $x.Replace('ExtensionBundleName="Quick Tools Pro 2.0"', 'ExtensionBundleName="Quick Tools Pro 2.0 (dev)"')
    $x = $x.Replace('Id="com.xcmotion.quicktoolpro"', 'Id="com.xcmotion.quicktoolpro.dev.panel"')
    $x = $x.Replace('Port="8088"', 'Port="8089"')
    $x = $x.Replace('<Menu>Quick Tool Pro 2.0</Menu>', '<Menu>Quick Tool Pro 2.0 (dev)</Menu>')
    if ($x -notmatch 'quicktoolpro\.dev\.panel' -or $x -notmatch '\(dev\)</Menu>') { throw "Could not update CSXS\manifest.xml" }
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
    Write-Host "Restart After Effects (or close and reopen the panel), then open:"
    Write-Host "  Window > Extensions > Quick Tool Pro 2.0 (dev)"
    Write-Host ""
} catch {
    Write-Host ""
    Write-Host ("ERROR: " + $_.Exception.Message) -ForegroundColor Red
    Write-Host ""
    exit 1
}
