@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0forge-start.ps1" %*
exit /b %ERRORLEVEL%
