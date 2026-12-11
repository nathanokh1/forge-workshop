@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0forge-ops.ps1" %*
exit /b %ERRORLEVEL%
