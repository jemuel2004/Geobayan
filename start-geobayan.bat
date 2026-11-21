@echo off
rem Double-click to start GeoBayan for development: database, API and web app.
rem Close this window or press Ctrl+C to stop everything.
title GeoBayan
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.12 or newer is required: https://nodejs.org
  pause
  exit /b 1
)
node scripts\dev.mjs %*
if errorlevel 1 pause
