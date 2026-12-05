[CmdletBinding(DefaultParameterSetName='Import', SupportsShouldProcess, ConfirmImpact='High')]
param(
    [Parameter(Mandatory, ParameterSetName='New')][string]$NewDemoPackage,
    [Parameter(ParameterSetName='New')][string]$CopyOf,
    [Parameter(Mandatory, ParameterSetName='Import')][string]$PackagePath,
    [Parameter(ParameterSetName='Import')][string]$PreviewPath,
    [Parameter(ParameterSetName='Import')][switch]$PrintOnce,
    [Parameter(ParameterSetName='Import')][switch]$VerifyPackageOnly,
    [Parameter(ParameterSetName='Import')]
    [Parameter(ParameterSetName='Gui')]
    [Parameter(ParameterSetName='Inbox')][switch]$EnableOfficialPhysicalPrint,
    [Parameter(ParameterSetName='Import')]
    [Parameter(ParameterSetName='Gui')][switch]$PreviewOnly,
    [Parameter(Mandatory, ParameterSetName='Gui')][switch]$Gui,
    [Parameter(Mandatory, ParameterSetName='Identity')][switch]$ShowTerminalId,
    [Parameter(Mandatory, ParameterSetName='Inbox')][switch]$WatchInbox,
    [Parameter(ParameterSetName='Inbox')][switch]$ScanOnce,
    [Parameter(ParameterSetName='Inbox')][string]$InboxPath,
    [Parameter(Mandatory, ParameterSetName='Test')][switch]$SelfTest,
    [Parameter(ParameterSetName='Test')][guid]$ReplayTestId = [guid]::Empty
)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    throw 'Jalankan pendamping dengan Windows PowerShell 5.1 (powershell.exe) untuk renderer GDI.'
}
Add-Type -AssemblyName System.Security
$renderer = Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
try { $sid = $identity.User.Value } finally { $identity.Dispose() }
$machine = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Cryptography' -Name MachineGuid).MachineGuid
if (-not $machine -or -not $sid) { throw 'Identitas terminal tidak tersedia.' }
$sha = [Security.Cryptography.SHA256]::Create()
try {
    $terminalBytes = $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("baturaden-pos58-demo-v1|$machine|$sid"))
} finally { $sha.Dispose() }
$terminalId = [Convert]::ToBase64String($terminalBytes)
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$culture = [Globalization.CultureInfo]::GetCultureInfo('id-ID')
if ($ShowTerminalId) { $terminalId; return }

function New-DemoData {
    [pscustomobject]@{
        schema = 'pos58-demo-v1'; terminal_id = $terminalId
        print_request_id = [guid]::NewGuid().ToString('D'); payment_id = [guid]::NewGuid().ToString('D')
        print_no = 1; reference = 'DEMO-001'; room = '09'; room_type = 'Standard'; package_name = '2 Jam'
        check_in = '04/12/2026 14:00'; check_out = '04/12/2026 16:00'; amount = 80000; paid = 80000
    }
}

function Export-DemoData($path, $data) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($data | ConvertTo-Json -Compress))
    $sealed = [Security.Cryptography.ProtectedData]::Protect($bytes, $terminalBytes, $scope)
    $resolved = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($path)
    $file = [IO.File]::Open($resolved, [IO.FileMode]::CreateNew)
    try {
        $encoded = [Text.Encoding]::ASCII.GetBytes([Convert]::ToBase64String($sealed))
        $file.Write($encoded, 0, $encoded.Length)
    } finally { $file.Dispose() }
}

function Import-DemoData($path) {
    $file = [IO.File]::OpenRead((Resolve-Path -LiteralPath $path).ProviderPath)
    try {
        if ($file.Length -lt 1 -or $file.Length -gt 16000) { throw 'Ukuran paket tidak valid.' }
        $reader = [IO.StreamReader]::new($file)
        try { $encoded = $reader.ReadToEnd() } finally { $reader.Dispose() }
    } finally { $file.Dispose() }
    $officialPreview = $encoded.StartsWith('B25POS58O1.', [StringComparison]::Ordinal)
    $officialPhysical = $encoded.StartsWith('B25POS58P1.', [StringComparison]::Ordinal)
    $official = $officialPreview -or $officialPhysical
    $signed = $official -or $encoded.StartsWith('B25POS58S1.', [StringComparison]::Ordinal)
    if ($signed) {
        $parts = $encoded.Split('.')
        if ($parts.Count -ne 3) { throw 'Format paket bertanda tangan tidak valid.' }
        $keyName = if ($officialPhysical) { 'pos58-official-print-public-key.json' }
            elseif ($officialPreview) { 'pos58-official-preview-public-key.json' }
            else { 'pos58-demo-public-key.json' }
        $keyPath = Join-Path $PSScriptRoot $keyName
        if (-not (Test-Path -LiteralPath $keyPath -PathType Leaf)) { throw 'Kunci paket belum dipasang pada pendamping.' }
        $key = Get-Content -LiteralPath $keyPath -Raw | ConvertFrom-Json
        $parameters = New-Object Security.Cryptography.RSAParameters
        $parameters.Modulus = [Convert]::FromBase64String($key.modulus)
        $parameters.Exponent = [Convert]::FromBase64String($key.exponent)
        if ($parameters.Modulus.Length -lt 256 -or $parameters.Modulus.Length -gt 512 -or
            $parameters.Exponent.Length -ne 3 -or [Convert]::ToBase64String($parameters.Exponent) -cne 'AQAB') {
            throw 'Kunci publik DEMO tidak valid.'
        }
        $bytes = [Convert]::FromBase64String($parts[1])
        $signature = [Convert]::FromBase64String($parts[2])
        $rsa = [Security.Cryptography.RSA]::Create()
        try {
            $rsa.ImportParameters($parameters)
            if (-not $rsa.VerifyData($bytes, $signature, [Security.Cryptography.HashAlgorithmName]::SHA256,
                    [Security.Cryptography.RSASignaturePadding]::Pkcs1)) { throw 'Tanda tangan DEMO tidak valid.' }
        } finally { $rsa.Dispose() }
    } else {
        try {
            $sealed = [Convert]::FromBase64String($encoded)
            $bytes = [Security.Cryptography.ProtectedData]::Unprotect($sealed, $terminalBytes, $scope)
        } catch { throw 'Paket rusak atau berasal dari terminal atau pengguna Windows lain.' }
    }
    $data = [Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
    if ($official) {
        Assert-OfficialPreview $data -Physical:$officialPhysical
        Assert-DemoExpiry $data
        return $data
    }

    $fields = @('schema','terminal_id','print_request_id','payment_id','print_no','reference',
        'room','room_type','package_name','check_in','check_out','amount','paid')
    $schema = 'pos58-demo-v1'
    if ($signed) {
        $schema = 'pos58-web-demo-v1'
        $fields += 'expires_at_ms'
    }
    if ($data -isnot [pscustomobject] -or
        @(Compare-Object $fields @($data.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
        $data.schema -isnot [string] -or $data.terminal_id -isnot [string] -or
        $data.schema -cne $schema -or $data.terminal_id -cne $terminalId) {
        throw 'Skema atau identitas terminal tidak valid.'
    }
    foreach ($field in 'print_request_id','payment_id') {
        $id = [guid]::Empty
        if ($data.$field -isnot [string] -or -not [guid]::TryParseExact($data.$field, 'D', [ref]$id) -or
            $id -eq [guid]::Empty) { throw "Identitas tidak valid: $field" }
        $data.$field = $id.ToString('D')
    }
    if (($data.print_no -isnot [int] -and $data.print_no -isnot [long]) -or
        $data.print_no -lt 1 -or $data.print_no -gt 99 -or
        $data.reference -isnot [string] -or $data.reference -cnotmatch '\ADEMO-[0-9]{3}\z') {
        throw 'Nomor atau referensi DEMO tidak valid.'
    }
    foreach ($field in 'room','room_type','package_name') {
        if ($data.$field -isnot [string] -or $data.$field -cnotmatch '\A[A-Za-z0-9 -]{1,24}\z' -or
            [string]::IsNullOrWhiteSpace($data.$field)) { throw "Rincian tidak valid: $field" }
    }
    $in = [datetime]::MinValue
    $out = [datetime]::MinValue
    $style = [Globalization.DateTimeStyles]::None
    if ($data.check_in -isnot [string] -or $data.check_out -isnot [string] -or
        -not [datetime]::TryParseExact($data.check_in, 'dd/MM/yyyy HH:mm', $culture, $style, [ref]$in) -or
        -not [datetime]::TryParseExact($data.check_out, 'dd/MM/yyyy HH:mm', $culture, $style, [ref]$out) -or
        $out -le $in) { throw 'Waktu check-in/check-out tidak valid.' }
    if (($data.amount -isnot [int] -and $data.amount -isnot [long]) -or
        ($data.paid -isnot [int] -and $data.paid -isnot [long]) -or $data.amount -lt 1 -or
        $data.amount -gt 99999999 -or $data.paid -lt 1 -or $data.paid -gt $data.amount) {
        throw 'Nominal DEMO tidak valid.'
    }
    Assert-DemoExpiry $data
    return $data
}

function Test-OfficialText($value) {
    return $value -is [string] -and $value.Length -le 96 -and
        -not [string]::IsNullOrWhiteSpace($value) -and $value -cnotmatch '[\p{C}\p{Zl}\p{Zp}<>]'
}

function Test-OfficialMoney($value) {
    return ($value -is [int] -or $value -is [long]) -and $value -ge 0 -and $value -le 999999999
}

function Test-OfficialTime($value) {
    $parsed = [DateTimeOffset]::MinValue
    return $value -is [string] -and $value -cmatch '\A\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)\z' -and
        [DateTimeOffset]::TryParse($value,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::None,[ref]$parsed)
}

function Assert-OfficialPreview($data, [switch]$Physical) {
    $expectedSchema = if ($Physical) { 'pos58-official-print-v1' } else { 'pos58-official-preview-v1' }
    $fields = @('schema','terminal_id','receipt_id','payment_id','actor_id','print_request_id','print_no',
        'transaction_number','registration_number','payment_reference','transaction_type','room','room_type',
        'package_name','check_in','check_out','current_payment','payment_history','total_bill','total_paid',
        'outstanding_balance','extra_guest_charge','payment_status','expires_at_ms')
    $hasRefund = 'refund_total' -cin @($data.PSObject.Properties.Name)
    if ($hasRefund) {
        $fields += 'refund_total'
    }
    if ($data -isnot [pscustomobject] -or @(Compare-Object $fields @($data.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
        $data.schema -isnot [string] -or $data.schema -cne $expectedSchema -or
        $data.terminal_id -isnot [string] -or $data.terminal_id -cne $terminalId) {
        throw 'Skema atau identitas terminal pratinjau resmi tidak valid.'
    }
    foreach ($field in 'receipt_id','payment_id','actor_id','print_request_id') {
        $id = [guid]::Empty
        if ($data.$field -isnot [string] -or -not [guid]::TryParseExact($data.$field,'D',[ref]$id) -or $id -eq [guid]::Empty) {
            throw "ID pratinjau resmi tidak valid: $field"
        }
    }
    if (($data.print_no -isnot [int] -and $data.print_no -isnot [long]) -or $data.print_no -lt 1 -or $data.print_no -gt 9999 -or
        $data.transaction_type -isnot [string] -or $data.transaction_type -cnotin @('BOOKING','WALK_IN')) {
        throw 'Nomor cetak atau jenis transaksi tidak valid.'
    }
    foreach ($field in 'transaction_number','registration_number','payment_reference','room','room_type','package_name','payment_status') {
        if (-not (Test-OfficialText $data.$field)) { throw "Rincian pratinjau tidak valid: $field" }
    }
    foreach ($field in 'total_bill','total_paid','outstanding_balance','extra_guest_charge') {
        if (-not (Test-OfficialMoney $data.$field)) { throw "Nominal pratinjau tidak valid: $field" }
    }
    if ($hasRefund -and -not (Test-OfficialMoney $data.refund_total)) { throw 'Nominal refund tidak valid.' }
    if (-not (Test-OfficialTime $data.check_in) -or ($null -ne $data.check_out -and -not (Test-OfficialTime $data.check_out))) {
        throw 'Waktu pratinjau tidak valid.'
    }
    if ($data.payment_history -isnot [array] -or $data.payment_history.Count -gt 20) { throw 'Riwayat pratinjau tidak valid.' }
    foreach ($payment in @($data.current_payment) + $data.payment_history) {
        if ($payment -isnot [pscustomobject] -or
            @(Compare-Object @('amount','method','kind','created_at') @($payment.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
            $payment.method -isnot [string] -or $payment.method -cnotin @('Cash','QRIS','Transfer') -or
            -not (Test-OfficialMoney $payment.amount) -or -not (Test-OfficialText $payment.kind) -or
            -not (Test-OfficialTime $payment.created_at)) { throw 'Rincian pembayaran pratinjau tidak valid.' }
    }
}

function Assert-DemoExpiry($data) {
    $minutes = switch -CaseSensitive ($data.schema) {
        'pos58-web-demo-v1' {31}
        'pos58-official-preview-v1' {6}
        'pos58-official-print-v1' {6}
        default {return}
    }
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($data.expires_at_ms -isnot [long] -or $data.expires_at_ms -le $now -or
        $data.expires_at_ms -gt ($now + $minutes * 60 * 1000)) { throw 'Masa berlaku paket web tidak valid.' }
}

function Test-PackagePreviewOnly($data) {
    return $PreviewOnly.IsPresent -or
        ($data.schema -cne 'pos58-demo-v1' -and
         -not ($data.schema -ceq 'pos58-official-print-v1' -and $EnableOfficialPhysicalPrint.IsPresent))
}

function Write-PrintEvent($file, $data, $status, $detail) {
    $record = [ordered]@{
        utc = [datetime]::UtcNow.ToString('o'); terminal_id = $terminalId; printer = 'POS-58 (1)'
        print_request_id = $data.print_request_id; payment_id = $data.payment_id
        print_no = $data.print_no; status = $status; detail = $detail
    }
    $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json -Compress) + [Environment]::NewLine)
    $file.Write($bytes, 0, $bytes.Length)
    $file.Flush($true)
}

function Open-PrintReservation($directory, $data) {
    [void][IO.Directory]::CreateDirectory($directory)
    if ($data.print_no -gt 1) {
        $previous = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, ($data.print_no - 1))
        if (-not [IO.File]::Exists($previous)) { throw 'Cetak sebelumnya belum tercatat.' }
        $last = Get-Content -LiteralPath $previous -Tail 1 | ConvertFrom-Json
        if ($last.status -cne 'SUBMITTED_PHYSICAL_UNVERIFIED' -or $last.payment_id -cne $data.payment_id -or
            $last.terminal_id -cne $terminalId -or $last.print_no -ne ($data.print_no - 1)) {
            throw 'Status cetak sebelumnya belum pasti. Periksa antrean dan hasil fisik.'
        }
    }
    $path = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, $data.print_no)
    try { $file = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read) }
    catch [IO.IOException] { throw 'Urutan cetak sudah dicadangkan atau jurnal tidak tersedia.' }
    try {
        Write-PrintEvent $file $data 'RESERVED' $null
        $requestPath = Join-Path $directory ($data.print_request_id + '.request')
        try { $request = [IO.File]::Open($requestPath, [IO.FileMode]::CreateNew) }
        catch [IO.IOException] { throw 'Print request sudah dicadangkan atau jurnal tidak tersedia.' }
        try { $request.Flush($true) } finally { $request.Dispose() }
        return $file
    } catch {
        $file.Dispose()
        throw
    }
}

function Invoke-DemoRender($data, [switch]$Submit, [string]$OutputPath) {
    $previewMode = Test-PackagePreviewOnly $data
    if ($previewMode -and $Submit) { throw 'Preview Only: pengiriman fisik dinonaktifkan.' }
    if ($data.schema -cin @('pos58-official-preview-v1','pos58-official-print-v1')) {
        $copy = if ($data.print_no -gt 1) { 'SALINAN ' + ($data.print_no - 1) } else { '' }
        $payment = $data.current_payment
        $lines = @(
            "No. transaksi: $($data.transaction_number)", "Registrasi: $($data.registration_number)",
            "Referensi: $($data.payment_reference)", "Jenis: $($data.transaction_type)",
            "Kamar $($data.room) - $($data.room_type)", "Paket: $($data.package_name)",
            "Check-in: $($data.check_in)", "Check-out snapshot: $($data.check_out)",
            "Pembayaran: $($payment.kind) - $($payment.method)",
            "Nominal: Rp $($payment.amount.ToString('N0',$culture))", "Waktu bayar: $($payment.created_at)",
            "Total tagihan: Rp $($data.total_bill.ToString('N0',$culture))",
            "Total dibayar: Rp $($data.total_paid.ToString('N0',$culture))",
            "Sisa tagihan: Rp $($data.outstanding_balance.ToString('N0',$culture))",
            "Tamu tambahan: Rp $($data.extra_guest_charge.ToString('N0',$culture))",
            "Status: $($data.payment_status)", "Nomor cetak: $($data.print_no)"
        )
        if ('refund_total' -cin @($data.PSObject.Properties.Name)) {
            $lines += "Refund: Rp $($data.refund_total.ToString('N0',$culture))"
        }
        foreach ($entry in $data.payment_history) {
            $lines += "Riwayat: $($entry.kind) $($entry.method) Rp $($entry.amount.ToString('N0',$culture)) $($entry.created_at)"
        }
        if ($data.schema -ceq 'pos58-official-print-v1' -and $Submit) {
            & $renderer -OfficialPrint -PrintOnce -ReceiptLines $lines -CopyLabel $copy -RequestId ([guid]$data.print_request_id)
        } else {
            & $renderer -OfficialPreview -PreviewPath $OutputPath -ReceiptLines $lines -CopyLabel $copy
        }
        return
    }
    $charge = $data.amount.ToString('N0', $culture)
    $paid = $data.paid.ToString('N0', $culture)
    $balance = ($data.amount - $data.paid).ToString('N0', $culture)
    $copy = if ($data.print_no -gt 1) { 'SALINAN ' + ($data.print_no - 1) } else { '' }
    $options = @{
        FullReceipt = $true; PrintOnce = $Submit; PreviewOnly = $previewMode; PreviewPath = $OutputPath
        CopyLabel = $copy; RequestId = [guid]$data.print_request_id
        ReceiptLines = @(
            "Referensi: $($data.reference)", "Kamar $($data.room) - $($data.room_type)",
            "Paket: $($data.package_name)", "Check-in: $($data.check_in)", "Check-out: $($data.check_out)",
            "Biaya kamar: Rp $charge", "Total tagihan: Rp $charge", "Dibayar tunai: Rp $paid", "Sisa tagihan: Rp $balance"
        )
    }
    & $renderer @options
}

function Receive-Pos58Inbox($folder, $state, [switch]$Once) {
    for (;;) {
        foreach ($file in Get-ChildItem -LiteralPath $folder -File -Filter 'baturaden-struk-*.pos58') {
            if ($file.Length -lt 1 -or $file.Name -cnotmatch '^baturaden-struk-(preview|resmi)-[0-9a-f-]{36}\.pos58
            $marker = Join-Path $state "$requestId.preview"
            try { $claim = [IO.File]::Open($marker, [IO.FileMode]::CreateNew) }
            catch [IO.IOException] { continue }
            try { $claim.Flush($true) } finally { $claim.Dispose() }

            # A consumed package is never redispatched automatically. Manual
            # import remains available for inspecting an interrupted preview.
            $png = Join-Path $state "$requestId.png"
            try {
                Invoke-DemoRender $package -OutputPath $png
                "Preview Only diterima: $requestId"
                if (-not $Once) {
                    $form = New-Object Windows.Forms.Form
                    $picture = New-Object Windows.Forms.PictureBox
                    try {
                        $form.Text = 'Preview Only - Snapshot Struk POS58'
                        $form.ClientSize = New-Object Drawing.Size(420, 690)
                        $picture.Image = [Drawing.Image]::FromFile($png)
                        $picture.Dock = 'Fill'
                        $picture.SizeMode = 'Zoom'
                        $form.Controls.Add($picture)
                        [void]$form.ShowDialog()
                    } finally {
                        if ($picture.Image) { $picture.Image.Dispose() }
                        $form.Dispose()
                    }
                }
            } catch {
                Write-Warning "Pratinjau $requestId belum berhasil. Periksa paket secara manual. Tidak ada pengiriman ulang otomatis."
            } finally { if ([IO.File]::Exists($png)) { [IO.File]::Delete($png) } }
        }
        if ($Once) { return }
        Start-Sleep -Milliseconds 750
    }
}

if ($WatchInbox) {
    if (-not $InboxPath) {
        $InboxPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Inbox'
    }
    $folder = [IO.Directory]::CreateDirectory($InboxPath).FullName
    $state = [IO.Directory]::CreateDirectory((Join-Path $folder '.preview-state')).FullName
    if (-not $ScanOnce) {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        [Windows.Forms.Clipboard]::SetText($folder)
        $mode = if ($EnableOfficialPhysicalPrint) { 'CETAK FISIK RESMI DIAKTIFKAN. Hanya paket bertanda tangan khusus cetak yang akan dikirim ke POS-58 (1).' }
            else { 'Preview Only: pengiriman fisik OFF.' }
        [void][Windows.Forms.MessageBox]::Show("$mode`nFolder disalin. Pilih folder ini di browser: $folder", 'Pendamping POS58')
    }
    Receive-Pos58Inbox $folder $state -Once:$ScanOnce
    return
}

if ($SelfTest) {
    $testId = if ($ReplayTestId -ne [guid]::Empty) { $ReplayTestId } else { [guid]::NewGuid() }
    $scratch = Join-Path ([IO.Path]::GetTempPath()) ('pos58-test-' + $testId.ToString('N'))
    $journal = Join-Path $scratch 'journal'
    $path = Join-Path $scratch 'demo.pos58'
    if ($ReplayTestId -ne [guid]::Empty) {
        $journal = Join-Path $scratch 'restart'
        $original = Import-DemoData $path
        $copy = Import-DemoData (Join-Path $scratch 'copy.pos58')
        $cases = @(
            @{ Data = $original; Error = 'Urutan cetak sudah dicadangkan atau jurnal tidak tersedia.' }
            @{ Data = $copy; Error = 'Status cetak sebelumnya belum pasti. Periksa antrean dan hasil fisik.' }
        )
        foreach ($case in $cases) {
            try { $unexpected = Open-PrintReservation $journal $case.Data }
            catch {
                if ($_.Exception.Message -cne $case.Error) { throw }
                continue
            }
            $unexpected.Dispose()
            throw 'Restart replay or copy after an uncertain result was accepted.'
        }
        'PASS: fresh PowerShell process rejected replay and copy after an uncertain result.'
        return
    }
    [void][IO.Directory]::CreateDirectory($scratch)
    Export-DemoData $path (New-DemoData)
    $first = Import-DemoData $path
    Invoke-DemoRender $first
    $copy = $first.PSObject.Copy()
    $copy.print_no = 2
    $copy.print_request_id = [guid]::NewGuid().ToString('D')
    $file = Open-PrintReservation $journal $first
    try {
        foreach ($attempt in @($first, $copy)) {
            try { $unexpected = Open-PrintReservation $journal $attempt } catch { $unexpected = $null }
            if ($unexpected) { $unexpected.Dispose(); throw 'Duplicate or out-of-order submission accepted.' }
        }
        Write-PrintEvent $file $first 'SUBMITTED_PHYSICAL_UNVERIFIED' 'SIMULATION ONLY'
    } finally { $file.Dispose() }
    $replayed = $first.PSObject.Copy()
    $replayed.payment_id = [guid]::NewGuid().ToString('D')
    try { $unexpected = Open-PrintReservation $journal $replayed } catch { $unexpected = $null }
    if ($unexpected) { $unexpected.Dispose(); throw 'Duplicate request ID accepted.' }
    $file = Open-PrintReservation $journal $copy
    $file.Dispose()
    Invoke-DemoRender $copy
    $uncertainJournal = Join-Path $scratch 'restart'
    $file = Open-PrintReservation $uncertainJournal $first
    try { Write-PrintEvent $file $first 'ERROR_SUBMISSION_UNCERTAIN' 'SIMULATION ONLY' }
    finally { $file.Dispose() }
    # The child reads only this test fixture and never enters the print branch.
    Export-DemoData (Join-Path $scratch 'copy.pos58') $copy
    & (Join-Path $PSHOME 'powershell.exe') -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -SelfTest -ReplayTestId $testId
    if ($LASTEXITCODE -ne 0) { throw 'Restart verification failed.' }
    foreach ($mode in 'terminal','extra-field','amount','command-as-text','tamper') {
        $bad = $first.PSObject.Copy()
        switch ($mode) {
            'terminal' { $bad.terminal_id = 'other-terminal' }
            'extra-field' { $bad | Add-Member -NotePropertyName command -NotePropertyValue 'unexpected' }
            'amount' { $bad.paid = -1 }
            'command-as-text' { $bad.room = 'x; Start-Process calc' }
        }
        $badPath = Join-Path $scratch "$mode.pos58"
        Export-DemoData $badPath $bad
        if ($mode -eq 'tamper') { [IO.File]::AppendAllText($badPath, '!') }
        try { $unexpected = Import-DemoData $badPath } catch { $unexpected = $null }
        if ($unexpected) { throw "Invalid package accepted: $mode" }
    }
    "PASS: import, terminal, schema, duplicate, copy order and GDI. No print. Test data: $scratch"
    return
}

if ($PSCmdlet.ParameterSetName -eq 'New') {
    $data = if ($CopyOf) { Import-DemoData $CopyOf } else { New-DemoData }
    if ($CopyOf) {
        if ($data.schema -cne 'pos58-demo-v1') { throw 'Salinan paket web harus diterbitkan oleh server.' }
        if ($data.print_no -ge 99) { throw 'Batas nomor salinan tercapai.' }
        $data.print_no++
        $data.print_request_id = [guid]::NewGuid().ToString('D')
    }
    Export-DemoData $NewDemoPackage $data
    Get-Item -LiteralPath $NewDemoPackage
    return
}

if ($Gui) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    try {
        $picker = New-Object Windows.Forms.OpenFileDialog
        $picker.Filter = 'Paket Baturaden POS58 (*.pos58)|*.pos58'
        $picker.Title = "Buka paket DEMO Baturaden POS58"
        [Windows.Forms.Clipboard]::SetText($terminalId)
        [void][Windows.Forms.MessageBox]::Show(
            "ID terminal disalin. Tempel ID ini pada formulir DEMO web jika perlu, lalu pilih paket unduhan.",
            'Pendamping POS58')
        try {
            if ($picker.ShowDialog() -ne 'OK') { return }
            $data = Import-DemoData $picker.FileName
        } finally { $picker.Dispose() }
        $preview = Join-Path ([IO.Path]::GetTempPath()) ('pos58-gui-' + [guid]::NewGuid().ToString('N') + '.png')
        Invoke-DemoRender $data -OutputPath $preview
        $form = New-Object Windows.Forms.Form
        $picture = New-Object Windows.Forms.PictureBox
        try {
            $previewMode = Test-PackagePreviewOnly $data
            $form.Text = if ($data.schema -ceq 'pos58-official-preview-v1') { 'Preview Only - Snapshot Struk POS58' }
                elseif ($data.schema -ceq 'pos58-official-print-v1' -and -not $previewMode) { 'Cetak Struk Resmi - POS-58 (1)' }
                elseif ($previewMode) { 'Preview Only - DEMO POS58' }
                else { 'Pratinjau DEMO - POS-58 (1)' }
            $form.ClientSize = New-Object Drawing.Size(420, 690)
            $picture.Image = [Drawing.Image]::FromFile($preview)
            $picture.Dock = 'Fill'
            $picture.SizeMode = 'Zoom'
            $form.Controls.Add($picture)
            if (-not $previewMode) {
                $confirm = New-Object Windows.Forms.Button
                $confirm.Text = if ($data.schema -ceq 'pos58-official-print-v1') { 'Cetak STRUK RESMI' } else { 'Cetak satu DEMO' }
                $confirm.Dock = 'Bottom'
                $confirm.DialogResult = 'OK'
                $form.Controls.Add($confirm)
            }
            $result = $form.ShowDialog()
            if ($previewMode -or $result -ne 'OK') { return }
        } finally {
            if ($picture.Image) { $picture.Image.Dispose() }
            $form.Dispose()
            if ([IO.File]::Exists($preview)) { [IO.File]::Delete($preview) }
        }
    } catch {
        [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Paket DEMO ditolak')
        throw
    }
} else {
    $data = Import-DemoData $PackagePath
    if ($VerifyPackageOnly) {
        if ($PrintOnce) { throw 'Mode validasi paket tidak boleh digabung dengan cetak fisik.' }
        "PASS: paket bertanda tangan valid, terminal dan waktu cocok. Tidak ada cetak."
        return
    }
    if ($PrintOnce -and (Test-PackagePreviewOnly $data)) {
        throw 'Preview Only: pengiriman fisik dinonaktifkan.'
    }
    Invoke-DemoRender $data -OutputPath $PreviewPath
    if (-not $PrintOnce -or -not $PSCmdlet.ShouldProcess('POS-58 (1)', "Kirim satu DEMO $($data.print_request_id)")) { return }
}

if (Test-PackagePreviewOnly $data) {
    throw 'Preview Only: pengiriman fisik dinonaktifkan.'
}
Assert-DemoExpiry $data
$ledger = if ($data.schema -ceq 'pos58-official-print-v1') {
    Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\journal'
} else {
    Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Demo\journal'
}
$file = Open-PrintReservation $ledger $data
try {
    try { Invoke-DemoRender $data -Submit }
    catch {
        Write-PrintEvent $file $data 'ERROR_SUBMISSION_UNCERTAIN' $_.Exception.Message
        throw
    }
    Write-PrintEvent $file $data 'SUBMITTED_PHYSICAL_UNVERIFIED' 'GDI returned without error.'
    [pscustomobject]@{
        PrintRequestId = $data.print_request_id
        PrintNo = $data.print_no
        Printer = 'POS-58 (1)'
        Status = 'SUBMITTED_PHYSICAL_UNVERIFIED'
    }
    if ($Gui) {
        [void][Windows.Forms.MessageBox]::Show(
            "Pekerjaan dikirim ke Windows. Periksa hasil fisik. ID: $($data.print_request_id)", 'Pendamping POS58')
    }
} finally { $file.Dispose() }
 -or
                ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            try { $package = Import-DemoData $file.FullName } catch { continue }
            $requestId = ([guid]$package.print_request_id).ToString('D')
            if ($package.schema -ceq 'pos58-official-print-v1') {
                if (-not $EnableOfficialPhysicalPrint -or $PreviewOnly) { continue }
                $ledger = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\journal'
                # Preflight the real driver and page bounds BEFORE reserving a
                # request. A reserved/uncertain job is NEVER silently retried.
                try { Invoke-DemoRender $package } catch {
                    Write-Warning "Printer resmi belum siap: $requestId. Tidak mencetak."
                    continue
                }
                $reservation = $null
                try {
                    $reservation = Open-PrintReservation $ledger $package
                    try {
                        Invoke-DemoRender $package -Submit
                        Write-PrintEvent $reservation $package 'SUBMITTED_PHYSICAL_UNVERIFIED' 'GDI returned without error; physical result not confirmed.'
                        "GDI resmi dikirim, hasil fisik belum pasti: $requestId"
                    } catch {
                        Write-PrintEvent $reservation $package 'ERROR_SUBMISSION_UNCERTAIN' $_.Exception.Message
                        Write-Warning "Status cetak $requestId tidak pasti. Jangan klik ulang atau mengirim ulang otomatis."
                    }
                } catch {
                    Write-Warning "Permintaan $requestId sudah ditangani atau tidak dapat dicadangkan."
                } finally { if ($reservation) { $reservation.Dispose() } }
                continue
            }
            if ($package.schema -cne 'pos58-official-preview-v1') { continue }
            $marker = Join-Path $state "$requestId.preview"
            try { $claim = [IO.File]::Open($marker, [IO.FileMode]::CreateNew) }
            catch [IO.IOException] { continue }
            try { $claim.Flush($true) } finally { $claim.Dispose() }

            # A consumed package is never redispatched automatically. Manual
            # import remains available for inspecting an interrupted preview.
            $png = Join-Path $state "$requestId.png"
            try {
                Invoke-DemoRender $package -OutputPath $png
                "Preview Only diterima: $requestId"
                if (-not $Once) {
                    $form = New-Object Windows.Forms.Form
                    $picture = New-Object Windows.Forms.PictureBox
                    try {
                        $form.Text = 'Preview Only - Snapshot Struk POS58'
                        $form.ClientSize = New-Object Drawing.Size(420, 690)
                        $picture.Image = [Drawing.Image]::FromFile($png)
                        $picture.Dock = 'Fill'
                        $picture.SizeMode = 'Zoom'
                        $form.Controls.Add($picture)
                        [void]$form.ShowDialog()
                    } finally {
                        if ($picture.Image) { $picture.Image.Dispose() }
                        $form.Dispose()
                    }
                }
            } catch {
                Write-Warning "Pratinjau $requestId belum berhasil. Periksa paket secara manual. Tidak ada pengiriman ulang otomatis."
            } finally { if ([IO.File]::Exists($png)) { [IO.File]::Delete($png) } }
        }
        if ($Once) { return }
        Start-Sleep -Milliseconds 750
    }
}

if ($WatchInbox) {
    if (-not $InboxPath) {
        $InboxPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Inbox'
    }
    $folder = [IO.Directory]::CreateDirectory($InboxPath).FullName
    $state = [IO.Directory]::CreateDirectory((Join-Path $folder '.preview-state')).FullName
    if (-not $ScanOnce) {
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        [Windows.Forms.Clipboard]::SetText($folder)
        [void][Windows.Forms.MessageBox]::Show("Folder Preview Only disalin. Pilih folder ini di browser: $folder", 'Pendamping POS58')
    }
    Receive-Pos58Inbox $folder $state -Once:$ScanOnce
    return
}

if ($SelfTest) {
    $testId = if ($ReplayTestId -ne [guid]::Empty) { $ReplayTestId } else { [guid]::NewGuid() }
    $scratch = Join-Path ([IO.Path]::GetTempPath()) ('pos58-test-' + $testId.ToString('N'))
    $journal = Join-Path $scratch 'journal'
    $path = Join-Path $scratch 'demo.pos58'
    if ($ReplayTestId -ne [guid]::Empty) {
        $journal = Join-Path $scratch 'restart'
        $original = Import-DemoData $path
        $copy = Import-DemoData (Join-Path $scratch 'copy.pos58')
        $cases = @(
            @{ Data = $original; Error = 'Urutan cetak sudah dicadangkan atau jurnal tidak tersedia.' }
            @{ Data = $copy; Error = 'Status cetak sebelumnya belum pasti. Periksa antrean dan hasil fisik.' }
        )
        foreach ($case in $cases) {
            try { $unexpected = Open-PrintReservation $journal $case.Data }
            catch {
                if ($_.Exception.Message -cne $case.Error) { throw }
                continue
            }
            $unexpected.Dispose()
            throw 'Restart replay or copy after an uncertain result was accepted.'
        }
        'PASS: fresh PowerShell process rejected replay and copy after an uncertain result.'
        return
    }
    [void][IO.Directory]::CreateDirectory($scratch)
    Export-DemoData $path (New-DemoData)
    $first = Import-DemoData $path
    Invoke-DemoRender $first
    $copy = $first.PSObject.Copy()
    $copy.print_no = 2
    $copy.print_request_id = [guid]::NewGuid().ToString('D')
    $file = Open-PrintReservation $journal $first
    try {
        foreach ($attempt in @($first, $copy)) {
            try { $unexpected = Open-PrintReservation $journal $attempt } catch { $unexpected = $null }
            if ($unexpected) { $unexpected.Dispose(); throw 'Duplicate or out-of-order submission accepted.' }
        }
        Write-PrintEvent $file $first 'SUBMITTED_PHYSICAL_UNVERIFIED' 'SIMULATION ONLY'
    } finally { $file.Dispose() }
    $replayed = $first.PSObject.Copy()
    $replayed.payment_id = [guid]::NewGuid().ToString('D')
    try { $unexpected = Open-PrintReservation $journal $replayed } catch { $unexpected = $null }
    if ($unexpected) { $unexpected.Dispose(); throw 'Duplicate request ID accepted.' }
    $file = Open-PrintReservation $journal $copy
    $file.Dispose()
    Invoke-DemoRender $copy
    $uncertainJournal = Join-Path $scratch 'restart'
    $file = Open-PrintReservation $uncertainJournal $first
    try { Write-PrintEvent $file $first 'ERROR_SUBMISSION_UNCERTAIN' 'SIMULATION ONLY' }
    finally { $file.Dispose() }
    # The child reads only this test fixture and never enters the print branch.
    Export-DemoData (Join-Path $scratch 'copy.pos58') $copy
    & (Join-Path $PSHOME 'powershell.exe') -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -SelfTest -ReplayTestId $testId
    if ($LASTEXITCODE -ne 0) { throw 'Restart verification failed.' }
    foreach ($mode in 'terminal','extra-field','amount','command-as-text','tamper') {
        $bad = $first.PSObject.Copy()
        switch ($mode) {
            'terminal' { $bad.terminal_id = 'other-terminal' }
            'extra-field' { $bad | Add-Member -NotePropertyName command -NotePropertyValue 'unexpected' }
            'amount' { $bad.paid = -1 }
            'command-as-text' { $bad.room = 'x; Start-Process calc' }
        }
        $badPath = Join-Path $scratch "$mode.pos58"
        Export-DemoData $badPath $bad
        if ($mode -eq 'tamper') { [IO.File]::AppendAllText($badPath, '!') }
        try { $unexpected = Import-DemoData $badPath } catch { $unexpected = $null }
        if ($unexpected) { throw "Invalid package accepted: $mode" }
    }
    "PASS: import, terminal, schema, duplicate, copy order and GDI. No print. Test data: $scratch"
    return
}

if ($PSCmdlet.ParameterSetName -eq 'New') {
    $data = if ($CopyOf) { Import-DemoData $CopyOf } else { New-DemoData }
    if ($CopyOf) {
        if ($data.schema -cne 'pos58-demo-v1') { throw 'Salinan paket web harus diterbitkan oleh server.' }
        if ($data.print_no -ge 99) { throw 'Batas nomor salinan tercapai.' }
        $data.print_no++
        $data.print_request_id = [guid]::NewGuid().ToString('D')
    }
    Export-DemoData $NewDemoPackage $data
    Get-Item -LiteralPath $NewDemoPackage
    return
}

if ($Gui) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    try {
        $picker = New-Object Windows.Forms.OpenFileDialog
        $picker.Filter = 'Paket Baturaden POS58 (*.pos58)|*.pos58'
        $picker.Title = "Buka paket DEMO Baturaden POS58"
        [Windows.Forms.Clipboard]::SetText($terminalId)
        [void][Windows.Forms.MessageBox]::Show(
            "ID terminal disalin. Tempel ID ini pada formulir DEMO web jika perlu, lalu pilih paket unduhan.",
            'Pendamping POS58')
        try {
            if ($picker.ShowDialog() -ne 'OK') { return }
            $data = Import-DemoData $picker.FileName
        } finally { $picker.Dispose() }
        $preview = Join-Path ([IO.Path]::GetTempPath()) ('pos58-gui-' + [guid]::NewGuid().ToString('N') + '.png')
        Invoke-DemoRender $data -OutputPath $preview
        $form = New-Object Windows.Forms.Form
        $picture = New-Object Windows.Forms.PictureBox
        try {
            $previewMode = Test-PackagePreviewOnly $data
            $form.Text = if ($data.schema -ceq 'pos58-official-preview-v1') { 'Preview Only - Snapshot Struk POS58' }
                elseif ($previewMode) { 'Preview Only - DEMO POS58' }
                else { 'Pratinjau DEMO - POS-58 (1)' }
            $form.ClientSize = New-Object Drawing.Size(420, 690)
            $picture.Image = [Drawing.Image]::FromFile($preview)
            $picture.Dock = 'Fill'
            $picture.SizeMode = 'Zoom'
            $form.Controls.Add($picture)
            if (-not $previewMode) {
                $confirm = New-Object Windows.Forms.Button
                $confirm.Text = 'Cetak satu DEMO'
                $confirm.Dock = 'Bottom'
                $confirm.DialogResult = 'OK'
                $form.Controls.Add($confirm)
            }
            $result = $form.ShowDialog()
            if ($previewMode -or $result -ne 'OK') { return }
        } finally {
            if ($picture.Image) { $picture.Image.Dispose() }
            $form.Dispose()
            if ([IO.File]::Exists($preview)) { [IO.File]::Delete($preview) }
        }
    } catch {
        [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, 'Paket DEMO ditolak')
        throw
    }
} else {
    $data = Import-DemoData $PackagePath
    if ($PrintOnce -and (Test-PackagePreviewOnly $data)) {
        throw 'Preview Only: pengiriman fisik dinonaktifkan.'
    }
    Invoke-DemoRender $data -OutputPath $PreviewPath
    if (-not $PrintOnce -or -not $PSCmdlet.ShouldProcess('POS-58 (1)', "Kirim satu DEMO $($data.print_request_id)")) { return }
}

if (Test-PackagePreviewOnly $data) {
    throw 'Preview Only: pengiriman fisik dinonaktifkan.'
}
Assert-DemoExpiry $data
$ledger = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Demo\journal'
$file = Open-PrintReservation $ledger $data
try {
    try { Invoke-DemoRender $data -Submit }
    catch {
        Write-PrintEvent $file $data 'ERROR_SUBMISSION_UNCERTAIN' $_.Exception.Message
        throw
    }
    Write-PrintEvent $file $data 'SUBMITTED_PHYSICAL_UNVERIFIED' 'GDI returned without error.'
    [pscustomobject]@{
        PrintRequestId = $data.print_request_id
        PrintNo = $data.print_no
        Printer = 'POS-58 (1)'
        Status = 'SUBMITTED_PHYSICAL_UNVERIFIED'
    }
    if ($Gui) {
        [void][Windows.Forms.MessageBox]::Show(
            "Pekerjaan dikirim ke Windows. Periksa hasil fisik. ID: $($data.print_request_id)", 'Pendamping POS58')
    }
} finally { $file.Dispose() }
