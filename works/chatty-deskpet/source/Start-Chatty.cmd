@echo off
cd /d "%~dp0"
if not exist "node_modules\electron\cli.js" (
  echo Please install Node.js 22.12+ first, then run: npm ci
  echo After that, open this file again.
  pause
  exit /b 1
)
call npm start
if errorlevel 1 pause
