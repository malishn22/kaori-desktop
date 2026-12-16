# The dev loop on Windows: the app window with live reload, plus a watcher that rebuilds
# kaori-core when it changes. Run with: npm run dev:windows (anything after -- goes to tauri dev)
. (Join-Path $PSScriptRoot 'common-windows.ps1')

$watcher = Start-Process npm.cmd -ArgumentList "--prefix `"$Core`" run dev" -PassThru -NoNewWindow
try {
    Set-Location $Desktop
    npm.cmd run tauri dev -- @args
}
finally {
    # /T also ends the tsc it started; killing only npm would leave that running.
    taskkill /PID $watcher.Id /T /F | Out-Null
}
