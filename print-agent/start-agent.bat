@echo off
title CyberPrint Windows Agent
echo Starting CyberPrint Windows Print Agent...
cd /d "%~dp0"
call npx tsx src/index.ts
pause
