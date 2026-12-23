# Dibuja los iconos de la app: anillos de sonido y una onda blanca sobre coral.
# Las medidas son las del icono de Android (android/res/drawable/icono_*.xml), en un lienzo de 108.
Add-Type -AssemblyName System.Drawing
function New-Icon([int]$Lado, [string]$Nombre, [double]$Recorte) {
  $bmp = New-Object Drawing.Bitmap $Lado, $Lado
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.PixelOffsetMode = 'HighQuality'
  $e = $Lado / (108 - 2 * $Recorte)
  $g.ScaleTransform($e, $e)
  $g.TranslateTransform(-$Recorte, -$Recorte)
  $todo = New-Object Drawing.RectangleF -1, -1, 110, 110
  $g.FillRectangle((New-Object Drawing.Drawing2D.LinearGradientBrush $todo, ([Drawing.Color]::FromArgb(255, 128, 74)), ([Drawing.Color]::FromArgb(206, 32, 92)), 55), $todo)
  $anillo = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(46, 255, 255, 255)), 1.6
  foreach ($r in 22, 36, 50, 64, 78, 92) { $g.DrawEllipse($anillo, [single](30 - $r), [single](96 - $r), [single](2 * $r), [single](2 * $r)) }
  $blanco = New-Object Drawing.Pen ([Drawing.Color]::White), 6.4
  $blanco.StartCap = $blanco.EndCap = 'Round'
  $i = 0
  foreach ($alto in 8, 24, 38, 20, 6) { $x = 32 + 11 * $i++; $g.DrawLine($blanco, [single]$x, [single](54 - $alto / 2), [single]$x, [single](54 + $alto / 2)) }
  $g.Dispose()
  $bmp.Save((Join-Path $PSScriptRoot $Nombre), [Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
New-Icon 180 'icon-180.png' 16
New-Icon 192 'icon-192.png' 16
New-Icon 512 'icon-512.png' 16
New-Icon 512 'icon-mask-512.png' 0
