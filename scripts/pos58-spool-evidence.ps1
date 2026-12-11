[CmdletBinding()]
param(
    [Parameter(Mandatory)][guid]$RequestId,
    [Parameter(Mandatory)][ValidatePattern('^[A-Fa-f0-9]{40}$')][string]$CertificateThumbprint,
    [Parameter(Mandatory)][string]$OutputPath,
    [ValidateRange(1,30)][int]$TimeoutSeconds = 10,
    [uri]$AuditOrigin
)

$ErrorActionPreference = 'Stop'
if ($RequestId -eq [guid]::Empty) { throw 'ID permintaan tidak valid.' }
if ($AuditOrigin -and (-not $AuditOrigin.IsAbsoluteUri -or
    ($AuditOrigin.Scheme -ne 'https' -and -not ($AuditOrigin.Scheme -eq 'http' -and $AuditOrigin.Host -eq '127.0.0.1')) -or
    $AuditOrigin.AbsolutePath -ne '/' -or $AuditOrigin.UserInfo -or $AuditOrigin.Query -or $AuditOrigin.Fragment)) {
    throw 'Origin audit lokal tidak valid.'
}
$printer = Get-Printer -Name 'POS-58 (1)'
if ($printer.PortName -ne 'USB002' -or $printer.DriverName -ne 'POS-58 11.3.0.1') {
    throw 'Antrean POS58 tidak cocok.'
}
$companion = Join-Path $PSScriptRoot 'pos58-print-companion.ps1'
$terminal = & $companion -ShowTerminalId
$certificate = Get-Item -LiteralPath "Cert:\CurrentUser\My\$CertificateThumbprint"
$rsa = [Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($certificate)
if (-not $rsa) { throw 'Kunci terminal RSA tidak tersedia.' }

try {
    $name = 'B25 STRUK RESMI GDI ' + $RequestId.ToString('D')
    $end = [DateTimeOffset]::UtcNow.AddSeconds($TimeoutSeconds)
    $jobId = $null
    $submitted = $false
    do {
        $jobs = @(Get-PrintJob -PrinterName $printer.Name | Where-Object DocumentName -ceq $name)
        if ($jobs.Count -gt 1) { throw 'Ada lebih dari satu job untuk permintaan yang sama.' }
        if ($jobs.Count -eq 1) {
            $job = $jobs[0]
            if ($jobId -and $jobId -ne $job.ID) { throw 'Job ID berubah untuk permintaan yang sama.' }
            $jobId = [int]$job.ID
            if ($job.Size -gt 0 -and ($job.JobStatus -match 'Printing|Printed|Complete' -or $job.PagesPrinted -gt 0)) {
                $submitted = $true
                break
            }
        }
        Start-Sleep -Milliseconds 100
    } while ([DateTimeOffset]::UtcNow -lt $end)

    $status = if ($submitted) { 'SPOOL_SUBMITTED' } else { 'SUBMISSION_UNCERTAIN' }
    $event = @{
        event_id = [guid]::NewGuid().ToString('D'); print_request_id = $RequestId.ToString('D')
        terminal_id = $terminal; job_id = $jobId; status = $status
        observed_at_ms = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    }
    $payload = [Text.Encoding]::UTF8.GetBytes(($event | ConvertTo-Json -Compress))
    $sig = $rsa.SignData($payload, [Security.Cryptography.HashAlgorithmName]::SHA256,
        [Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $record = @{
        terminal_id = $terminal
        payload = [Convert]::ToBase64String($payload); signature = [Convert]::ToBase64String($sig)
    } | ConvertTo-Json -Compress
    $target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
    $file = [IO.File]::Open($target, [IO.FileMode]::CreateNew)
    try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($record)
        $file.Write($bytes, 0, $bytes.Length)
        $file.Flush($true)
    } finally { $file.Dispose() }
    $auditRecorded = $false
    if ($AuditOrigin) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Method Post -Uri ([uri]::new($AuditOrigin, '/api/pos58/spool-evidence')) `
                -ContentType 'application/json' -Body $record -MaximumRedirection 0 -TimeoutSec 10
            $auditRecorded = $response.StatusCode -eq 204
        } catch {
            Write-Warning 'Bukti spooler tersimpan lokal. Status audit server belum pasti. Jangan cetak ulang.'
        }
    }
    [pscustomobject]@{ PrintRequestId = $RequestId; EventId = $event.event_id; JobId = $jobId; Status = $status; AuditRecorded = $auditRecorded }
} finally { $rsa.Dispose() }
