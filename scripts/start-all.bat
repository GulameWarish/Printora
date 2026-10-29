@echo off
title CyberPrint Auto-QR System Launcher
color 0b
echo =====================================================================
echo           CYBERPRINT AUTO-QR: COMPLETE SYSTEM LAUNCHER
echo =====================================================================
echo  Starting Backend Server, Print Agent, and Opening Admin Portal...
echo =====================================================================

set "PROJECT_ROOT=%~dp0.."
cd /d "%PROJECT_ROOT%"

echo 1. Launching CyberPrint Web Server (Port 5000)...
start "CyberPrint Server" cmd /k "cd /d "%PROJECT_ROOT%\server" && node dist/index.js"

timeout /t 3 /nobreak > nul

echo 2. Launching Windows Print Agent...
start "CyberPrint Agent" cmd /k "cd /d "%PROJECT_ROOT%\print-agent" && node dist/index.js"

timeout /t 2 /nobreak > nul

echo 3. Opening Admin Dashboard in browser...
start http://localhost:5000/#/admin

echo.
echo =====================================================================
echo  CyberPrint is running!
echo  - Customer QR is available in Admin Portal -> "Shop QR Poster"
echo  - Customers can scan from Android / iPhone to upload & print!
echo =====================================================================
