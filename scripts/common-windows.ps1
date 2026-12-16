# Shared by dev-windows.ps1 and build-windows.ps1: checks the tools, installs what is missing
# or out of date, and builds kaori-core.
$ErrorActionPreference = 'Stop'
$Desktop = Split-Path $PSScriptRoot -Parent
$Core = Join-Path (Split-Path $Desktop -Parent) 'kaori-core'

function Invoke-Checked([string]$What, [scriptblock]$Command) {
    Write-Host "==> $What"
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "$What failed (exit code $LASTEXITCODE)" }
}

function Install-IfStale([string]$Dir) {
    $modules = Get-Item (Join-Path $Dir 'node_modules') -ErrorAction SilentlyContinue
    $lock = Get-Item (Join-Path $Dir 'package-lock.json')
    if (-not $modules -or $lock.LastWriteTime -gt $modules.LastWriteTime) {
        Invoke-Checked "Installing dependencies in $(Split-Path $Dir -Leaf)" { npm.cmd --prefix $Dir install --silent }
        (Get-Item (Join-Path $Dir 'node_modules')).LastWriteTime = Get-Date
    }
}

foreach ($tool in 'npm.cmd', 'cargo') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool not found. Install Node and Rust (https://rustup.rs)." }
}
if (-not (Test-Path $Core)) { throw "kaori-core must sit next to kaori-desktop: $Core" }

Install-IfStale $Core
Install-IfStale $Desktop
# The app loads kaori-core's dist/, not its source, so a stale build silently ships old code.
Invoke-Checked 'Building kaori-core' { npm.cmd --prefix $Core run build }
