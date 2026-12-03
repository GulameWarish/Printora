@echo off
title Printora Public 4G/5G Tunnel (Cloudflare)
color 0a
echo =====================================================================
echo      PRINTORA AUTO-QR: PUBLIC 4G/5G HTTPS TUNNEL LAUNCHER
echo =====================================================================
echo  This creates a FREE secure HTTPS link so customers can upload PDF
echo  and pay via UPI from HOME or ANY mobile network (4G/5G/Jio/Airtel)!
echo =====================================================================
echo.

where cloudflared >nul 2>nul
if %errorlevel% neq 0 (
    echo [!] cloudflared is not installed. Installing via winget...
    winget install --id Cloudflare.cloudflared -e --accept-source-agreements --accept-package-agreements
    if %errorlevel% neq 0 (
        echo [ERROR] Automatic install failed. Please download cloudflared from:
        echo https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
        pause
        exit /b 1
    )
)

echo [+] Starting public HTTPS tunnel for http://localhost:5000 ...
echo [+] Look for the link ending in ".trycloudflare.com" below!
echo [+] Paste that link in Admin -^> Shop QR Standee -^> Mobile QR Base URL.
echo.
cloudflared tunnel --url http://localhost:5000
pause
