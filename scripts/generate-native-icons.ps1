# Build store icons and splash screens from the existing PWA artwork.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$web = Join-Path $root "web"
$srcPath = Join-Path $web "public\pwa-512.png"
$src = [System.Drawing.Image]::FromFile($srcPath)
$paper = [System.Drawing.ColorTranslator]::FromHtml("#ECE3D0")

function Save-Png([System.Drawing.Bitmap]$bmp, [string]$path) {
  $dir = Split-Path -Parent $path
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
}

function New-Canvas([int]$w, [int]$h, [System.Drawing.Color]$bg) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear($bg)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  return @{ Bmp = $bmp; G = $g }
}

function Draw-Fit($g, $img, [int]$canvas, [double]$scale) {
  $side = [int]($canvas * $scale)
  $x = [int](($canvas - $side) / 2)
  $y = [int](($canvas - $side) / 2)
  $g.DrawImage($img, $x, $y, $side, $side)
}

# iOS marketing icon: full-bleed artwork, no transparency.
$ios = New-Canvas 1024 1024 $paper
$ios.G.DrawImage($src, 0, 0, 1024, 1024)
$ios.G.Dispose()
Save-Png $ios.Bmp (Join-Path $web "ios\App\App\Assets.xcassets\AppIcon.appiconset\AppIcon-512@2x.png")
$ios.Bmp.Dispose()

foreach ($name in @("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png")) {
  $sp = New-Canvas 2732 2732 $paper
  Draw-Fit $sp.G $src 2732 0.42
  $sp.G.Dispose()
  Save-Png $sp.Bmp (Join-Path $web "ios\App\App\Assets.xcassets\Splash.imageset\$name")
  $sp.Bmp.Dispose()
}

$androidIcons = @{
  "mipmap-mdpi" = 48
  "mipmap-hdpi" = 72
  "mipmap-xhdpi" = 96
  "mipmap-xxhdpi" = 144
  "mipmap-xxxhdpi" = 192
}
$androidFg = @{
  "mipmap-mdpi" = 108
  "mipmap-hdpi" = 162
  "mipmap-xhdpi" = 216
  "mipmap-xxhdpi" = 324
  "mipmap-xxxhdpi" = 432
}

foreach ($folder in $androidIcons.Keys) {
  $size = $androidIcons[$folder]
  $icon = New-Canvas $size $size $paper
  $icon.G.DrawImage($src, 0, 0, $size, $size)
  $icon.G.Dispose()
  $base = Join-Path $web "android\app\src\main\res\$folder"
  Save-Png $icon.Bmp (Join-Path $base "ic_launcher.png")
  Save-Png $icon.Bmp (Join-Path $base "ic_launcher_round.png")
  $icon.Bmp.Dispose()

  $fgSize = $androidFg[$folder]
  $fg = New-Canvas $fgSize $fgSize ([System.Drawing.Color]::Transparent)
  Draw-Fit $fg.G $src $fgSize 0.72
  $fg.G.Dispose()
  Save-Png $fg.Bmp (Join-Path $base "ic_launcher_foreground.png")
  $fg.Bmp.Dispose()
}

Get-ChildItem (Join-Path $web "android\app\src\main\res") -Recurse -Filter "splash.png" | ForEach-Object {
  $old = [System.Drawing.Image]::FromFile($_.FullName)
  $w = $old.Width; $h = $old.Height
  $old.Dispose()
  $bmp = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear($paper)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $side = [int]([Math]::Min($w, $h) * 0.42)
  $g.DrawImage($src, [int](($w - $side) / 2), [int](($h - $side) / 2), $side, $side)
  $g.Dispose()
  $tmp = "$($_.FullName).tmp.png"
  $bmp.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Move-Item -Force $tmp $_.FullName
}

$src.Dispose()
Write-Output "native icons written"
