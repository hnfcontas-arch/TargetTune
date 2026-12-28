# TargetTune — instalação para o usuário atual (não pede administrador)
# Copia o app para %LOCALAPPDATA%\Programs\TargetTune e cria atalhos na Área de Trabalho e no Menu Iniciar.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
function Mensagem($texto, $botoes = 'OK') { [System.Windows.Forms.MessageBox]::Show($texto, 'TargetTune', $botoes) }

try {
  $origem = $PSScriptRoot
  $destino = Join-Path $env:LOCALAPPDATA 'Programs\TargetTune'
  if (-not (Test-Path -LiteralPath (Join-Path $origem 'app\index.html'))) { throw "Arquivos do app não encontrados em $origem. Extraia o .zip inteiro antes de instalar." }

  # o programa já se chamou "AutoEQ Meter": encerra o servidor dele, que usa a mesma porta
  $antigo = Join-Path $env:LOCALAPPDATA 'Programs\AutoEQ Meter'
  Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.CommandLine -like "*Programs\AutoEQ Meter\servidor.ps1*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

  # versão anterior: troca só os arquivos do programa (as medições ficam guardadas no navegador, não aqui)
  if (Test-Path -LiteralPath (Join-Path $destino 'app')) { Remove-Item -LiteralPath (Join-Path $destino 'app') -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  Copy-Item -LiteralPath (Join-Path $origem 'app') -Destination $destino -Recurse -Force
  foreach ($f in 'servidor.ps1', 'desinstalar.ps1', 'autoeq.ico') { Copy-Item -LiteralPath (Join-Path $origem $f) -Destination $destino -Force }
  # tira a marca "baixado da internet" dos arquivos copiados
  Get-ChildItem -LiteralPath $destino -Recurse -File | Unblock-File

  $ws = New-Object -ComObject WScript.Shell
  $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  # ícone próprio do app; se faltar, usa o ícone de volume do Windows
  $icone = Join-Path $destino 'autoeq.ico'
  if (-not (Test-Path -LiteralPath $icone)) { $icone = Join-Path $env:SystemRoot 'System32\SndVol.exe' }
  $menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'TargetTune'
  New-Item -ItemType Directory -Force -Path $menu | Out-Null
  # trocar de idioma: tira o atalho de desinstalação da outra versão
  foreach ($n in 'Desinstalar TargetTune.lnk', 'Uninstall TargetTune.lnk') { Remove-Item -LiteralPath (Join-Path $menu $n) -Force -ErrorAction SilentlyContinue }

  function Atalho($arquivo, $alvo, $argumentos, $desc) {
    $l = $ws.CreateShortcut($arquivo)
    $l.TargetPath = $alvo; $l.Arguments = $argumentos; $l.WorkingDirectory = $destino
    $l.Description = $desc; $l.WindowStyle = 7
    if (Test-Path -LiteralPath $icone) { $l.IconLocation = "$icone,0" }
    $l.Save()
  }
  $abrir = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$destino\servidor.ps1`""
  Atalho (Join-Path ([Environment]::GetFolderPath('Desktop')) 'TargetTune.lnk') $ps $abrir 'Medidor acústico, EQ de sala e crossover'
  Atalho (Join-Path $menu 'TargetTune.lnk') $ps $abrir 'Medidor acústico, EQ de sala e crossover'
  Atalho (Join-Path $menu 'Desinstalar TargetTune.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -File `"$destino\desinstalar.ps1`"" 'Remove o TargetTune'

  # com o novo já no lugar, remove a pasta e os atalhos do nome antigo
  Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'AutoEQ Meter.lnk') -Force -ErrorAction SilentlyContinue
  foreach ($p in $antigo, (Join-Path ([Environment]::GetFolderPath('Programs')) 'AutoEQ Meter')) { if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue } }

  $r = Mensagem "TargetTune instalado.`n`nAtalhos criados na Área de Trabalho e no Menu Iniciar.`nPasta: $destino`n`nAbrir agora?" 'YesNo'
  if ($r -eq 'Yes') { Start-Process -FilePath $ps -ArgumentList $abrir -WindowStyle Hidden }
} catch {
  Mensagem "A instalação não terminou:`n`n$($_.Exception.Message)"
  exit 1
}
