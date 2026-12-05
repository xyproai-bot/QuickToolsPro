@echo off
rem Installs this folder as the "Quick Tool Pro 2.0 (dev)" panel. No admin needed.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-Dev.ps1"
pause
