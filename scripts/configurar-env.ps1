# Pergunta as variáveis da Fase 2 e grava no .env.local (fora do Git).
# Chaves secretas são digitadas sem aparecer na tela. Enter vazio mantém o valor que já existe.
# Uso (na raiz do repo): powershell -ExecutionPolicy Bypass -File .\scripts\configurar-env.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $root '.env.local'

# Lê o que já existe para não apagar nada.
$values = [ordered]@{}
if (Test-Path $envPath) {
  foreach ($line in Get-Content $envPath) {
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { $values[$Matches[1]] = $Matches[2] }
  }
}

function Ask-Value([string]$name, [string]$label, [bool]$secret, [string]$default) {
  $current = $values[$name]
  $hint = ''
  if ($current) { $hint = ' [ja preenchida, Enter mantem]' }
  elseif ($default) { $hint = " [Enter = $default]" }
  if ($secret) {
    $secure = Read-Host -AsSecureString "$label$hint"
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $typed = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
  } else {
    $typed = Read-Host "$label$hint"
  }
  $typed = "$typed".Trim()
  if ($typed) { $values[$name] = $typed }
  elseif (-not $current -and $default) { $values[$name] = $default }
  elseif (-not $current) { $values[$name] = '' }
}

Write-Host ''
Write-Host 'Focus na Grana - configurar .env.local (fica so na sua maquina)' -ForegroundColor Cyan
Write-Host ''
Write-Host '--- Supabase (Project Settings -> API Keys) ---' -ForegroundColor Yellow
Ask-Value 'VITE_SUPABASE_URL' 'URL do projeto' $false 'https://bussltozdttwsxjbdmkt.supabase.co'
Ask-Value 'VITE_SUPABASE_ANON_KEY' 'Chave publica (publishable / anon)' $false ''
Ask-Value 'SUPABASE_SERVICE_ROLE_KEY' 'Chave secreta (service_role / secret) - oculta' $true ''
Ask-Value 'SUPABASE_DB_URL' 'Connection string do banco (opcional, Enter pula) - oculta' $true ''
Write-Host ''
Write-Host '--- n8n (Settings -> n8n API) ---' -ForegroundColor Yellow
Ask-Value 'N8N_API_URL' 'Endereco do n8n (ex.: https://n8n.seudominio.com)' $false ''
Ask-Value 'N8N_API_KEY' 'API key do n8n - oculta' $true ''

if (-not $values.Contains('VITE_DATA_SOURCE')) { $values['VITE_DATA_SOURCE'] = '' }

$lines = @('# Gerado por scripts/configurar-env.ps1. NAO vai para o Git (.gitignore).')
foreach ($key in $values.Keys) { $lines += "$key=$($values[$key])" }
[IO.File]::WriteAllLines($envPath, $lines, (New-Object Text.UTF8Encoding $false))

Write-Host ''
Write-Host 'Pronto. Situacao das variaveis:' -ForegroundColor Green
foreach ($key in $values.Keys) {
  $status = 'vazia'
  if ($values[$key]) { $status = 'preenchida' }
  Write-Host ("  {0,-28} {1}" -f $key, $status)
}
