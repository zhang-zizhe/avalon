@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 18 or newer from https://nodejs.org/ and try again.
 pause
 exit /b 1
)
if not defined PORT set PORT=1530
start "" "http://localhost:%PORT%/"
node server.js
pause
