@echo off
title Khedut - keep this window open
cd /d "%~dp0"
curl -s -o nul http://127.0.0.1:3000/
if not errorlevel 1 (
  explorer "http://127.0.0.1:3000"
  exit /b
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get it from https://nodejs.org and try again.
  pause
  exit /b
)
if not exist node_modules call npm install
echo Khedut is starting. Your browser will open by itself.
echo Keep this window open while you use the app. Close it to stop the app.
start /b cmd /c "ping -n 4 127.0.0.1 >nul & explorer http://127.0.0.1:3000"
call npm start
pause
