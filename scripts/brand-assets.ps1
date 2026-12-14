# Rebuilds the brand images in public/ from the master horizontal lockup.
#
#   pwsh -File scripts/brand-assets.ps1
#
# The master file is brand/memorisle-lockup.png (2172 x 724, transparent).
# The panda badge is cropped from it; no other source art is needed.
#
# Output:
#   public/logo-mark.png           256  navy tile + panda head (header, login, welcome)
#   public/pwa-192x192.png         192  navy tile + full panda
#   public/pwa-512x512.png         512  navy tile + full panda
#   public/pwa-maskable-512x512.png 512 navy tile + full panda, safe-zone size
#   public/apple-touch-icon.png    180  navy tile + full panda (opaque for iOS)
#   public/favicon.ico             16/32/48  panda head only, transparent
#   public/logo.png                1200 x 630  social card with the full lockup
#
# The favicon is the panda alone, with no tile, because that is what was
# approved. Everything else keeps the navy tile so the mark survives on any
# background.

Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$srcPath = Join-Path $root 'brand\memorisle-lockup.png'
$publicDir = Join-Path $root 'public'
$navy = [System.Drawing.ColorTranslator]::FromHtml('#0B1B4D')
$paper = [System.Drawing.ColorTranslator]::FromHtml('#F4EFE5')
$muted = [System.Drawing.ColorTranslator]::FromHtml('#6B7A72')

if (-not (Test-Path $srcPath)) {
  throw "Missing master lockup at $srcPath"
}

$source = [System.Drawing.Bitmap]::new($srcPath)

function Crop([System.Drawing.Bitmap]$img, [int]$x, [int]$y, [int]$w, [int]$h) {
  $rect = New-Object System.Drawing.Rectangle($x, $y, $w, $h)
  return $img.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
}

function Resize([System.Drawing.Image]$img, [int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.DrawImage($img, 0, 0, $w, $h)
  $g.Dispose()
  return $bmp
}

function Tile([System.Drawing.Image]$art, [int]$size, [double]$ratio) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear($navy)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $inner = [int][math]::Round($size * $ratio)
  $offset = [int](($size - $inner) / 2)
  $g.DrawImage($art, $offset, $offset, $inner, $inner)
  $g.Dispose()
  return $bmp
}

function TightSquare([System.Drawing.Bitmap]$art) {
  $minX = $art.Width; $minY = $art.Height; $maxX = -1; $maxY = -1
  for ($y = 0; $y -lt $art.Height; $y++) {
    for ($x = 0; $x -lt $art.Width; $x++) {
      if ($art.GetPixel($x, $y).A -gt 8) {
        if ($x -lt $minX) { $minX = $x }
        if ($x -gt $maxX) { $maxX = $x }
        if ($y -lt $minY) { $minY = $y }
        if ($y -gt $maxY) { $maxY = $y }
      }
    }
  }
  $tight = $art.Clone((New-Object System.Drawing.Rectangle($minX, $minY, ($maxX - $minX + 1), ($maxY - $minY + 1))), [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $side = [math]::Max($tight.Width, $tight.Height)
  $sq = New-Object System.Drawing.Bitmap($side, $side, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $sg = [System.Drawing.Graphics]::FromImage($sq)
  $sg.Clear([System.Drawing.Color]::Transparent)
  $sg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $sg.DrawImage($tight, [int](($side - $tight.Width) / 2), [int](($side - $tight.Height) / 2), $tight.Width, $tight.Height)
  $sg.Dispose(); $tight.Dispose()
  return $sq
}

# --- crops -----------------------------------------------------------------
$lockup = Crop $source 66 54 2022 550
$panda = Crop $source 66 54 594 594
$head = Crop $source 230 35 440 440
$face = TightSquare (Crop $source 250 35 400 400)

# --- icons -----------------------------------------------------------------
(Tile $head 256 0.90).Save((Join-Path $publicDir 'logo-mark.png'), [System.Drawing.Imaging.ImageFormat]::Png)
(Tile $panda 192 0.82).Save((Join-Path $publicDir 'pwa-192x192.png'), [System.Drawing.Imaging.ImageFormat]::Png)
(Tile $panda 512 0.82).Save((Join-Path $publicDir 'pwa-512x512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
(Tile $panda 512 0.62).Save((Join-Path $publicDir 'pwa-maskable-512x512.png'), [System.Drawing.Imaging.ImageFormat]::Png)
(Tile $panda 180 0.80).Save((Join-Path $publicDir 'apple-touch-icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)

# --- favicon.ico: transparent panda head at 16, 32 and 48 -------------------
$sizes = 16, 32, 48
$pngs = @()
foreach ($size in $sizes) {
  $scaled = Resize $face $size $size
  $ms = New-Object System.IO.MemoryStream
  $scaled.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $pngs += , $ms.ToArray()
  $ms.Dispose(); $scaled.Dispose()
}
$icoPath = Join-Path $publicDir 'favicon.ico'
$fs = [System.IO.File]::Create($icoPath)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([uint16]0)                 # reserved
$bw.Write([uint16]1)                 # type: icon
$bw.Write([uint16]$sizes.Count)      # image count
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $bw.Write([byte]$sizes[$i])        # width
  $bw.Write([byte]$sizes[$i])        # height
  $bw.Write([byte]0)                 # colour palette
  $bw.Write([byte]0)                 # reserved
  $bw.Write([uint16]1)               # colour planes
  $bw.Write([uint16]32)              # bits per pixel
  $bw.Write([uint32]$pngs[$i].Length)
  $bw.Write([uint32]$offset)
  $offset += $pngs[$i].Length
}
foreach ($png in $pngs) { $bw.Write($png) }
$bw.Dispose(); $fs.Dispose()

# --- social card -----------------------------------------------------------
$card = New-Object System.Drawing.Bitmap(1200, 630, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$cg = [System.Drawing.Graphics]::FromImage($card)
$cg.Clear($paper)
$cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$cg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$cg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$wmW = 860
$wmH = [int][math]::Round($wmW * 550 / 2022)
$cg.DrawImage((Resize $lockup $wmW $wmH), [int]((1200 - $wmW) / 2), 170, $wmW, $wmH)
$mono = New-Object System.Drawing.Font('Consolas', 17, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$cg.DrawString('MEMORISLE.COM  ·  STUDY ISLANDS FROM YOUR OWN NOTES', $mono, (New-Object System.Drawing.SolidBrush($muted)), (New-Object System.Drawing.RectangleF(0, 476, 1200, 40)), $sf)
$sf.Dispose(); $mono.Dispose(); $cg.Dispose()
$card.Save((Join-Path $publicDir 'logo.png'), [System.Drawing.Imaging.ImageFormat]::Png)

$source.Dispose()
"Brand assets rebuilt in $publicDir"
Get-ChildItem $publicDir -Include logo-mark.png,pwa-*.png,apple-touch-icon.png,favicon.ico,logo.png -Name | ForEach-Object { "  $_" }
