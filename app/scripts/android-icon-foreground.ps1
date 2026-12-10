# Android adaptive-icon foregrounds for Kaori, from the icon master. Run after `npx tauri icon`
# (which writes them too large):
#
#   powershell -File app/scripts/android-icon-foreground.ps1
#
# An adaptive icon's foreground is 108 dp, but launchers show only the middle 72 dp (and
# mask that to a circle or squircle). `tauri icon` scales the whole master to 108 dp, so the
# sphere is cropped in and comes out half again too large. Here the master is fitted to the
# visible 72 dp and padded with the app's background, so the phone icon has the sphere at
# the same size as the desktop icon.

Add-Type -AssemblyName System.Drawing

$master = Join-Path $PSScriptRoot '..\src-tauri\icons\source\master-square-1024.png'
$res = Join-Path $PSScriptRoot '..\src-tauri\gen\android\app\src\main\res'
$sizes = @{ 'mdpi' = 108; 'hdpi' = 162; 'xhdpi' = 216; 'xxhdpi' = 324; 'xxxhdpi' = 432 }

$src = [System.Drawing.Image]::FromFile((Resolve-Path $master).Path)
foreach ($density in $sizes.Keys) {
    $n = $sizes[$density]
    $visible = [int][math]::Round($n * 72 / 108)
    $offset = [int](($n - $visible) / 2)
    $bmp = New-Object System.Drawing.Bitmap $n, $n
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#161618'))
    $g.DrawImage($src, $offset, $offset, $visible, $visible)
    $g.Dispose()
    $out = Join-Path (Resolve-Path $res).Path "mipmap-$density\ic_launcher_foreground.png"
    $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    "wrote $out"
}
$src.Dispose()
