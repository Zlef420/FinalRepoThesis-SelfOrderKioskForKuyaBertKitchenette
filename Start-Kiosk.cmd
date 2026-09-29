@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 LTS before starting the kiosk.
  pause
  exit /b 1
)
if not exist "node_modules\vite\bin\vite.js" (
  echo First-time setup: open a terminal here and run npm ci while online.
  echo After installation, the kiosk runs without internet.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 (
  echo The website could not be built. See the error above.
  pause
  exit /b 1
)
echo.
echo Open http://localhost:3001 on this computer.
echo Keep this window open during business hours. Press Ctrl+C to stop.
echo.
call npm start
pause
