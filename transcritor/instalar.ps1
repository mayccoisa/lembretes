<#
  Instala o transcritor do Lembretes no notebook do dono.

  Sem parametros: baixa o whisper.cpp com CUDA (release oficial em github.com/ggml-org/whisper.cpp)
  e o modelo ggml-large-v3-turbo-q5_0.bin (huggingface.co/ggerganov/whisper.cpp) para
  %LOCALAPPDATA%\lembretes-transcritor, escreve o config.json e instala as dependencias do Node.
  Nada fica permanente.

  -RegistrarTarefa: registra tambem a Tarefa Agendada no logon do usuario, que sobe a bandeja
  (bandeja.ps1) oculta, e ela sobe o transcritor. So o dono roda com essa chave.

  Exemplo:
    cd C:\proj\lembretes\transcritor; powershell -ExecutionPolicy Bypass -File .\instalar.ps1
    cd C:\proj\lembretes\transcritor; powershell -ExecutionPolicy Bypass -File .\instalar.ps1 -RegistrarTarefa
#>
param(
  [string]$Pasta = (Join-Path $env:LOCALAPPDATA 'lembretes-transcritor'),
  [string]$Ffmpeg = '',
  [string]$Credencial = '',
  [switch]$RegistrarTarefa,
  [switch]$SemNpm
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$modeloNome = 'ggml-large-v3-turbo-q5_0.bin'
$modeloUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$modeloNome"
$padraoZip = '^whisper-(bin-win-cuda-12\.4\.0-x64|cublas-12\.4\.0-bin-x64)\.zip$'

function Baixar([string]$url, [string]$destino, [long]$tamanho) {
  if ((Test-Path $destino) -and ((Get-Item $destino).Length -eq $tamanho)) {
    Write-Host "Ja baixado: $destino"
    return
  }
  Write-Host "Baixando $url"
  & curl.exe -L --fail --retry 3 -o "$destino.parcial" $url
  if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar $url" }
  $obtido = (Get-Item "$destino.parcial").Length
  if ($tamanho -gt 0 -and $obtido -ne $tamanho) { throw "Tamanho inesperado em $destino ($obtido, esperado $tamanho)" }
  Move-Item -Force "$destino.parcial" $destino
}

New-Item -ItemType Directory -Force (Join-Path $Pasta 'downloads'), (Join-Path $Pasta 'modelos'), (Join-Path $Pasta 'whisper') | Out-Null

# 1. whisper.cpp com CUDA 12.4 (a GTX 1050 com driver 5xx roda CUDA 12)
$releases = Invoke-RestMethod -Headers @{ 'User-Agent' = 'lembretes-transcritor' } 'https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=30'
$asset = $null; $tag = $null
foreach ($r in $releases) {
  $a = $r.assets | Where-Object { $_.name -match $padraoZip } | Select-Object -First 1
  if ($a) { $asset = $a; $tag = $r.tag_name; break }
}
if (-not $asset) { throw 'Nenhuma release oficial com o zip CUDA 12.4 para Windows x64.' }
$zip = Join-Path $Pasta "downloads\$($asset.name)"
Baixar $asset.browser_download_url $zip $asset.size
$destinoWhisper = Join-Path $Pasta "whisper\$tag"
if (-not (Test-Path $destinoWhisper)) { Expand-Archive -Path $zip -DestinationPath $destinoWhisper }
$cli = Get-ChildItem -Recurse -Filter 'whisper-cli.exe' $destinoWhisper | Select-Object -First 1
if (-not $cli) { throw "whisper-cli.exe nao encontrado em $destinoWhisper" }

# 2. Modelo turbo quantizado
$cabeca = Invoke-WebRequest -UseBasicParsing -Method Head -MaximumRedirection 0 -ErrorAction SilentlyContinue $modeloUrl
$tamanhoModelo = 0
if ($cabeca -and $cabeca.Headers['X-Linked-Size']) { $tamanhoModelo = [long]$cabeca.Headers['X-Linked-Size'] }
$modelo = Join-Path $Pasta "modelos\$modeloNome"
Baixar $modeloUrl $modelo $tamanhoModelo

# 3. ffmpeg: caminho dado, PATH ou o build do D:
if (-not $Ffmpeg) {
  $noPath = Get-Command ffmpeg.exe -ErrorAction SilentlyContinue
  if ($noPath) { $Ffmpeg = $noPath.Source }
  else {
    $achado = Get-ChildItem -Path 'D:\' -Filter 'ffmpeg*' -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Get-ChildItem -Recurse -Filter ffmpeg.exe $_.FullName -ErrorAction SilentlyContinue } | Select-Object -First 1
    if ($achado) { $Ffmpeg = $achado.FullName }
  }
}
if (-not $Ffmpeg -or -not (Test-Path $Ffmpeg)) { throw 'ffmpeg.exe nao encontrado; passe -Ffmpeg <caminho>.' }

# 4. config.json (o caminho da conta de servico fica so aqui, fora do git)
$config = Join-Path $Pasta 'config.json'
$atual = @{}
if (Test-Path $config) { (Get-Content -Raw $config | ConvertFrom-Json).psobject.Properties | ForEach-Object { $atual[$_.Name] = $_.Value } }
$atual['ffmpeg'] = $Ffmpeg
$atual['whisperCli'] = $cli.FullName
$atual['modelo'] = $modelo
if ($Credencial) { $atual['credencial'] = $Credencial }
($atual | ConvertTo-Json) | Set-Content -Encoding UTF8 $config
Write-Host "Config gravada em $config"

if (-not $SemNpm) {
  Push-Location $aqui
  & npm install --omit=dev --no-audit --no-fund
  Pop-Location
}

if ($RegistrarTarefa) {
  $acao = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$aqui\bandeja.ps1`""
  $gatilho = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName 'Lembretes Transcritor' -Action $acao -Trigger $gatilho -Settings $ajustes -Force | Out-Null
  Write-Host 'Tarefa agendada "Lembretes Transcritor" registrada no logon.'
} else {
  Write-Host 'Tarefa agendada nao registrada (rode de novo com -RegistrarTarefa).'
}
Write-Host "whisper.cpp $tag em $($cli.FullName)"
