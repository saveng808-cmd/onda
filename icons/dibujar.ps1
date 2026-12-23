# Dibuja los iconos de la app: ventana del dial con la aguja roja.
Add-Type -AssemblyName System.Drawing
function New-Icon([int]$Lado, [string]$Nombre, [double]$Margen) {
  $bmp = New-Object Drawing.Bitmap $Lado, $Lado
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $todo = New-Object Drawing.Rectangle 0, 0, $Lado, $Lado
  $g.FillRectangle((New-Object Drawing.Drawing2D.LinearGradientBrush $todo, ([Drawing.Color]::FromArgb(7, 21, 33)), ([Drawing.Color]::FromArgb(20, 62, 92)), 90), $todo)
  $luz = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(143, 211, 255))
  $ancho = $Lado * (1 - 2 * $Margen)
  $x0 = $Lado * $Margen
  $grosor = [Math]::Max(2, $Lado * 0.026)
  # Las rayas suben y bajan como una onda.
  for ($i = 0; $i -le 10; $i++) {
    $alto = $Lado * (0.16 + 0.17 * [Math]::Abs([Math]::Sin($i * [Math]::PI / 5)))
    $x = $x0 + $ancho * $i / 10 - $grosor / 2
    $g.FillRectangle($luz, [single]$x, [single]($Lado / 2 - $alto / 2), [single]$grosor, [single]$alto)
  }
  $rojo = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 74, 43))
  $ag = $Lado * 0.05
  $g.FillRectangle($rojo, [single]($x0 + $ancho * 0.6 - $ag / 2), [single]($Lado * 0.19), [single]$ag, [single]($Lado * 0.62))
  $g.Dispose()
  $bmp.Save((Join-Path $PSScriptRoot $Nombre), [Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
New-Icon 180 'icon-180.png' 0.16
New-Icon 192 'icon-192.png' 0.16
New-Icon 512 'icon-512.png' 0.16
New-Icon 512 'icon-mask-512.png' 0.24
