@echo off
setlocal
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0pos58-readiness-check.ps1"
echo.
echo Pemeriksaan selesai. Tidak ada pencetakan. Foto atau salin hasil pemeriksaan.
pause
