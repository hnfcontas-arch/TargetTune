# TargetTune — servidor local para Windows (PowerShell 5.1 do Windows 10/11, sem instalar nada)
# Serve a pasta "app" em http://127.0.0.1:8765/ (só neste computador) e abre o app no Microsoft Edge.
# O navegador só libera microfone e placa de áudio para páginas servidas assim (contexto seguro).
# O servidor se encerra sozinho depois de 2 horas sem pedidos; abrir o atalho de novo o reinicia.
param([switch]$SemAbrir)

$ErrorActionPreference = 'Stop'
$porta = 8765
$url = "http://127.0.0.1:$porta/"
$raiz = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app'))
$ociosoMax = [TimeSpan]::FromHours(2)

function Mensagem($texto) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($texto, 'TargetTune')
}

function Abrir-App {
  if ($SemAbrir) { return }
  try { Start-Process -FilePath 'msedge.exe' -ArgumentList "--app=$url" }
  catch { Start-Process $url }  # sem Edge: navegador padrão
}

if (-not (Test-Path -LiteralPath (Join-Path $raiz 'index.html'))) {
  Mensagem "App files not found in:`n$raiz`n`nExtract the whole .zip before opening."
  exit 1
}

# Já está rodando? Então só abre a janela.
try {
  $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri ($url + 'index.html')
  if ($r.Content -match '<title>TargetTune') { Abrir-App; exit 0 }
} catch { }

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $porta)
try { $listener.Start() }
catch {
  Mensagem "Port $porta is in use by another program. Close it and open TargetTune again."
  exit 1
}

$tipos = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.md' = 'text/plain; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
  '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'; '.webmanifest' = 'application/manifest+json'
}

function Responder($stream, [int]$codigo, [string]$status, [string]$tipo, [byte[]]$corpo, [bool]$semCorpo) {
  $cab = "HTTP/1.1 $codigo $status`r`nContent-Type: $tipo`r`nContent-Length: $($corpo.Length)`r`nCache-Control: no-cache`r`nX-Content-Type-Options: nosniff`r`nConnection: close`r`n`r`n"
  $b = [Text.Encoding]::ASCII.GetBytes($cab)
  $stream.Write($b, 0, $b.Length)
  if (-not $semCorpo -and $corpo.Length) { $stream.Write($corpo, 0, $corpo.Length) }
  $stream.Flush()
}

function Atender($cliente) {
  $s = $cliente.GetStream()
  $s.ReadTimeout = 2000
  $buf = New-Object byte[] 16384
  $n = 0; $txt = ''
  do {
    $k = $s.Read($buf, $n, $buf.Length - $n)
    if ($k -le 0) { break }
    $n += $k
    $txt = [Text.Encoding]::ASCII.GetString($buf, 0, $n)
  } while (-not $txt.Contains("`r`n`r`n") -and $n -lt $buf.Length)

  $partes = (($txt -split "`r`n")[0]) -split ' '
  $vazio = [byte[]]@()
  if ($partes.Count -lt 2 -or ($partes[0] -ne 'GET' -and $partes[0] -ne 'HEAD')) {
    Responder $s 405 'Method Not Allowed' 'text/plain' $vazio $true; return
  }
  $head = $partes[0] -eq 'HEAD'
  try {
    $caminho = [Uri]::UnescapeDataString((($partes[1] -split '\?')[0]))
    if ($caminho -eq '/' -or $caminho -eq '') { $caminho = '/index.html' }
    $arq = [IO.Path]::GetFullPath((Join-Path $raiz ($caminho.TrimStart('/').Replace('/', '\'))))
  } catch { $arq = '' }

  # só arquivos de dentro da pasta app
  if (-not $arq -or -not $arq.StartsWith($raiz + '\', [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $arq -PathType Leaf)) {
    $c = [Text.Encoding]::UTF8.GetBytes('File not found')
    Responder $s 404 'Not Found' 'text/plain; charset=utf-8' $c $head; return
  }
  $ext = [IO.Path]::GetExtension($arq).ToLowerInvariant()
  $tipo = if ($tipos.ContainsKey($ext)) { $tipos[$ext] } else { 'application/octet-stream' }
  Responder $s 200 'OK' $tipo ([IO.File]::ReadAllBytes($arq)) $head
}

Abrir-App

# Laço simples: aceita conexões e atende as que já mandaram o pedido.
# (o navegador às vezes abre conexões "de reserva" sem pedido; elas esperam até 10 s e são fechadas)
$clientes = New-Object System.Collections.ArrayList
$ultimo = Get-Date
try {
  while ($true) {
    $fez = $false
    while ($listener.Pending()) {
      [void]$clientes.Add([pscustomobject]@{ c = $listener.AcceptTcpClient(); t = Get-Date })
      $ultimo = Get-Date; $fez = $true
    }
    foreach ($x in @($clientes)) {
      $velho = ((Get-Date) - $x.t).TotalSeconds -gt 10
      if ($x.c.Available -gt 0 -or $velho) {
        if ($x.c.Available -gt 0) {
          try { Atender $x.c } catch { }
          $ultimo = Get-Date; $fez = $true
        }
        try { $x.c.Client.Shutdown([System.Net.Sockets.SocketShutdown]::Send) } catch { }
        $x.c.Close()
        $clientes.Remove($x)
      }
    }
    if (-not $fez) {
      if (((Get-Date) - $ultimo) -gt $ociosoMax -and $clientes.Count -eq 0) { break }
      Start-Sleep -Milliseconds 15
    }
  }
} finally {
  $listener.Stop()
}
