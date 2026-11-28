<#
  Bandeja do transcritor: sobe o node oculto, mostra o estado (ocioso, transcrevendo, erro)
  no icone e na dica, religa o processo se ele cair e oferece Abrir log, Reiniciar e Sair.
  A Tarefa Agendada do instalar.ps1 -RegistrarTarefa chama este arquivo no logon.
#>
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$pasta = Join-Path $env:LOCALAPPDATA 'lembretes-transcritor'
$arquivoEstado = Join-Path $pasta 'estado.json'
$arquivoLog = Join-Path $pasta 'transcritor.log'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$script:processo = $null
$script:saindo = $false
$script:quedas = 0

# Uma bandeja so por sessao.
$criado = $false
$mutex = New-Object System.Threading.Mutex($true, 'Local\LembretesTranscritorBandeja', [ref]$criado)
if (-not $criado) { exit 0 }

function Iniciar {
  $script:processo = Start-Process -FilePath $node -ArgumentList "`"$aqui\src\index.mjs`"" -WorkingDirectory $aqui -WindowStyle Hidden -PassThru
}

function Parar {
  if ($script:processo -and -not $script:processo.HasExited) { Stop-Process -Id $script:processo.Id -Force -ErrorAction SilentlyContinue }
}

$icone = New-Object System.Windows.Forms.NotifyIcon
$icone.Icon = [System.Drawing.SystemIcons]::Application
$icone.Text = 'Lembretes Transcritor: iniciando'
$icone.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$itemEstado = $menu.Items.Add('Iniciando')
$itemEstado.Enabled = $false
[void]$menu.Items.Add('-')
$menu.Items.Add('Abrir log').add_Click({ if (Test-Path $arquivoLog) { Start-Process notepad.exe $arquivoLog } })
$menu.Items.Add('Reiniciar').add_Click({ Parar; $script:quedas = 0; Iniciar })
$menu.Items.Add('Sair').add_Click({
  $script:saindo = $true
  Parar
  $icone.Visible = $false
  [System.Windows.Forms.Application]::Exit()
})
$icone.ContextMenuStrip = $menu

$relogio = New-Object System.Windows.Forms.Timer
$relogio.Interval = 3000
$relogio.add_Tick({
  if ($script:saindo) { return }
  if ($script:processo.HasExited) {
    $script:quedas++
    $icone.Icon = [System.Drawing.SystemIcons]::Warning
    $icone.Text = 'Lembretes Transcritor: parado, religando'
    $itemEstado.Text = "Parado (queda $script:quedas)"
    if ($script:quedas -le 5) { Iniciar }
    return
  }
  $situacao = 'iniciando'
  try { $situacao = (Get-Content -Raw $arquivoEstado | ConvertFrom-Json).situacao } catch {}
  switch ($situacao) {
    'transcrevendo' { $icone.Icon = [System.Drawing.SystemIcons]::Information; $texto = 'Transcrevendo' }
    'ocioso' { $icone.Icon = [System.Drawing.SystemIcons]::Application; $texto = 'Aguardando audio'; $script:quedas = 0 }
    'erro' { $icone.Icon = [System.Drawing.SystemIcons]::Warning; $texto = 'Erro, veja o log' }
    default { $texto = 'Iniciando' }
  }
  $itemEstado.Text = $texto
  $icone.Text = "Lembretes Transcritor: $texto"
})

Iniciar
$relogio.Start()
[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
