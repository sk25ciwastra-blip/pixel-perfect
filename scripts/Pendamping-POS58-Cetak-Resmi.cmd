@echo off
setlocal
REM Only run after Owner approval and trusted public key installation.
REM Existing packages are ignored at startup; signed requests and journal still gate submission.
start "" /min "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "%~dp0pos58-print-companion.ps1" -WatchInbox -EnableOfficialPhysicalPrint -Tray
exit /b
