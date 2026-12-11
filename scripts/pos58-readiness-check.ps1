[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
# Read-only diagnostic: no settings mutation, network or print.
$result = [ordered]@{
    checked_at = (Get-Date).ToString('o')
    queue = $null
    driver = $null
    port = $null
    printer_status = $null
    pending_jobs = $null
    default_paper = $null
    print_service_operational_enabled = $null
    gdi_preflight = 'NOT_RUN'
    ready = $false
    detail = ''
}
try {
    $printer = Get-Printer -Name 'POS-58 (1)'
    $result.queue = $printer.Name
    $result.driver = $printer.DriverName
    $result.port = $printer.PortName
    $result.printer_status = [string]$printer.PrinterStatus
    $result.pending_jobs = @(Get-PrintJob -PrinterName $printer.Name).Count
    $result.default_paper = [string](Get-PrintConfiguration -PrinterName $printer.Name).PaperSize
    try {
        $log = Get-WinEvent -ListLog 'Microsoft-Windows-PrintService/Operational'
        $result.print_service_operational_enabled = [bool]$log.IsEnabled
    } catch { $result.print_service_operational_enabled = $null }
    if ($result.driver -ne 'POS-58 11.3.0.1' -or $result.port -ne 'USB002' -or
        $result.printer_status -ne 'Normal' -or $result.pending_jobs -ne 0) {
        throw 'Printer, driver, port, status atau antrean tidak sesuai baseline.'
    }
    $result.gdi_preflight = 'RUNNING'
    & (Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1') -FullReceipt -PreviewOnly
    $result.gdi_preflight = 'PASS'
    $result.ready = $true
    $result.detail = 'Preflight GDI sesuai baseline. Belum merupakan bukti fisik.'
} catch {
    if ($result.gdi_preflight -eq 'RUNNING') { $result.gdi_preflight = 'FAIL' }
    $result.detail = $_.Exception.Message
}
$result | ConvertTo-Json -Depth 3
if (-not $result.ready) { exit 1 }
