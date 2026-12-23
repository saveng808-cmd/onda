# Sirve Onda en este PC, sin instalar nada.
#   .\servidor.ps1          solo este PC (http://localhost:4173)
#   .\servidor.ps1 -Movil   también para otros aparatos de tu wifi
param([int]$Puerto = 4173, [switch]$Movil)

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

public static class ServidorOnda {
  static readonly Dictionary<string, string> Tipos = new Dictionary<string, string> {
    {".html","text/html; charset=utf-8"},{".css","text/css; charset=utf-8"},{".js","text/javascript; charset=utf-8"},
    {".webmanifest","application/manifest+json"},{".json","application/json"},{".png","image/png"},{".svg","image/svg+xml"}
  };

  public static void Escuchar(string raiz, int puerto, bool movil) {
    raiz = Path.GetFullPath(raiz).TrimEnd('\\') + "\\";
    var l = new TcpListener(movil ? IPAddress.Any : IPAddress.Loopback, puerto);
    l.Start();
    while (true) { var c = l.AcceptTcpClient(); Task.Run(() => Atender(c, raiz)); }
  }

  static void Atender(TcpClient c, string raiz) {
    try {
      using (c) using (var s = c.GetStream()) {
        s.ReadTimeout = 10000;
        var r = new StreamReader(s, Encoding.ASCII);
        var linea = r.ReadLine();
        if (string.IsNullOrEmpty(linea)) return;
        string h; while (!string.IsNullOrEmpty(h = r.ReadLine())) { }
        var p = linea.Split(' ');
        if (p.Length < 2 || (p[0] != "GET" && p[0] != "HEAD")) { Responder(s, "405 Method Not Allowed", "text/plain", new byte[0], true); return; }
        var ruta = Uri.UnescapeDataString(p[1].Split('?')[0]).TrimStart('/');
        if (ruta == "" || ruta.EndsWith("/")) ruta += "index.html";
        var f = Path.GetFullPath(Path.Combine(raiz, ruta));
        string tipo;
        // Nada fuera de la carpeta ni de tipos que la app no use.
        if (!f.StartsWith(raiz, StringComparison.OrdinalIgnoreCase) || !File.Exists(f) || !Tipos.TryGetValue(Path.GetExtension(f).ToLower(), out tipo)) {
          Responder(s, "404 Not Found", "text/plain", Encoding.ASCII.GetBytes("404"), p[0] == "GET"); return;
        }
        Responder(s, "200 OK", tipo, File.ReadAllBytes(f), p[0] == "GET");
      }
    } catch { }
  }

  static void Responder(Stream s, string estado, string tipo, byte[] datos, bool cuerpo) {
    var cab = Encoding.ASCII.GetBytes("HTTP/1.1 " + estado + "\r\nContent-Type: " + tipo + "\r\nContent-Length: " + datos.Length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n");
    s.Write(cab, 0, cab.Length);
    if (cuerpo) s.Write(datos, 0, datos.Length);
    s.Flush();
  }
}
'@

Write-Host "Onda en este PC:  http://localhost:$Puerto"
if ($Movil) {
  Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.PrefixOrigin -in 'Dhcp', 'Manual' -and $_.IPAddress -notlike '169.*' } | ForEach-Object { Write-Host "En el movil:      http://$($_.IPAddress):$Puerto" }
}
Write-Host 'Cierra esta ventana para pararlo.'
[ServidorOnda]::Escuchar($PSScriptRoot, $Puerto, [bool]$Movil)
