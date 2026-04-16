# Empathy - Project Startup Script
# Starts both Backend (FastAPI) and Frontend (Next.js)

$projectRoot = $PSScriptRoot

Write-Host ""
Write-Host "  ======================================" -ForegroundColor Cyan
Write-Host "       Empathy - Starting Services      " -ForegroundColor Cyan
Write-Host "  ======================================" -ForegroundColor Cyan
Write-Host ""

# -- Backend (FastAPI + Uvicorn) --
Write-Host "[1/2] Starting Backend (FastAPI)..." -ForegroundColor Yellow

$backendJob = Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$projectRoot'; & '$projectRoot\venv\Scripts\Activate.ps1'; uvicorn app.main:app --reload --host 0.0.0.0 --port 8001"
) -PassThru

Write-Host "  -> Backend running on http://localhost:8001  (PID: $($backendJob.Id))" -ForegroundColor Green

# -- Frontend (Next.js) --
Write-Host "[2/2] Starting Frontend (Next.js)..." -ForegroundColor Yellow

$frontendJob = Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$projectRoot\frontend_next'; npm run dev"
) -PassThru

Write-Host "  -> Frontend running on http://localhost:3000  (PID: $($frontendJob.Id))" -ForegroundColor Green

# -- Summary --
Write-Host ""
Write-Host "  Backend  : http://localhost:8001" -ForegroundColor Cyan
Write-Host "  Frontend : http://localhost:3000" -ForegroundColor Cyan
Write-Host "  Health   : http://localhost:8001/health" -ForegroundColor Cyan
Write-Host ""
Write-Host "Both services launched in separate windows." -ForegroundColor DarkGray
Write-Host "Close those windows to stop the services." -ForegroundColor DarkGray
Write-Host ""
