@echo off
rem Stops anything GeoBayan left running on ports 3000, 4000 and 5433.
title Stop GeoBayan
cd /d "%~dp0"
node scripts\dev.mjs stop
pause
