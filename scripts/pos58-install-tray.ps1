[CmdletBinding()]
param([switch]$SelfTest)
$ErrorActionPreference='Stop'

# Per-user startup only: same Windows account as the existing paired terminal.
# No service, admin rights, printer settings, public keys or journals modified.
function Get-Pos58LaunchArgs([string]$scriptPath) {
    if($scriptPath -match '["\r\n]'){throw 'Jalur Pendamping tidak valid.'}
    return ('-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "'+$scriptPath+'" -WatchInbox -EnableOfficialPhysicalPrint -Tray')
}
function New-Pos58Shortcut([string]$link,[string]$targetDir,[string]$powershell) {
    $shell=New-Object -ComObject WScript.Shell
    $s=$null
    try {
        $s=$shell.CreateShortcut($link)
        $s.TargetPath=$powershell
        $s.Arguments=Get-Pos58LaunchArgs (Join-Path $targetDir 'pos58-print-companion.ps1')
        $s.WorkingDirectory=$targetDir
        $s.WindowStyle=7
        $s.Description='Baturaden 25 - Pendamping POS58 resmi'
        $s.Save()
    } finally {
        if($s){[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s)}
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell)
    }
}
if($SelfTest){
    # Verify real .lnk metadata in a temp folder; never write Startup/Desktop or start printer.
    $tmp=Join-Path ([IO.Path]::GetTempPath()) ('b25-pos58-tray-install-'+[guid]::NewGuid().ToString('N'))
    [void][IO.Directory]::CreateDirectory($tmp)
    try {
        $exe=Join-Path $PSHOME 'powershell.exe'
        $link=Join-Path $tmp 'Baturaden 25 POS58.lnk'
        New-Pos58Shortcut $link $tmp $exe
        $shell=New-Object -ComObject WScript.Shell
        $s=$shell.CreateShortcut($link)
        try {
            if($s.TargetPath -ine $exe -or $s.WorkingDirectory -ine $tmp -or $s.Arguments -cne (Get-Pos58LaunchArgs (Join-Path $tmp 'pos58-print-companion.ps1')) -or $s.WindowStyle -ne 7){throw 'Shortcut configuration mismatch.'}
        }finally{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s);[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell)}
        'PASS: per-user shortcut opens hidden tray with registered official watcher arguments; no physical print.'
    } finally {Remove-Item -LiteralPath $tmp -Recurse -Force}
    return
}

try {
    $target='D:\scripts'
    $source=$PSScriptRoot
    $names=@('pos58-print-companion.ps1','pos58-gdi-demo.ps1','Pendamping-POS58-Cetak-Resmi.cmd')
    if(-not (Test-Path -LiteralPath (Join-Path $target 'pos58-official-print-public-key.json') -PathType Leaf)){
        throw 'Instalasi POS58 resmi di D:\scripts belum ditemukan. Tidak ada file diubah.'
    }
    foreach($name in $names){
        if(-not (Test-Path -LiteralPath (Join-Path $source $name) -PathType Leaf) -or -not (Test-Path -LiteralPath (Join-Path $target $name) -PathType Leaf)){throw ('File kurang: '+$name)}
    }
    if((Get-Item -LiteralPath (Join-Path $source $names[0])).FullName -ieq (Get-Item -LiteralPath (Join-Path $target $names[0])).FullName){throw 'Ekstrak ZIP ke folder terpisah, bukan D:\scripts.'}
    $watchers=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -in @('powershell.exe','pwsh.exe') -and $_.CommandLine -match 'pos58-print-companion\.ps1' -and $_.CommandLine -match 'WatchInbox' })
    if($watchers.Count){throw 'Pendamping masih aktif. Tutup jendela lama, atau klik kanan ikon POS58 dan pilih Berhenti / tutup Pendamping. Jalankan update kembali.'}
    $null=Get-Printer -Name 'POS-58 (1)' -ErrorAction Stop
    if(@(Get-PrintJob -PrinterName 'POS-58 (1)' -ErrorAction Stop).Count){throw 'Antrean printer belum kosong. Tunggu hingga aman.'}
    $startup=[Environment]::GetFolderPath('Startup')
    $desktop=[Environment]::GetFolderPath('DesktopDirectory')
    if(-not $startup -or -not $desktop -or -not (Test-Path -LiteralPath $startup -PathType Container) -or -not (Test-Path -LiteralPath $desktop -PathType Container)){throw 'Folder Startup/Desktop akun Windows tidak tersedia.'}
    $links=@((Join-Path $startup 'Baturaden 25 POS58.lnk'),(Join-Path $desktop 'Baturaden 25 POS58.lnk'))
    $exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    if(-not (Test-Path -LiteralPath $exe -PathType Leaf)){throw 'Windows PowerShell 5.1 tidak ditemukan.'}
    $backup=Join-Path $target ('BACKUP-POS58-'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
    [void][IO.Directory]::CreateDirectory($backup)
    foreach($name in $names){Copy-Item -LiteralPath (Join-Path $target $name) -Destination $backup}
    for($i=0;$i -lt $links.Count;$i++){
        if(Test-Path -LiteralPath $links[$i] -PathType Leaf){Copy-Item -LiteralPath $links[$i] -Destination (Join-Path $backup ('shortcut-'+$i+'.lnk'))}
    }
    try {
        foreach($name in $names){
            $from=Join-Path $source $name
            $to=Join-Path $target $name
            Copy-Item -LiteralPath $from -Destination $to -Force
            if((Get-FileHash -LiteralPath $from).Hash -ne (Get-FileHash -LiteralPath $to).Hash){throw ('Verifikasi salinan gagal: '+$name)}
            Unblock-File -LiteralPath $to
        }
        foreach($link in $links){New-Pos58Shortcut $link $target $exe}
    }catch {
        foreach($name in $names){Copy-Item -LiteralPath (Join-Path $backup $name) -Destination (Join-Path $target $name) -Force}
        for($i=0;$i -lt $links.Count;$i++){
            $saved=Join-Path $backup ('shortcut-'+$i+'.lnk')
            if(Test-Path -LiteralPath $saved -PathType Leaf){Copy-Item -LiteralPath $saved -Destination $links[$i] -Force}
            elseif(Test-Path -LiteralPath $links[$i] -PathType Leaf){Remove-Item -LiteralPath $links[$i] -Force}
        }
        throw
    }
    Write-Host 'BERHASIL - Update POS58 dan Startup Windows terpasang.' -ForegroundColor Green
    Write-Host ('Backup: '+$backup)
    try {
        Start-Process -FilePath $exe -ArgumentList (Get-Pos58LaunchArgs (Join-Path $target 'pos58-print-companion.ps1')) -WorkingDirectory $target -WindowStyle Hidden -ErrorAction Stop
        Write-Host 'Pendamping mulai dijalankan. Tunggu ikon POS58 siap di dekat jam Windows.'
    }catch{
        Write-Warning 'Pendamping belum dapat dimulai. Klik shortcut Baturaden 25 POS58 di Desktop.'
    }
} catch {
    Write-Host ('GAGAL: '+$_.Exception.Message) -ForegroundColor Red
    exit 1
}
