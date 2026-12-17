@echo off
setlocal
REM Only run this after Owner approves physical printing and installs the trusted public key.
REM Packages signed as Preview Only are always rejected for physical submission.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0pos58-print-companion.ps1" -WatchInbox -EnableOfficialPhysicalPrint
if errorlevel 1 pause
