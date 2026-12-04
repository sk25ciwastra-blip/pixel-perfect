@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -File "%~dp0pos58-print-companion.ps1" -Gui -PreviewOnly
if errorlevel 1 pause
