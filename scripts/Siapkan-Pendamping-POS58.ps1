$ErrorActionPreference = 'Stop'
try {
    $setup = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Setup'
    $sourceKey = Join-Path $setup 'pos58-official-print-public-key.json'
    if (-not (Test-Path -LiteralPath $sourceKey -PathType Leaf)) { throw 'Kunci publik belum tersedia. Jangan buat kunci baru; periksa folder Pos58Setup.' }
    $key = Get-Content -LiteralPath $sourceKey -Raw | ConvertFrom-Json
    if ([Convert]::FromBase64String($key.modulus).Length -ne 256 -or $key.exponent -cne 'AQAB') { throw 'Kunci publik tidak valid.' }
    $root = Split-Path -Parent $PSScriptRoot
    foreach ($file in @('scripts\pos58-print-companion.ps1','scripts\pos58-gdi-demo.ps1','src\assets\receipt-thermal-logo-monochrome.png')) {
        if (-not (Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)) { throw "File paket kurang: $file" }
    }
    $keyPath = Join-Path $PSScriptRoot 'pos58-official-print-public-key.json'
    if (Test-Path -LiteralPath $keyPath) {
        $existing = Get-Content -LiteralPath $keyPath -Raw | ConvertFrom-Json
        if ($existing.modulus -cne $key.modulus -or $existing.exponent -cne $key.exponent) { throw 'Kunci berbeda. Jangan timpa sebelum rekonsiliasi.' }
    } else { Copy-Item -LiteralPath $sourceKey -Destination $keyPath }
    $printer = Get-Printer -Name 'POS-58 (1)'
    if ($printer.DriverName -ne 'POS-58 11.3.0.1' -or $printer.PortName -ne 'USB002' -or $printer.PrinterStatus -ne 'Normal' -or @(Get-PrintJob -PrinterName $printer.Name).Count -ne 0) { throw 'Printer/antrean tidak sesuai baseline. Tidak mencetak.' }
    $inbox = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Inbox'
    if (Test-Path -LiteralPath $inbox) {
        if (@(Get-ChildItem -LiteralPath $inbox -File -Filter 'baturaden-struk-resmi-*.pos58').Count -gt 0) { throw 'Ada paket resmi lama dalam inbox. Periksa status sebelum menjalankan pendamping.' }
    }
    $null = New-Item -ItemType Directory -Force -Path $inbox
    Write-Host 'SIAP - Kunci publik tersedia, printer sesuai baseline.' -ForegroundColor Green
    Write-Host 'Tidak ada pencetakan. Jangan hapus jurnal lama.'
    Write-Host 'Untuk mengaktifkan watcher, klik Pendamping-POS58-Cetak-Resmi.cmd setelah publikasi.'
    Write-Host "Folder inbox: $inbox"
} catch { Write-Host ('GAGAL: '+$_.Exception.Message) -ForegroundColor Red; exit 1 }
