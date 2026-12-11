@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0forge-global\scripts\windows\forge-go.ps1" %*
exit /b %ERRORLEVEL%
