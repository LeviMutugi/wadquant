#Requires -Version 5.1
<#
.SYNOPSIS
  Start Postgres (Docker), Next.js web, and Python worker for local Wadquant development.

.EXAMPLE
  .\scripts\dev.ps1
  .\scripts\dev.ps1 -SkipWorker
  .\scripts\dev.ps1 -Mock
#>
param(
  [switch]$SkipWorker,
  [switch]$SkipWeb,
  [switch]$Mock,
  [switch]$NoDocker
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $Root

function Write-Step([string]$msg) {
  Write-Host "`n==> $msg" -ForegroundColor Cyan
}

Write-Step "Wadquant local stack (root: $Root)"

# Ensure env files exist (Next.js reads apps/web/.env; worker reads apps/worker/.env)
if (-not (Test-Path "$Root\.env")) {
  if (Test-Path "$Root\.env.example") {
    Copy-Item "$Root\.env.example" "$Root\.env"
    Write-Host "Created .env from .env.example — edit secrets before Google/BRAIN use." -ForegroundColor Yellow
  }
}
if (-not (Test-Path "$Root\apps\web\.env")) {
  if (Test-Path "$Root\apps\web\.env.example") {
    Copy-Item "$Root\apps\web\.env.example" "$Root\apps\web\.env"
    Write-Host "Created apps/web/.env from example." -ForegroundColor Yellow
  } elseif (Test-Path "$Root\.env") {
    Copy-Item "$Root\.env" "$Root\apps\web\.env"
    Write-Host "Created apps/web/.env from root .env." -ForegroundColor Yellow
  }
}
if (-not (Test-Path "$Root\apps\worker\.env")) {
  if (Test-Path "$Root\apps\worker\.env.example") {
    Copy-Item "$Root\apps\worker\.env.example" "$Root\apps\worker\.env"
    Write-Host "Created apps/worker/.env from example." -ForegroundColor Yellow
  }
}
# Sync WORKER_TOKEN from web/root into worker so lease auth works out of the box
function Get-EnvValue([string]$path, [string]$key) {
  if (-not (Test-Path $path)) { return $null }
  $line = Get-Content $path | Where-Object { $_ -match "^$key=" } | Select-Object -First 1
  if (-not $line) { return $null }
  return ($line -replace "^$key=", "" -replace '^"', '' -replace '"$', '').Trim()
}
$webToken = Get-EnvValue "$Root\apps\web\.env" "WORKER_TOKEN"
if (-not $webToken) { $webToken = Get-EnvValue "$Root\.env" "WORKER_TOKEN" }
if ($webToken -and (Test-Path "$Root\apps\worker\.env")) {
  $wcontent = Get-Content "$Root\apps\worker\.env" -Raw
  if ($wcontent -match "(?m)^WORKER_TOKEN=") {
    $wcontent = $wcontent -replace "(?m)^WORKER_TOKEN=.*", "WORKER_TOKEN=$webToken"
  } else {
    $wcontent = $wcontent.TrimEnd() + "`nWORKER_TOKEN=$webToken`n"
  }
  Set-Content -Path "$Root\apps\worker\.env" -Value $wcontent -NoNewline
}

if ($Mock) {
  Write-Step "Ensuring BRAIN_MOCK=1 in env files"
  foreach ($path in @("$Root\.env", "$Root\apps\web\.env", "$Root\apps\worker\.env")) {
    if (Test-Path $path) {
      $content = Get-Content $path -Raw
      if ($content -match "(?m)^BRAIN_MOCK=") {
        $content = $content -replace "(?m)^BRAIN_MOCK=.*", "BRAIN_MOCK=1"
      } else {
        $content = $content.TrimEnd() + "`nBRAIN_MOCK=1`n"
      }
      Set-Content -Path $path -Value $content -NoNewline
    }
  }
}

if (-not $NoDocker) {
  Write-Step "Starting Postgres via Docker Compose"
  docker compose up -d postgres
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker compose failed. Is Docker Desktop running?" -ForegroundColor Red
    exit 1
  }
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    docker compose exec -T postgres pg_isready -U wadquant -d wadquant 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Seconds 1
  }
  if (-not $ready) {
    Write-Host "Postgres did not become ready in time." -ForegroundColor Yellow
  } else {
    Write-Host "Postgres is ready on localhost:5432"
  }
}

# Best-effort schema push
if (Get-Command pnpm -ErrorAction SilentlyContinue) {
  Write-Step "Prisma db:push (best-effort)"
  try {
    pnpm db:push 2>&1 | Out-Host
  } catch {
    Write-Host "db:push skipped/failed — run manually when Prisma schema exists." -ForegroundColor Yellow
  }
}

$jobs = @()

if (-not $SkipWeb) {
  Write-Step "Starting Next.js (pnpm dev)"
  $jobs += Start-Job -Name "wadquant-web" -ScriptBlock {
    param($r)
    Set-Location $r
    pnpm dev
  } -ArgumentList $Root
}

if (-not $SkipWorker) {
  Write-Step "Starting Python worker"
  $venvPython = Join-Path $Root "apps\worker\.venv\Scripts\python.exe"
  $python = if (Test-Path $venvPython) { $venvPython } else { "python" }
  $jobs += Start-Job -Name "wadquant-worker" -ScriptBlock {
    param($r, $py)
    Set-Location (Join-Path $r "apps\worker")
    & $py -m wadquant_worker run
  } -ArgumentList $Root, $python
}

Write-Host "`nWeb:    http://localhost:3000" -ForegroundColor Green
Write-Host "Worker: leasing jobs from WADQUANT_API_URL (see apps/worker/.env)" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop.`n" -ForegroundColor Green

try {
  while ($true) {
    foreach ($j in $jobs) {
      Receive-Job $j -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "[$($j.Name)] $_" }
      if ($j.State -eq "Failed") {
        Write-Host "Job $($j.Name) failed." -ForegroundColor Red
        Receive-Job $j
      }
    }
    Start-Sleep -Seconds 1
  }
} finally {
  Write-Step "Stopping background jobs"
  $jobs | Stop-Job -ErrorAction SilentlyContinue
  $jobs | Remove-Job -Force -ErrorAction SilentlyContinue
}
