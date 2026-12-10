# Draws Kaori's icon master, app/src-tauri/icons/source/master-square-1024.png: a lit sphere on
# the app's background, in the app's colours (app/src/index.css): background #161618, the clay
# accent #d98a6c. Full bleed and square; `npx tauri icon` (see README) makes every platform's
# sizes from it, the Android launcher icons included.
#
#   powershell -File app/scripts/draw-icon.ps1
#
# Windows PowerShell with System.Drawing (GDI+); geometry follows the earlier cream master:
# a 440 px sphere in the centre, lit from the upper left, with a faint halo.

Add-Type -AssemblyName System.Drawing

$size = 1024
$out = Join-Path $PSScriptRoot '..\src-tauri\icons\source\master-square-1024.png'

function Col([string]$hex, [int]$alpha = 255) {
    $c = [System.Drawing.ColorTranslator]::FromHtml($hex)
    [System.Drawing.Color]::FromArgb($alpha, $c.R, $c.G, $c.B)
}

$bmp = New-Object System.Drawing.Bitmap $size, $size
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear((Col '#161618'))

# Halo: the accent fading out into the background around the sphere.
$halo = New-Object System.Drawing.Drawing2D.GraphicsPath
$halo.AddEllipse(112, 112, 800, 800)
$haloBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush $halo
$haloBrush.CenterColor = Col '#d98a6c' 105
$haloBrush.SurroundColors = @(Col '#d98a6c' 0)
$blend = New-Object System.Drawing.Drawing2D.Blend 4
$blend.Positions = [single[]]@(0, 0.45, 0.75, 1)
$blend.Factors = [single[]]@(0, 0.15, 0.55, 1)
$haloBrush.Blend = $blend
$g.FillPath($haloBrush, $halo)

# Sphere: deeper clay at the rim, the accent across the body, a soft light upper left.
$sphere = New-Object System.Drawing.Drawing2D.GraphicsPath
$sphere.AddEllipse(292, 292, 440, 440)
$sphereBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush $sphere
$sphereBrush.CenterPoint = New-Object System.Drawing.PointF 455, 425
$colors = New-Object System.Drawing.Drawing2D.ColorBlend 4
$colors.Colors = @((Col '#a85d42'), (Col '#c97a5c'), (Col '#d98a6c'), (Col '#f1c2ad'))
$colors.Positions = [single[]]@(0, 0.18, 0.5, 1)
$sphereBrush.InterpolationColors = $colors
$g.FillPath($sphereBrush, $sphere)

$g.Dispose()
$bmp.Save((Resolve-Path (Split-Path $out)).Path + '\' + (Split-Path $out -Leaf), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
"wrote $out"
