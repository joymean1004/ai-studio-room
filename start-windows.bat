@echo off
cd /d "%~dp0"
title AI STUDIO
if exist "start-windows.bat.new" (
  move /y "start-windows.bat.new" "start-windows.bat" >nul
  start "" "%~dp0start-windows.bat"
  exit /b
)
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [!] Node.js is not installed.
  echo      Install the LTS version from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b
)
echo.
echo  Checking for updates...
if exist "update-windows.ps1" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update-windows.ps1"
powershell -NoProfile -Command "try{Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:8787 >$null; exit 0}catch{exit 1}" >nul 2>nul
if not errorlevel 1 (
  start "" http://localhost:8787
  exit /b
)
echo.
echo  AI STUDIO is running. Keep this window open.
echo  Close this window to stop it.
echo.
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:8787'"
node server.js
echo.
pause
