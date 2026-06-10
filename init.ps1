# Empathy - Project Startup Script
# Starts both Backend (FastAPI) and Frontend (Next.js)

$projectRoot = $PSScriptRoot

Write-Host ""
Write-Host "  ======================================" -ForegroundColor Cyan
Write-Host "       Empathy - Starting Services      " -ForegroundColor Cyan
Write-Host "  ======================================" -ForegroundColor Cyan
Write-Host ""

# -- Frontend (Next.js) --
Write-Host "[1/2] Starting Frontend (Next.js) in a new window..." -ForegroundColor Yellow

$frontendJob = Start-Process powershell -ArgumentList @(
    "-NoExit", "-Command",
    "Set-Location '$projectRoot\frontend_next'; npm run dev"
) -PassThru

Write-Host "  -> Frontend running on http://localhost:3000  (PID: $($frontendJob.Id))" -ForegroundColor Green

# -- Summary --
Write-Host ""
Write-Host "  Frontend : http://localhost:3000" -ForegroundColor Cyan
Write-Host "  Backend  : http://localhost:8001" -ForegroundColor Cyan
Write-Host "  Health   : http://localhost:8001/health" -ForegroundColor Cyan
Write-Host ""
Write-Host "Frontend launched in a separate window." -ForegroundColor DarkGray
Write-Host "Closing this window or pressing Ctrl+C will stop the Backend." -ForegroundColor DarkGray
Write-Host ""

# -- Backend (FastAPI + Uvicorn) --
Write-Host "[2/2] Starting Backend (FastAPI) in this window..." -ForegroundColor Yellow

Set-Location "$projectRoot"
. "$projectRoot\venv\Scripts\Activate.ps1"
uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
