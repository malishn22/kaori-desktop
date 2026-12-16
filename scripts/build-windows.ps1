# Builds the Windows installer. Run with: npm run bundle:windows
. (Join-Path $PSScriptRoot 'common-windows.ps1')

Set-Location $Desktop
Invoke-Checked 'Building Kaori (a few minutes)' { npm.cmd run tauri build -- --bundles nsis }

$installer = Get-ChildItem (Join-Path $Desktop 'src-tauri\target\release\bundle\nsis\*-setup.exe') |
    Sort-Object LastWriteTime | Select-Object -Last 1
Write-Host "`nInstaller: $($installer.FullName)"
Write-Host 'It is not signed, so Windows may warn before running it: More info > Run anyway.'
