@echo off
setlocal
set "B25_UPDATE_SOURCE=%~dp0"
echo Baturaden 25 - Setup Pendamping POS58 Otomatis
echo Target: D:\scripts
echo Tutup Pendamping lama dan pastikan antrean printer kosong.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy RemoteSigned -Command "$ErrorActionPreference='Stop'; $installer=Join-Path $env:B25_UPDATE_SOURCE 'pos58-install-tray.ps1'; Unblock-File -LiteralPath $installer; & $installer; if(-not $?) { exit 1 }"
if errorlevel 1 (
  pause
  exit /b 1
)
timeout /t 3 /nobreak >nul
exit /b 0
