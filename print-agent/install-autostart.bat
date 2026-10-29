@echo off
echo =======================================================
echo  Installing CyberPrint Agent to Windows Startup...
echo =======================================================

set "STARTUP_FOLDER=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET_BAT=%~dp0start-agent.bat"
set "SHORTCUT_PATH=%STARTUP_FOLDER%\CyberPrintAgent.lnk"

powershell -Command "$WshShell = New-Object -comObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut('%SHORTCUT_PATH%'); $Shortcut.TargetPath = '%TARGET_BAT%'; $Shortcut.WorkingDirectory = '%~dp0'; $Shortcut.WindowStyle = 7; $Shortcut.Save()"

if exist "%SHORTCUT_PATH%" (
    echo [SUCCESS] CyberPrint Agent will now automatically launch whenever this laptop starts up!
    echo Shortcut created at: %SHORTCUT_PATH%
) else (
    echo [ERROR] Could not create startup shortcut. You can manually copy start-agent.bat to shell:startup.
)

echo.
pause
