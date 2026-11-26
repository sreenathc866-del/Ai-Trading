@echo off
title AI Intelligent Trading Platform Launcher
echo ========================================================
echo   AI-POWERED INTELLIGENT TRADING PLATFORM (NSE/BSE)
echo ========================================================
echo.

echo [1/2] Starting FastAPI Backend on http://localhost:8000 ...
start "Trading Backend (FastAPI)" cmd /k "cd /d %~dp0backend && venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

echo Waiting 3 seconds for backend to initialize...
timeout /t 3 /nobreak >nul

echo [2/2] Starting React Frontend on http://localhost:5173 ...
start "Trading Frontend (Vite)" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ========================================================
echo Platform services launched successfully!
echo.
echo   - Web Trading Dashboard: http://localhost:5173
echo   - Interactive API Docs:  http://localhost:8000/docs
echo   - WebSocket Stream:      ws://localhost:8000/ws/market
echo ========================================================
echo Keep the launched terminal windows open while trading.
pause
