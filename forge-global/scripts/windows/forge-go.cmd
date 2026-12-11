@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0forge-go.ps1" %*
exit /b %ERRORLEVEL%
