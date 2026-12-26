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
    [Parameter(ParameterSetName='Inbox')][switch]$Tray,
    [Parameter(Mandatory, ParameterSetName='TrayTest')][switch]$TraySelfTest,
    [Parameter(ParameterSetName='Inbox')][string]$InboxPath,
    [Parameter(ParameterSetName='Inbox')][string]$DownloadsPath,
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

function Assert-OfficialStayAction($event) {
    if ($event -isnot [pscustomobject] -or $event.kind -isnot [string] -or -not (Test-OfficialMoney $event.event_amount)) {
        throw 'Rincian Tindakan Menginap tidak valid.'
    }
    $eventFields=@('kind','event_amount')
    switch -CaseSensitive ($event.kind) {
        'room_transfer' {
            $eventFields+=@('source_room','target_room','source_type','target_type')
            foreach($f in @('source_room','target_room','source_type','target_type')) {
                if(-not (Test-OfficialText $event.$f)){throw 'Rincian pindah kamar tidak valid.'}
            }
        }
        'extra_guest' {
            $eventFields+=@('previous_guest_count','added_count','current_guest_count')
            foreach($f in @('previous_guest_count','added_count','current_guest_count')){
                if(($event.$f -isnot [int] -and $event.$f -isnot [long]) -or $event.$f -lt 1 -or $event.$f -gt 1000){throw 'Rincian tambah tamu tidak valid.'}
            }
            if($event.previous_guest_count+$event.added_count -ne $event.current_guest_count){throw 'Jumlah tamu tidak cocok.'}
        }
        'extend' {
            $eventFields+=@('extend_package','deadline_before','deadline_after')
            if($event.event_amount -le 0 -or -not (Test-OfficialText $event.extend_package) -or -not (Test-OfficialTime $event.deadline_before) -or
               -not (Test-OfficialTime $event.deadline_after) -or [DateTimeOffset]::Parse($event.deadline_after) -le [DateTimeOffset]::Parse($event.deadline_before)){
                throw 'Rincian extend tidak valid.'
            }
        }
        default {throw 'Jenis Tindakan Menginap tidak dikenal.'}
    }
    if(@(Compare-Object $eventFields @($event.PSObject.Properties.Name) -CaseSensitive).Count -ne 0){throw 'Skema Tindakan Menginap tidak valid.'}
}

# F&B uses the verified physical envelope and the same replay journal, never a Homestay payment layout.
function Assert-FnbOfficial($data,[switch]$Physical) {
    $fields=@('schema','layout','terminal_id','receipt_id','payment_id','actor_id','print_request_id','print_no','kind','transaction_number','room','paid_at','paid_by_name','method','items','total','note','expires_at_ms')
    if (-not $Physical -or $data.schema -cne 'pos58-official-print-v1' -or $data.terminal_id -cne $terminalId -or
        @(Compare-Object $fields @($data.PSObject.Properties.Name) -CaseSensitive).Count -ne 0) { throw 'Skema struk F&B tidak valid.' }
    foreach ($field in 'receipt_id','payment_id','actor_id','print_request_id') {
        $id=[guid]::Empty
        if ($data.$field -isnot [string] -or -not [guid]::TryParseExact($data.$field,'D',[ref]$id) -or $id -eq [guid]::Empty) { throw 'ID F&B tidak valid.' }
    }
    if ($data.receipt_id -cne $data.payment_id -or ($data.print_no -isnot [int] -and $data.print_no -isnot [long]) -or $data.print_no -lt 1 -or $data.print_no -gt 9999 -or
        $data.kind -cnotin @('PAYMENT','KITCHEN') -or $data.method -cnotin @('CASH','QRIS') -or $data.transaction_number -cnotmatch '^BTRDFNB-\d{6,}
    $expectedSchema = if ($Physical) { 'pos58-official-print-v1' } else { 'pos58-official-preview-v1' }
    $fields = @('schema','terminal_id','receipt_id','payment_id','actor_id','print_request_id','print_no',
        'transaction_number','registration_number','payment_reference','transaction_type','room','room_type',
        'package_name','check_in','check_out','current_payment','payment_history','total_bill','total_paid',
        'outstanding_balance','extra_guest_charge','payment_status','expires_at_ms')
    $hasDisplay = 'display_details' -cin @($data.PSObject.Properties.Name)
    if ($hasDisplay) {
        $fields += 'display_details'
        $details = $data.display_details
        if ($details -isnot [pscustomobject]) { throw 'Informasi struk tidak valid.' }
        $names = @($details.PSObject.Properties.Name)
        if ($names.Count -eq 0) { throw 'Informasi struk kosong.' }
        foreach ($name in $names) {
            if ($name -cin @('guest_name','guest_phone','served_by_name')) {
                if (-not (Test-OfficialText $details.$name)) { throw 'Informasi teks struk tidak valid.' }
            } elseif ($name -ceq 'guest_count') {
                if (($details.guest_count -isnot [int] -and $details.guest_count -isnot [long]) -or $details.guest_count -lt 1 -or $details.guest_count -gt 1000) { throw 'Jumlah tamu struk tidak valid.' }
            } elseif ($name -ceq 'day_mode') {
                if ($details.day_mode -isnot [string] -or $details.day_mode -cnotin @('weekday','weekend')) { throw 'Season struk tidak valid.' }
            } else { throw 'Kolom informasi struk tidak dikenal.' }
        }
    }
    $hasChargeDetails = 'charge_details' -cin @($data.PSObject.Properties.Name)
    if ($hasChargeDetails) { $fields += 'charge_details' }
    $hasComponents = 'payment_components' -cin @($data.PSObject.Properties.Name)
    if ($hasComponents) { $fields += 'payment_components' }
    $hasStay = 'stay_actions' -cin @($data.PSObject.Properties.Name)
    if ($hasStay) { $fields += 'stay_actions' }
    $hasLayout = 'layout' -cin @($data.PSObject.Properties.Name)
    if ($hasLayout) { $fields += 'layout' }
    $optionalCharges = @('room_transfer_charge','extend_charge','overtime_charge')
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name)) { $fields += $optionalCharge }
    }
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
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name) -and -not (Test-OfficialMoney $data.$optionalCharge)) {
            throw "Nominal pratinjau tidak valid: $optionalCharge"
        }
    }
    $sumCharges = [long]$data.extra_guest_charge
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name)) { $sumCharges += [long]$data.$optionalCharge }
    }
    if ($sumCharges -gt [long]$data.total_bill) { throw 'Rincian biaya melebihi total tagihan.' }
    if ($hasRefund -and -not (Test-OfficialMoney $data.refund_total)) { throw 'Nominal refund tidak valid.' }
    if ($data.total_paid -gt $data.total_bill -or $data.outstanding_balance -ne ($data.total_bill - $data.total_paid)) { throw 'Total bersih dan sisa tagihan tidak cocok.' }
    if (-not (Test-OfficialTime $data.check_in) -or ($null -ne $data.check_out -and -not (Test-OfficialTime $data.check_out))) {
        throw 'Waktu pratinjau tidak valid.'
    }
    if ($hasLayout -and ($data.layout -cne 'compact_charge' -or
        $data.current_payment.charge_kind -cnotin @('extra_guest','extend','overtime') -or
        -not (Test-OfficialMoney $data.current_payment.amount) -or $data.current_payment.amount -le 0)) {
        throw 'Layout pembayaran tambahan tidak sah.'
    }
    if ($hasChargeDetails) {
        $event=$data.charge_details
        if ($event -isnot [pscustomobject] -or $event.kind -cne $data.current_payment.charge_kind -or
            -not (Test-OfficialMoney $event.event_amount) -or $event.event_amount -lt $data.current_payment.amount) {
            throw 'Rincian aksi pembayaran tidak valid.'
        }
        $eventFields=@('kind','event_amount')
        switch -CaseSensitive ($event.kind) {
            'room_transfer' {
                $eventFields+=@('source_room','target_room','source_type','target_type')
                foreach($f in @('source_room','target_room','source_type','target_type')) {
                    if(-not (Test-OfficialText $event.$f)){throw 'Rincian pindah kamar tidak valid.'}
                }
            }
            'extra_guest' {
                $eventFields+=@('previous_guest_count','added_count','current_guest_count')
                foreach($f in @('previous_guest_count','added_count','current_guest_count')){
                    if(($event.$f -isnot [int] -and $event.$f -isnot [long]) -or $event.$f -lt 1 -or $event.$f -gt 1000){throw 'Rincian tambah tamu tidak valid.'}
                }
                if($event.previous_guest_count+$event.added_count -ne $event.current_guest_count){throw 'Jumlah tamu tidak cocok.'}
            }
            'extend' {
                $eventFields+=@('extend_package','deadline_before','deadline_after')
                if(-not (Test-OfficialText $event.extend_package) -or -not (Test-OfficialTime $event.deadline_before) -or
                   -not (Test-OfficialTime $event.deadline_after) -or [DateTimeOffset]::Parse($event.deadline_after) -le [DateTimeOffset]::Parse($event.deadline_before)){
                    throw 'Rincian extend tidak valid.'
                }
            }
            'overtime' {
                $eventFields+=@('deadline_before','hours_billed','hourly_rate')
                if(-not (Test-OfficialTime $event.deadline_before) -or ($event.hours_billed -isnot [int] -and $event.hours_billed -isnot [long]) -or
                   $event.hours_billed -lt 1 -or $event.hours_billed -gt 1000 -or -not (Test-OfficialMoney $event.hourly_rate) -or
                   $event.hourly_rate -le 0 -or ([long]$event.hours_billed*$event.hourly_rate) -ne $event.event_amount){
                    throw 'Rincian overtime tidak valid.'
                }
            }
            default {throw 'Jenis rincian aksi tidak dikenal.'}
        }
        if(@(Compare-Object $eventFields @($event.PSObject.Properties.Name) -CaseSensitive).Count -ne 0){throw 'Skema rincian aksi tidak valid.'}
    }
    if ($hasComponents) {
        $parts=@($data.payment_components)
        if ($data.payment_components -isnot [array] -or $parts.Count -lt 2 -or $parts.Count -gt 6 -or (-not $hasStay -and $parts.Count -ne 2)) { throw 'Jumlah komponen pembayaran gabungan tidak valid.' }
        $groupTotal=[long]0
        $componentIds=@()
        foreach($part in $parts) {
            $componentId=[guid]::Empty
            if($part -isnot [pscustomobject] -or @(Compare-Object @('payment_id','method','amount','created_at') @($part.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
                $part.payment_id -isnot [string] -or -not [guid]::TryParseExact($part.payment_id,'D',[ref]$componentId) -or $componentId -eq [guid]::Empty -or
                $part.method -cnotin @('Cash','QRIS','Transfer') -or -not (Test-OfficialMoney $part.amount) -or $part.amount -le 0 -or
                -not (Test-OfficialTime $part.created_at)) { throw 'Komponen pembayaran gabungan tidak valid.' }
            if($part.payment_id -cin $componentIds){ throw 'Komponen pembayaran gabungan tidak valid.' }
            $componentIds+=$part.payment_id
            $groupTotal+=[long]$part.amount
        }
        $last=$parts[$parts.Count-1]
        if((-not $hasStay -and $parts[0].method -ceq $last.method) -or
            $last.payment_id -cne $data.payment_id -or $last.method -cne $data.current_payment.method -or $last.amount -ne $data.current_payment.amount -or
            [DateTimeOffset]::Parse($last.created_at) -ne [DateTimeOffset]::Parse($data.current_payment.created_at) -or
            $groupTotal -gt $data.total_bill -or $groupTotal -gt ([long]$data.total_paid+[long]$data.refund_total) -or
            (-not $hasStay -and $data.current_payment.charge_kind -and (-not $hasChargeDetails -or $groupTotal -ne $data.charge_details.event_amount))) {
            throw 'Total atau identitas kelompok pembayaran gabungan tidak cocok.'
        }
    }
    if ($hasStay) {
        # One confirmation of several stay actions: one receipt, fees equal the money received.
        $actions=@($data.stay_actions)
        if ($data.stay_actions -isnot [array] -or $actions.Count -lt 2 -or $actions.Count -gt 3 -or $hasChargeDetails -or $hasLayout) {
            throw 'Rincian Tindakan Menginap tidak valid.'
        }
        $stayTotal=[long]0
        $stayKinds=@()
        $anchorPaid=$false
        foreach($action in $actions) {
            Assert-OfficialStayAction $action
            if($action.kind -cin $stayKinds){ throw 'Rincian Tindakan Menginap tidak valid.' }
            $stayKinds+=$action.kind
            $stayTotal+=[long]$action.event_amount
            if($action.kind -ceq $data.current_payment.charge_kind -and $action.event_amount -gt 0){ $anchorPaid=$true }
        }
        $received=[long]$data.current_payment.amount
        if($hasComponents){ $received=[long](@($data.payment_components)|Measure-Object -Property amount -Sum).Sum }
        if(-not $anchorPaid -or $stayTotal -ne $received){ throw 'Total Tindakan Menginap tidak cocok dengan pembayaran.' }
    }
    if ($data.payment_history -isnot [array] -or $data.payment_history.Count -gt 20) { throw 'Riwayat pratinjau tidak valid.' }
    foreach ($payment in @($data.current_payment) + $data.payment_history) {
        $paymentFields = @('amount','method','kind','created_at')
        if ('charge_kind' -cin @($payment.PSObject.Properties.Name)) { $paymentFields += 'charge_kind' }
        if ($payment -isnot [pscustomobject] -or
            @(Compare-Object $paymentFields @($payment.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
            $payment.method -isnot [string] -or $payment.method -cnotin @('Cash','QRIS','Transfer') -or
            -not (Test-OfficialMoney $payment.amount) -or -not (Test-OfficialText $payment.kind) -or
            -not (Test-OfficialTime $payment.created_at)) { throw 'Rincian pembayaran pratinjau tidak valid.' }
        if ('charge_kind' -cin @($payment.PSObject.Properties.Name) -and
            ($payment.charge_kind -isnot [string] -or $payment.charge_kind -cnotin @('extra_guest','room_transfer','extend','overtime'))) {
            throw 'Jenis biaya pada pembayaran tidak valid.'
        }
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

# Recovery only for a freshly verified official request, after explicit local
# operator confirmation. Missing ordinals are permanently retired, never
# represented as submitted. Existing uncertain or later records are not repaired.
function Test-RecoveredPrintGap($record, $data, $ordinal) {
    return $data.schema -ceq 'pos58-official-print-v1' -and $record.status -ceq 'OPERATOR_CONFIRMED_NOT_PRINTED' -and
        $record.payment_id -ceq $data.payment_id -and $record.terminal_id -ceq $terminalId -and
        $record.print_no -eq $ordinal -and $record.recovery_request_id -ceq $data.print_request_id
}

function Get-MissingPrintHistory($directory, $data) {
    if ($data.schema -cne 'pos58-official-print-v1' -or $data.print_no -le 1) { throw 'Pemulihan hanya untuk paket resmi dengan nomor sebelumnya.' }
    [void][IO.Directory]::CreateDirectory($directory)
    if ([IO.File]::Exists((Join-Path $directory ($data.print_request_id + '.request')))) { throw 'Permintaan ini sudah dicadangkan.' }
    foreach ($item in Get-ChildItem -LiteralPath $directory -File -Filter ($data.payment_id + '-*.jsonl')) {
        if ($item.BaseName -match ('^' + [regex]::Escape($data.payment_id) + '-([0-9]+)$') -and [long]$Matches[1] -ge $data.print_no) {
            throw 'Nomor ini atau nomor yang lebih baru sudah tercatat. Jangan cetak ulang.'
        }
    }
    for ($i=1; $i -lt $data.print_no; $i++) {
        $path = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, $i)
        if (-not [IO.File]::Exists($path)) { $i; continue }
        $last = Get-Content -LiteralPath $path -Tail 1 | ConvertFrom-Json
        if (Test-RecoveredPrintGap $last $data $i) { continue }
        if ($last.status -cne 'SUBMITTED_PHYSICAL_UNVERIFIED' -or $last.payment_id -cne $data.payment_id -or
            $last.terminal_id -cne $terminalId -or $last.print_no -ne $i) {
            throw 'Ada jurnal sebelumnya yang belum pasti. Pemulihan otomatis ditolak.'
        }
    }
}

function Write-RecoveredPrintHistory($directory, $data, [int[]]$missing) {
    foreach ($i in $missing) {
        $path = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, $i)
        # CreateNew permanently prevents a delayed older package from printing.
        $file = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
        try {
            $record = [ordered]@{
                utc = [datetime]::UtcNow.ToString('o'); terminal_id = $terminalId; printer = 'POS-58 (1)'
                payment_id = $data.payment_id; print_no = $i; status = 'OPERATOR_CONFIRMED_NOT_PRINTED'
                recovery_request_id = $data.print_request_id
                detail = 'Operator confirmed missing ordinal never printed and printer queue empty; retired without submission.'
            }
            $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json -Compress) + [Environment]::NewLine)
            $file.Write($bytes, 0, $bytes.Length)
            $file.Flush($true)
        } finally { $file.Dispose() }
    }
}

function Assert-EmptyPos58Queue {
    $printer = Get-Printer -Name 'POS-58 (1)' -ErrorAction Stop
    if (-not $printer -or @(Get-PrintJob -PrinterName 'POS-58 (1)' -ErrorAction Stop).Count -ne 0) {
        throw 'Antrean POS58 tidak kosong atau tidak dapat diperiksa.'
    }
}

function Confirm-MissingPrintHistory($directory, $data) {
    $missing = @(Get-MissingPrintHistory $directory $data)
    if ($missing.Count -eq 0) { return }
    if ($missing.Count -gt 99) { throw 'Terlalu banyak nomor yang hilang. Perlu pemeriksaan manual.' }
    Assert-EmptyPos58Queue
    $message = "Transaksi: $($data.transaction_number)`nNomor cetak sekarang: $($data.print_no)`nNomor tanpa jurnal: $($missing -join ', ')`n`nPilih Yes hanya jika Anda telah memastikan semua nomor yang tidak tercatat BELUM PERNAH keluar pada printer mana pun dan antrean kosong.`nNomor lama akan ditutup tanpa dicetak. Paket resmi yang sekarang tetap menggunakan nomor yang sama.`nJika ragu pilih No."
    $answer = [Windows.Forms.MessageBox]::Show($message,'Pemulihan Cetak Struk POS58',
        [Windows.Forms.MessageBoxButtons]::YesNo, [Windows.Forms.MessageBoxIcon]::Warning,
        [Windows.Forms.MessageBoxDefaultButton]::Button2)
    if ($answer -ne [Windows.Forms.DialogResult]::Yes) { throw 'Pemulihan dibatalkan oleh operator.' }
    Assert-DemoExpiry $data
    Assert-EmptyPos58Queue
    $again = @(Get-MissingPrintHistory $directory $data)
    if (($again -join ',') -cne ($missing -join ',')) { throw 'Jurnal berubah selama konfirmasi. Ulangi pemeriksaan.' }
    Write-RecoveredPrintHistory $directory $data $missing
    Write-Host "Pemulihan tercatat untuk $($data.print_request_id); tidak ada paket lama yang dicetak." -ForegroundColor Green
}

function Open-PrintReservation($directory, $data) {
    [void][IO.Directory]::CreateDirectory($directory)
    if ($data.print_no -gt 1) {
        $previous = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, ($data.print_no - 1))
        if (-not [IO.File]::Exists($previous)) { throw 'Cetak sebelumnya belum tercatat.' }
        $last = Get-Content -LiteralPath $previous -Tail 1 | ConvertFrom-Json
        if (-not (Test-RecoveredPrintGap $last $data ($data.print_no - 1)) -and
            ($last.status -cne 'SUBMITTED_PHYSICAL_UNVERIFIED' -or $last.payment_id -cne $data.payment_id -or
            $last.terminal_id -cne $terminalId -or $last.print_no -ne ($data.print_no - 1))) {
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


# All master tokens below are generated locally AFTER the signed package is verified.
# Optional signed display_details extends v1; authorization, keys, replay journal and driver are unchanged.
function Master-Token($kind,$value) { return (@($kind,$value) -join [char]9) }
function Master-Row($label,$value) { return (@('R',$label,$value) -join [char]9) }
function Master-Money($value) { return ('Rp' + ([long]$value).ToString('N0',$culture)) }
function Master-Display($value) {
    if ($null -eq $value -or [string]::IsNullOrWhiteSpace([string]$value) -or ([string]$value).Trim() -eq '-') { return 'Tidak tercatat' }
    return [string]$value
}
function Master-Package($value) { return (Master-Display $value) -replace '^Paket\s+','' }
function Master-Time($value) {
    if (-not $value) { return 'Tidak tercatat' }
    $t = [DateTimeOffset]::Parse($value,[Globalization.CultureInfo]::InvariantCulture).ToOffset([TimeSpan]::FromHours(7))
    return ($t.ToString("dddd, dd'/'MM'/'yyyy",$culture) + ' ' + $t.ToString('HH.mm') + ' WIB')
}
# One receipt for one Tindakan Menginap confirmation. Uses the same master
# tokens, renderer, margins and feed as every other official receipt.
function Get-StayReceiptLines($data) {
    $payment=$data.current_payment
    $paymentAmount=[long]$payment.amount
    $parts=@($data.payment_components)
    if($data.payment_components){$paymentAmount=[long]($parts|Measure-Object -Property amount -Sum).Sum}
    $display=$data.display_details
    $move=$null
    $extend=$null
    $guest=$null
    foreach($action in @($data.stay_actions)){
        if($action.kind -ceq 'room_transfer'){$move=$action}
        elseif($action.kind -ceq 'extend'){$extend=$action}
        elseif($action.kind -ceq 'extra_guest'){$guest=$action}
    }
    $lines=@('@MASTER1',(Master-Token C 'BUKTI PEMBAYARAN'),(Master-Token C 'TINDAKAN MENGINAP'),(Master-Token C $data.transaction_number),(Master-Token H (Master-Time $payment.created_at)),'S')
    $lines+=Master-Row 'Nama Tamu' (Master-Display $display.guest_name)
    $lines+=Master-Row 'Tipe Kamar' $(if($move){$move.target_type}else{$data.room_type})
    $lines+=Master-Row 'No. Kamar' $(if($move){$move.target_room}else{$data.room})
    $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
    if($move){
        $lines+=Master-Row 'Kamar asal' ([string]$move.source_room+' / '+[string]$move.source_type)
        $lines+=Master-Row 'Kamar tujuan' ([string]$move.target_room+' / '+[string]$move.target_type)
    }
    if($extend){
        $mins=[long][Math]::Floor(([DateTimeOffset]::Parse($extend.deadline_after)-[DateTimeOffset]::Parse($extend.deadline_before)).TotalMinutes)
        $lines+=Master-Row 'Paket tambahan' (Master-Package $extend.extend_package)
        $lines+=Master-Row 'Durasi tambahan' ([string][Math]::Floor($mins/60)+' Jam '+[string]($mins%60)+' Menit')
    }
    if($guest){
        $lines+=Master-Row 'Tamu tambahan' ([string]$guest.added_count+' Orang')
        $lines+=Master-Row 'Jumlah tamu sekarang' ([string]$guest.current_guest_count+' Orang')
    }
    $lines+='S'
    if($extend){
        $lines+=(@('D','CO Lama',(Master-Time $extend.deadline_before),'CO Baru',(Master-Time $extend.deadline_after)) -join [char]9)
    }else{
        $lines+=(@('D','Check-in',(Master-Time $data.check_in),'Check-out',(Master-Time $data.check_out)) -join [char]9)
    }
    $lines+=Master-Token B 'DETAIL PEMBAYARAN'
    if($move){$lines+=Master-Row 'Biaya Pindah Kamar' (Master-Money $move.event_amount)}
    if($extend){$lines+=Master-Row 'Biaya Extend' (Master-Money $extend.event_amount)}
    if($guest){$lines+=Master-Row 'Tamu Tambahan' (Master-Money $guest.event_amount)}
    $lines+='S'
    $lines+=Master-Token C 'TOTAL DIBAYAR'
    $lines+=Master-Token A (Master-Money $paymentAmount)
    $lines+='S'
    if($data.payment_components){
        # The same method used for several actions is one line with its total.
        $methods=@()
        foreach($component in $parts){ if($component.method -cnotin $methods){ $methods+=$component.method } }
        foreach($method in $methods){
            $methodTotal=[long]0
            foreach($component in $parts){ if($component.method -ceq $method){ $methodTotal+=[long]$component.amount } }
            $lines+=Master-Row $method.ToUpperInvariant() (Master-Money $methodTotal)
        }
    }else{$lines+=Master-Row 'Metode Bayar' $payment.method.ToUpperInvariant()}
    $lines+=Master-Row 'Payment Status' 'RECEIVED'
    $lines+=Master-Row 'Served by' (Master-Display $display.served_by_name)
    $lines+=Master-Token M ('Print #'+$data.print_no)
    $lines+='S'
    $lines+=Master-Token F $(if($data.transaction_type -ceq 'BOOKING'){'Thank you for your booking'}else{'Thank you for your visit'})
    return $lines
}

function Get-FnbReceiptLines($data) {
    $kitchen=$data.kind -ceq 'KITCHEN'
    $title=if($kitchen){'TIKET DAPUR - BUKAN STRUK'}else{'BUKTI PEMBAYARAN'}
    $lines=@('@MASTER1',(Master-Token C 'DAPUR BATURADEN'),(Master-Token C $title),(Master-Token C $data.transaction_number),(Master-Token H (Master-Time $data.paid_at)),'S')
    $lines+=Master-Row 'No. Kamar saat bayar' $data.room
    $lines+=Master-Token B 'RINCIAN PESANAN'
    foreach($item in $data.items){
        if($kitchen){$lines+=Master-Row 'Jumlah' ([string]$item.quantity+' x '+$item.name)}
        else{$lines+=Master-Row ([string]$item.quantity+' x '+$item.name) (Master-Money ([long]$item.price*$item.quantity))}
    }
    if($kitchen){if($data.note){$lines+=Master-Row 'Catatan' $data.note};$lines+=Master-Token M 'Verifikasi kamar sebelum antar'}
    else{$lines+='S';$lines+=Master-Token C 'TOTAL DIBAYAR';$lines+=Master-Token A (Master-Money $data.total);$lines+=Master-Row 'Metode Bayar' $data.method;$lines+=Master-Row 'Status' 'LUNAS'}
    $lines+=Master-Row 'Petugas' $data.paid_by_name
    $lines+=Master-Token M ('Print #'+$data.print_no)
    return $lines
}

function Get-MasterReceiptLines($data) {
    if($data.layout -ceq 'fnb_order'){ return (Get-FnbReceiptLines $data) }
    if($data.stay_actions){ return (Get-StayReceiptLines $data) }
    $payment=$data.current_payment
    $paymentAmount=[long]$payment.amount
    $parts=@($data.payment_components)
    if($data.payment_components){$paymentAmount=[long]($parts|Measure-Object -Property amount -Sum).Sum}
    $charge=[string]$payment.charge_kind
    $booking=$data.transaction_type -ceq 'BOOKING'
    $paid=$data.outstanding_balance -eq 0 -and $data.payment_status -cin @('PAID','PAID IN FULL')
    $dp=$payment.kind -cin @('dp','DEPOSIT')
    $priorDp=0
    foreach($h in @($data.payment_history)){if($h.kind -cin @('dp','DEPOSIT')){$priorDp+=$h.amount}}
    $title=if(-not $booking){'CHECK-IN'}elseif($paid -and @($data.payment_history).Count -eq 0){'BOOKING LUNAS'}elseif($dp){'BOOKING DP'}elseif($paid -and $priorDp -gt 0){'PELUNASAN BOOKING'}else{'BOOKING'}
    $titles=@{extra_guest='TAMBAH TAMU';room_transfer='PINDAH KAMAR';extend='EXTEND';overtime='OVERTIME'}
    if($charge){$title=$titles[$charge]}
    $lines=@('@MASTER1',(Master-Token C 'BUKTI PEMBAYARAN'),(Master-Token C $title),(Master-Token C $data.transaction_number),(Master-Token H (Master-Time $payment.created_at)),'S')
    $display=$data.display_details
    $event=$data.charge_details
    $lines+=Master-Row 'Nama Tamu' (Master-Display $display.guest_name)
    if(-not $charge){$lines+=Master-Row 'No. WhatsApp' (Master-Display $display.guest_phone)}
    $lines+=Master-Row 'Tipe Kamar' $(if($charge -ceq 'room_transfer' -and $event){$event.target_type}else{$data.room_type})
    $lines+=Master-Row 'No. Kamar' $(if($charge -ceq 'room_transfer' -and $event){$event.target_room}else{$data.room})
    if(-not $charge){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Season' $(if($display.day_mode -ceq 'weekday'){'Weekday'}elseif($display.day_mode -ceq 'weekend'){'Weekend'}else{'Tidak tercatat'})
        $lines+=Master-Row 'Jumlah Tamu' $(if($display.guest_count -gt 0){([string]$display.guest_count+' Orang')}else{'Tidak tercatat'})
    }elseif($charge -ceq 'extra_guest'){
        $lines+=Master-Row 'Tamu sebelumnya' $(if($event){([string]$event.previous_guest_count+' Orang')}else{'Tidak tercatat'})
        $lines+=Master-Row 'Tamu tambahan' $(if($event){([string]$event.added_count+' Orang')}else{'Tidak tercatat'})
        $lines+=Master-Row 'Jumlah tamu sekarang' $(if($event){([string]$event.current_guest_count+' Orang')}elseif($display.guest_count -gt 0){([string]$display.guest_count+' Orang')}else{'Tidak tercatat'})
    }elseif($charge -ceq 'extend'){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Paket tambahan' $(if($event){Master-Package $event.extend_package}else{'Tidak tercatat'})
        $duration='Tidak tercatat'
        if($event){
            $mins=[long][Math]::Floor(([DateTimeOffset]::Parse($event.deadline_after)-[DateTimeOffset]::Parse($event.deadline_before)).TotalMinutes)
            $duration=([string][Math]::Floor($mins/60)+' Jam '+[string]($mins%60)+' Menit')
        }
        $lines+=Master-Row 'Durasi tambahan' $duration
     }elseif($charge -ceq 'overtime'){
        $late='Tidak tercatat'
        $deadline=if($event){$event.deadline_before}else{$data.check_out}
        if($deadline){
            $minutes=[Math]::Floor(([DateTimeOffset]::Parse($payment.created_at)-[DateTimeOffset]::Parse($deadline)).TotalMinutes)
            if($minutes -ge 0){$late=([string]$minutes+' Menit')}
        }
        $lines+=Master-Row 'Keterlambatan tercatat' $late
        $lines+=Master-Row 'Toleransi' '15 Menit'
        $lines+=Master-Row 'Tarif per jam' $(if($event){Master-Money $event.hourly_rate}else{Master-Money 50000})
    }elseif($charge -ceq 'room_transfer'){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Kamar asal' $(if($event){([string]$event.source_room+' / '+[string]$event.source_type)}else{'Tidak tercatat'})
        $lines+=Master-Row 'Kamar tujuan' $(if($event){([string]$event.target_room+' / '+[string]$event.target_type)}else{'Tidak tercatat'})
    }
    $lines+='S'
    $firstLabel=if($charge -ceq 'extend' -and $event){'CO Lama'}elseif($charge -cin @('extend','overtime')){'Check-out'}else{'Check-in'}
    $secondLabel=if($charge -ceq 'extend' -and $event){'CO Baru'}elseif($charge -ceq 'extend'){'Extend'}elseif($charge -ceq 'overtime'){'Overtime'}else{'Check-out'}
    $firstValue=if($charge -cin @('extend','overtime') -and $event){Master-Time $event.deadline_before}elseif($charge -cin @('extend','overtime')){Master-Time $data.check_out}else{Master-Time $data.check_in}
    $secondValue=if($charge -ceq 'extend' -and $event){Master-Time $event.deadline_after}elseif($charge -cin @('extend','overtime')){Master-Time $payment.created_at}else{Master-Time $data.check_out}
    $lines+=(@('D',$firstLabel,$firstValue,$secondLabel,$secondValue) -join [char]9)
    $lines+=Master-Token B 'DETAIL PEMBAYARAN'
    if($charge){
        $label=@{extra_guest='Tamu Tambahan';room_transfer='Biaya Pindah Kamar';extend='Biaya Extend';overtime='Biaya Overtime'}[$charge]
        $lines+=Master-Row $label (Master-Money $paymentAmount)
    }else{
        $base=$data.total_bill-$data.extra_guest_charge-[long]$data.room_transfer_charge-[long]$data.extend_charge-[long]$data.overtime_charge
        if($base -lt 0){throw 'Rincian tagihan snapshot tidak cocok.'}
        $lines+=Master-Row 'Harga Kamar' (Master-Money $base)
        $lines+=Master-Row 'Tamu Tambahan' (Master-Money $data.extra_guest_charge)
        foreach($spec in @(@{Key='room_transfer_charge';Label='Pindah Kamar'},@{Key='extend_charge';Label='Extend'},@{Key='overtime_charge';Label='Overtime'})){
            if($data.($spec.Key) -gt 0){$lines+=Master-Row $spec.Label (Master-Money $data.($spec.Key))}
        }
        $lines+=Master-Row 'Total Tagihan' (Master-Money $data.total_bill)
        if($booking -and ($dp -or $priorDp -gt 0)){$lines+=Master-Row 'DP Diterima' (Master-Money ($priorDp+$(if($dp){$paymentAmount}else{0})))}
        if($booking -and -not $dp -and $priorDp -gt 0){$lines+=Master-Row 'Pelunasan' (Master-Money $paymentAmount)}
        if(@($data.payment_history).Count -gt 0 -or $data.total_paid -ne $paymentAmount -or $data.refund_total -gt 0){$lines+=Master-Row 'Total Dibayar' (Master-Money $data.total_paid)}
        if($data.refund_total -gt 0){$lines+=Master-Row 'Refund' (Master-Money $data.refund_total)}
        $lines+=Master-Row 'Sisa Tagihan' (Master-Money $data.outstanding_balance)
    }
    $lines+='S'
    $lines+=Master-Token C $(if(-not $charge -and @($data.payment_history).Count -gt 0){'DIBAYAR SAAT INI'}else{'TOTAL DIBAYAR'})
    $lines+=Master-Token A (Master-Money $paymentAmount)
    $lines+='S'
    if($data.payment_components){
        foreach($component in $parts){$lines+=Master-Row $component.method.ToUpperInvariant() (Master-Money $component.amount)}
    }else{$lines+=Master-Row 'Metode Bayar' $payment.method.ToUpperInvariant()}
    $status=if($charge){'RECEIVED'}elseif($paid){'PAID IN FULL'}elseif($dp -and -not $data.refund_total){'DOWN PAYMENT'}else{$data.payment_status}
    $lines+=Master-Row 'Payment Status' $status
    $lines+=Master-Row 'Served by' (Master-Display $display.served_by_name)
    $lines+=Master-Token M ('Print #'+$data.print_no)
    $lines+='S'
    $lines+=Master-Token F $(if($booking){'Thank you for your booking'}else{'Thank you for your visit'})
    return $lines
}

function Invoke-DemoRender($data, [switch]$Submit, [string]$OutputPath, [switch]$PreflightPhysical) {
    $previewMode = Test-PackagePreviewOnly $data
    if ($PreflightPhysical -and ($Submit -or $previewMode -or $data.schema -cne 'pos58-official-print-v1')) {
        throw 'Preflight fisik hanya untuk paket resmi tanpa pengiriman.'
    }
    if ($previewMode -and $Submit) { throw 'Preview Only: pengiriman fisik dinonaktifkan.' }
    if ($data.schema -cin @('pos58-official-preview-v1','pos58-official-print-v1')) {
        $copy = if ($data.print_no -gt 1) { 'SALINAN ' + ($data.print_no - 1) } else { '' }
        $lines = @(Get-MasterReceiptLines $data)
        if ($data.schema -ceq 'pos58-official-print-v1' -and $Submit) {
            & $renderer -OfficialPrint -PrintOnce -ReceiptLines $lines -CopyLabel $copy -RequestId ([guid]$data.print_request_id)
        } elseif ($PreflightPhysical) {
            & $renderer -OfficialPrintPreflight -ReceiptLines $lines -CopyLabel $copy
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

# Only completed, explicitly named receipt files are candidates; never recurse.
function Get-Pos58DownloadsFolder($override) {
    $path=$override
    if (-not $path) {
        $shell=Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -ErrorAction SilentlyContinue
        $path=$shell.'{374DE290-123F-4565-9164-39C4925E467B}'
        if (-not $path) { $path=Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Downloads' }
    }
    $path=[Environment]::ExpandEnvironmentVariables($path)
    if ($path -notmatch '^[A-Za-z]:\\' -or -not (Test-Path -LiteralPath $path -PathType Container)) {
        throw 'Folder Downloads lokal tidak ditemukan. Periksa lokasi unduhan Edge.'
    }
    return (Get-Item -LiteralPath $path).FullName
}
function Get-Pos58WatchFiles($folder,$downloads) {
    $roots=@($folder)
    if ($downloads -and $downloads -ine $folder) { $roots+=$downloads }
    foreach ($root in $roots) {
        foreach ($file in Get-ChildItem -LiteralPath $root -File -Filter 'baturaden-struk-*.pos58' -ErrorAction Stop) {
            if ($file.Length -lt 1 -or $file.Length -gt 16000 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            if ($file.Name -cnotmatch '^baturaden-struk-(preview|resmi)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?: \([1-9][0-9]*\))?\.pos58$') { continue }
            if ($root -ine $folder -and $file.Name -cnotmatch '^baturaden-struk-resmi-') { continue }
            $file
        }
    }
}
function Get-Pos58FileStamp($file) {
    return ('{0}:{1}:{2}' -f $file.Length,$file.CreationTimeUtc.Ticks,$file.LastWriteTimeUtc.Ticks)
}
function Initialize-Pos58Seen($folder,$downloads,$seen) {
    $count=0
    foreach ($file in Get-Pos58WatchFiles $folder $downloads) {
        if ($file.Name -cmatch '^baturaden-struk-resmi-') {
            $seen[$file.FullName]=Get-Pos58FileStamp $file
            $count++
        }
    }
    return $count
}
function Get-Pos58ReadyFiles($folder,$downloads,$seen,$observed,[switch]$Once) {
    foreach ($file in Get-Pos58WatchFiles $folder $downloads) {
        $stamp=Get-Pos58FileStamp $file
        if ($seen[$file.FullName] -eq $stamp) { continue }
        if (-not $Once -and $observed[$file.FullName] -ne $stamp) {
            $observed[$file.FullName]=$stamp
            continue
        }
        $seen[$file.FullName]=$stamp
        $observed.Remove($file.FullName)
        $file
    }
}

# One watcher per paired Windows user/terminal, including the console mode.
# The durable receipt journal remains the separate per-payment replay guard.
function Open-Pos58WatcherMutex([string]$identity) {
    $name='Global\B25.POS58.Watcher.'+($identity.Replace('+','-').Replace('/','_').TrimEnd('='))
    $mutex=[Threading.Mutex]::new($false,$name)
    $owned=$false
    try {
        try { $owned=$mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned=$true }
        if($owned){return $mutex}
        return $null
    } finally {if(-not $owned){$mutex.Dispose()}}
}

function Initialize-Pos58Tray([string]$logPath,[switch]$Hidden) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    if(-not ('B25Pos58TrayIcon' -as [type])){
        Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class B25Pos58TrayIcon {
    [DllImport("user32.dll", SetLastError=true)] private static extern bool DestroyIcon(IntPtr hIcon);
    public static Icon Build(string state) {
        Color dot = state == "ready" ? Color.FromArgb(40,158,93) :
            state == "busy" ? Color.FromArgb(42,123,218) :
            state == "warning" ? Color.FromArgb(224,76,55) : Color.FromArgb(217,153,31);
        using (var bitmap = new Bitmap(32,32)) using (var g = Graphics.FromImage(bitmap)) {
            g.Clear(Color.Transparent);
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using(var dark = new SolidBrush(Color.FromArgb(38,43,52))) {
                g.FillRectangle(dark,3,10,26,16);
                g.FillRectangle(Brushes.White,8,3,16,12);
                g.DrawRectangle(Pens.DimGray,8,3,15,11);
                g.FillRectangle(Brushes.White,8,19,16,10);
                g.DrawRectangle(Pens.DimGray,8,19,15,9);
                g.DrawLine(Pens.Gray,11,24,20,24);
                g.FillEllipse(Brushes.White,21,13,3,3);
            }
            using(var brush=new SolidBrush(dot)) { g.FillEllipse(Brushes.White,20,19,12,12);g.FillEllipse(brush,21,20,10,10); }
            IntPtr handle=bitmap.GetHicon();
            try { using(Icon borrowed=Icon.FromHandle(handle)){return (Icon)borrowed.Clone();} }
            finally {DestroyIcon(handle);}
        }
    }
}
'@ -ErrorAction Stop
    }
    $script:Pos58TrayStop=$false
    $script:Pos58TrayLog=$logPath
    $script:Pos58TrayIcons=@{}
    foreach($state in 'ready','busy','warning','sent'){$script:Pos58TrayIcons[$state]=[B25Pos58TrayIcon]::Build($state)}
    $script:Pos58TrayMenu=[Windows.Forms.ContextMenuStrip]::new()
    $script:Pos58TrayStatusItem=[Windows.Forms.ToolStripMenuItem]::new('Memulai Pendamping...')
    $script:Pos58TrayStatusItem.Enabled=$false
    [void]$script:Pos58TrayMenu.Items.Add($script:Pos58TrayStatusItem)
    [void]$script:Pos58TrayMenu.Items.Add([Windows.Forms.ToolStripSeparator]::new())
    $openLog=[Windows.Forms.ToolStripMenuItem]::new('Buka log Pendamping')
    $openLog.add_Click({
        try {
            if(Test-Path -LiteralPath $script:Pos58TrayLog -PathType Leaf){
                Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\notepad.exe') -ArgumentList ('"'+$script:Pos58TrayLog+'"')
            }
        } catch {
            [void][Windows.Forms.MessageBox]::Show('Log belum dapat dibuka.','Pendamping POS58')
        }
    })
    [void]$script:Pos58TrayMenu.Items.Add($openLog)
    $close=[Windows.Forms.ToolStripMenuItem]::new('Berhenti / tutup Pendamping')
    $close.add_Click({
        $answer=[Windows.Forms.MessageBox]::Show('Hentikan Pendamping? Struk tidak akan dikirim sampai Pendamping dijalankan kembali. Tunggu antrean printer kosong sebelum melakukan update.', 'Pendamping POS58',
            [Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Question,[Windows.Forms.MessageBoxDefaultButton]::Button2)
        if($answer -eq [Windows.Forms.DialogResult]::Yes){$script:Pos58TrayStop=$true}
    })
    [void]$script:Pos58TrayMenu.Items.Add($close)
    $script:Pos58TrayIcon=[Windows.Forms.NotifyIcon]::new()
    $script:Pos58TrayIcon.ContextMenuStrip=$script:Pos58TrayMenu
    $script:Pos58TrayIcon.Icon=$script:Pos58TrayIcons['ready']
    $script:Pos58TrayIcon.Text='Baturaden 25 POS58 - memulai'
    $script:Pos58TrayIcon.add_DoubleClick({
        try { $script:Pos58TrayIcon.ShowBalloonTip(3000,'Baturaden 25 POS58',$script:Pos58TrayStatusItem.Text,[Windows.Forms.ToolTipIcon]::Info) } catch {}
    })
    $script:Pos58TrayIcon.Visible=-not $Hidden
}
function Set-Pos58TrayStatus([string]$state,[string]$message,[switch]$Notify) {
    if(-not $script:Pos58TrayIcon){return}
    try{
        $script:Pos58TrayStatusItem.Text=$message
        $tooltip='Baturaden 25 POS58 - '+$message
        if($tooltip.Length -gt 63){$tooltip=$tooltip.Substring(0,63)}
        $script:Pos58TrayIcon.Text=$tooltip
        $script:Pos58TrayIcon.Icon=$script:Pos58TrayIcons[$state]
        Write-Host ('STATUS POS58: '+$message)
        if($Notify -and $script:Pos58TrayIcon.Visible){
            $kind=if($state -ceq 'warning'){[Windows.Forms.ToolTipIcon]::Warning}else{[Windows.Forms.ToolTipIcon]::Info}
            $script:Pos58TrayIcon.ShowBalloonTip(5000,'Baturaden 25 POS58',$message,$kind)
        }
    }catch{} # UI failures never change the authorized print outcome.
}
function Close-Pos58Tray {
    if($script:Pos58TrayIcon){$script:Pos58TrayIcon.Visible=$false;$script:Pos58TrayIcon.Dispose();$script:Pos58TrayIcon=$null}
    if($script:Pos58TrayMenu){$script:Pos58TrayMenu.Dispose();$script:Pos58TrayMenu=$null}
    if($script:Pos58TrayIcons){foreach($icon in $script:Pos58TrayIcons.Values){$icon.Dispose()};$script:Pos58TrayIcons=$null}
}

function Receive-Pos58Inbox($folder,$state,$downloads,$seen,[switch]$Once) {
    $observed=@{}
    for (;;) {
        if($Tray){
            [Windows.Forms.Application]::DoEvents()
            if($script:Pos58TrayStop){return}
        }
        foreach ($file in Get-Pos58ReadyFiles $folder $downloads $seen $observed -Once:$Once) {
            if($Tray){Set-Pos58TrayStatus 'busy' 'Memeriksa paket struk'}
            try { $package = Import-DemoData $file.FullName } catch {
                Write-Warning "Paket ditolak ($($file.Name)): $($_.Exception.Message) Tidak mencetak."
                if($Tray){Set-Pos58TrayStatus 'warning' 'Paket ditolak; buka log' -Notify}
                continue
            }
            if (($file.Name -cmatch '^baturaden-struk-resmi-' -and $package.schema -cne 'pos58-official-print-v1') -or
                ($file.Name -cmatch '^baturaden-struk-preview-' -and $package.schema -cne 'pos58-official-preview-v1')) {
                Write-Warning "Jenis paket tidak sesuai nama file: $($file.Name). Tidak mencetak."
                if($Tray){Set-Pos58TrayStatus 'warning' 'Paket tidak sesuai; buka log' -Notify}
                continue
            }
            $requestId = ([guid]$package.print_request_id).ToString('D')
            if ($package.schema -ceq 'pos58-official-print-v1') {
                if (-not $EnableOfficialPhysicalPrint -or $PreviewOnly) { continue }
                $ledger = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\journal'
                try {
                    Invoke-DemoRender $package -PreflightPhysical
                    # Split payments are independent receipts. Let an earlier
                    # spool job finish before reserving the next print number.
                    $deadline = [DateTime]::UtcNow.AddSeconds(12)
                    while (@(Get-PrintJob -PrinterName 'POS-58 (1)' -ErrorAction Stop).Count -gt 0 -and [DateTime]::UtcNow -lt $deadline) {
                        Start-Sleep -Milliseconds 500
                    }
                    Assert-EmptyPos58Queue
                    Assert-DemoExpiry $package
                } catch {
                    Write-Warning "Paket belum dikirim ke printer ($requestId): $($_.Exception.Message) Tidak mencetak."
                    if($Tray){Set-Pos58TrayStatus 'warning' 'Paket belum dikirim; buka log' -Notify}
                    continue
                }
                $reservation = $null
                try {
                    if (-not $Once -and $package.print_no -gt 1) {
                        $previous = Join-Path $ledger ('{0}-{1}.jsonl' -f $package.payment_id, ($package.print_no - 1))
                        if (-not [IO.File]::Exists($previous)) {
                            if($Tray){Set-Pos58TrayStatus 'warning' 'Menunggu konfirmasi pemulihan'}
                            Confirm-MissingPrintHistory $ledger $package
                        }
                    }
                    Assert-EmptyPos58Queue
                    Assert-DemoExpiry $package
                    $reservation = Open-PrintReservation $ledger $package
                    try {
                        if($Tray){Set-Pos58TrayStatus 'busy' 'Mengirim ke printer'}
                        Invoke-DemoRender $package -Submit
                        Write-PrintEvent $reservation $package 'SUBMITTED_PHYSICAL_UNVERIFIED' 'GDI returned without error; physical result not confirmed.'
                        "GDI resmi dikirim, hasil fisik belum pasti: $requestId"
                        if($Tray){Set-Pos58TrayStatus 'sent' 'Dikirim; periksa hasil fisik'}
                    } catch {
                        Write-PrintEvent $reservation $package 'ERROR_SUBMISSION_UNCERTAIN' $_.Exception.Message
                        Write-Warning "Status cetak $requestId tidak pasti. Jangan klik ulang atau mengirim ulang otomatis."
                        if($Tray){Set-Pos58TrayStatus 'warning' 'Hasil cetak belum pasti; buka log' -Notify}
                    }
                } catch {
                    Write-Warning "Permintaan $requestId tidak dikirim: $($_.Exception.Message) Jangan buat nomor cetak baru jika hasil sebelumnya belum pasti."
                    if($Tray){Set-Pos58TrayStatus 'warning' 'Cetak tertahan; buka log' -Notify}
                } finally { if ($reservation) { $reservation.Dispose() } }
                continue
            }
            if ($package.schema -cne 'pos58-official-preview-v1') { continue }
            $marker = Join-Path $state "$requestId.preview"
            try { $claim = [IO.File]::Open($marker, [IO.FileMode]::CreateNew) }
            catch [IO.IOException] { if($Tray){Set-Pos58TrayStatus 'ready' 'Siap menerima struk'}; continue }
            try { $claim.Flush($true) } finally { $claim.Dispose() }

            # A consumed package is never redispatched automatically. Manual
            # import remains available for inspecting an interrupted preview.
            $png = Join-Path $state "$requestId.png"
            try {
                Invoke-DemoRender $package -OutputPath $png
                "Preview Only diterima: $requestId"
                if($Tray){Set-Pos58TrayStatus 'ready' 'Pratinjau siap; tidak mencetak'}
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
                if($Tray){Set-Pos58TrayStatus 'warning' 'Pratinjau gagal; buka log' -Notify}
            } finally { if ([IO.File]::Exists($png)) { [IO.File]::Delete($png) } }
        }
        if ($Once) { return }
        Start-Sleep -Milliseconds 750
    }
}

if ($WatchInbox) {
    if($Tray -and ($ScanOnce -or -not $EnableOfficialPhysicalPrint -or $PreviewOnly)){
        throw 'Tray hanya untuk Pendamping cetak resmi interaktif.'
    }
    $mutex=Open-Pos58WatcherMutex $terminalId
    if(-not $mutex){
        if(-not $Tray){Write-Host 'Pendamping POS58 sudah aktif. Tidak membuka proses kedua.'}
        return
    }
    $transcribing=$false
    try {
        if($Tray){
            Add-Type -AssemblyName System.Windows.Forms
            $logDir=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\logs'
            [void][IO.Directory]::CreateDirectory($logDir)
            $logPath=Join-Path $logDir ('pos58-tray-'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')+'-'+$PID+'.log')
            Start-Transcript -LiteralPath $logPath -ErrorAction Stop | Out-Null
            $transcribing=$true
            Initialize-Pos58Tray $logPath
        }
    if (-not $InboxPath) {
        $InboxPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Inbox'
    }
    $folder = [IO.Directory]::CreateDirectory($InboxPath).FullName
    $state = [IO.Directory]::CreateDirectory((Join-Path $folder '.preview-state')).FullName
    $downloads=$null
    $seen=@{}
    if ($EnableOfficialPhysicalPrint -and -not $ScanOnce) { $downloads=Get-Pos58DownloadsFolder $DownloadsPath }
    if (-not $ScanOnce) {
        $old=Initialize-Pos58Seen $folder $downloads $seen
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        if(-not $Tray){[Windows.Forms.Clipboard]::SetText($folder)}
        $mode = if ($EnableOfficialPhysicalPrint) { 'CETAK FISIK RESMI DIAKTIFKAN. Hanya paket bertanda tangan khusus cetak yang akan dikirim ke POS-58 (1).' }
            else { 'Preview Only: pengiriman fisik OFF.' }
        $message=$mode+[Environment]::NewLine+"Inbox: $folder"
        if ($downloads) { $message += [Environment]::NewLine+"Downloads: $downloads" }
        $message += [Environment]::NewLine+"$old paket resmi lama diabaikan saat startup. Jangan gunakan paket lama."
        if(-not $Tray){[void][Windows.Forms.MessageBox]::Show($message,'Pendamping POS58')}
        Write-Host 'SIAP - Pendamping POS58 aktif.' -ForegroundColor Green
        Write-Host "Inbox: $folder"
        if ($downloads) { Write-Host "Downloads: $downloads" }
        if ($old) { Write-Warning "$old paket resmi lama diabaikan. Jangan pindahkan atau cetak ulang paket lama." }
        if($Tray){Set-Pos58TrayStatus 'ready' 'Siap menerima struk' -Notify}
    }
    Receive-Pos58Inbox $folder $state $downloads $seen -Once:$ScanOnce
    } catch {
        if(-not $Tray){throw}
        Write-Warning ('Pendamping berhenti: '+$_.Exception.Message)
        try {
            Add-Type -AssemblyName System.Windows.Forms
            [void][Windows.Forms.MessageBox]::Show('Pendamping POS58 tidak dapat berjalan. Periksa log dan antrean sebelum menjalankan kembali. '+$_.Exception.Message,'Pendamping POS58 - Bermasalah',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Error)
        } catch {}
    } finally {
        if($Tray){try{Close-Pos58Tray}catch{}}
        if($transcribing){try{Stop-Transcript | Out-Null}catch{}}
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
    return
}

# Visual/status smoke test in CI only; no package, spooler, journal or autostart.
if($TraySelfTest){
    $id='selftest-'+[guid]::NewGuid().ToString('N')
    $m=Open-Pos58WatcherMutex $id
    if(-not $m){throw 'First watcher lock failed.'}
    try {
        # Mutexes are reentrant on the same thread. Test with another process/thread.
        $runspace=[RunspaceFactory]::CreateRunspace()
        $runspace.ThreadOptions=[Management.Automation.Runspaces.PSThreadOptions]::ReuseThread
        $runspace.Open()
        $check=[powershell]::Create()
        $check.Runspace=$runspace
        try {
            $fn=${function:Open-Pos58WatcherMutex}.ToString()
            [void]$check.AddScript('param($id,$fn) . ([scriptblock]::Create("function Open-Pos58WatcherMutex {"+$fn+"}")); $other=Open-Pos58WatcherMutex $id; if($other){$other.ReleaseMutex();$other.Dispose();"ACQUIRED"}else{"BLOCKED"}').AddArgument($id).AddArgument($fn)
            $result=@($check.Invoke())
            if($check.HadErrors -or ($result -join '') -cne 'BLOCKED'){throw 'Second watcher lock was not rejected.'}
        } finally {$check.Dispose();$runspace.Dispose()}
        Initialize-Pos58Tray (Join-Path ([IO.Path]::GetTempPath()) 'pos58-tray-test.log') -Hidden
        foreach($state in 'ready','busy','sent','warning'){
            Set-Pos58TrayStatus $state ('Selftest '+$state)
            if($script:Pos58TrayStatusItem.Text -cne ('Selftest '+$state) -or -not $script:Pos58TrayIcon.Icon){throw 'Tray state not updated.'}
        }
        'PASS: single watcher, tray icon, status transitions; no physical print.'
    } finally {Close-Pos58Tray;$m.ReleaseMutex();$m.Dispose()}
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
    # Simulate recovery from missing ordinals only, without showing a dialog or
    # sending to any printer. Retired numbers and a different request cannot print.
    $gapJournal = Join-Path $scratch 'gap'
    $gap = $copy.PSObject.Copy()
    $gap.schema = 'pos58-official-print-v1'
    $gap.print_no = 3
    $gap.print_request_id = [guid]::NewGuid().ToString('D')
    $missing = @(Get-MissingPrintHistory $gapJournal $gap)
    if (($missing -join ',') -cne '1,2') { throw 'Missing history was not correctly detected.' }
    Write-RecoveredPrintHistory $gapJournal $gap $missing
    $different = $gap.PSObject.Copy()
    $different.print_request_id = [guid]::NewGuid().ToString('D')
    foreach ($attempt in @($first, $copy, $different)) {
        try { $unexpected = Open-PrintReservation $gapJournal $attempt } catch { $unexpected = $null }
        if ($unexpected) { $unexpected.Dispose(); throw 'Retired ordinal or other request accepted.' }
    }
    $file = Open-PrintReservation $gapJournal $gap
    try { Write-PrintEvent $file $gap 'SUBMITTED_PHYSICAL_UNVERIFIED' 'SIMULATION ONLY' } finally { $file.Dispose() }
    try { $unexpected = Open-PrintReservation $gapJournal $gap } catch { $unexpected = $null }
    if ($unexpected) { $unexpected.Dispose(); throw 'Recovery request replay accepted.' }
    $uncertainGap = Join-Path $scratch 'uncertain-gap'
    $file = Open-PrintReservation $uncertainGap $first
    try { Write-PrintEvent $file $first 'ERROR_SUBMISSION_UNCERTAIN' 'SIMULATION ONLY' } finally { $file.Dispose() }
    $blocked = $false
    try { $null = @(Get-MissingPrintHistory $uncertainGap $gap) } catch { $blocked = $true }
    if (-not $blocked) { throw 'Uncertain prior journal was accepted for recovery.' }
    'PASS: confirmed missing history retires old ordinals; replays and uncertain journals remain blocked.'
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
if ($data.schema -ceq 'pos58-official-print-v1') {
    Invoke-DemoRender $data -PreflightPhysical
    Assert-EmptyPos58Queue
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
        -not (Test-OfficialTime $data.paid_at)) { throw 'Rincian struk F&B tidak valid.' }
    foreach ($field in 'room','paid_by_name') {
        if ($data.$field -isnot [string] -or [string]::IsNullOrWhiteSpace($data.$field) -or $data.$field.Length -gt 120 -or $data.$field -cmatch '[\p{C}\p{Zl}\p{Zp}<>]') { throw 'Teks F&B tidak valid.' }
    }
    if ($data.note -isnot [string] -or $data.note.Length -gt 500 -or $data.note -cmatch '[\p{C}\p{Zl}\p{Zp}<>]' -or ($data.kind -ceq 'PAYMENT' -and $data.note -ne '')) { throw 'Catatan F&B tidak valid.' }
    if ($data.items -isnot [array] -or $data.items.Count -lt 1 -or $data.items.Count -gt 50) { throw 'Menu F&B tidak valid.' }
    [long]$sum=0
    foreach ($item in $data.items) {
        if ($item -isnot [pscustomobject] -or @(Compare-Object @('name','price','quantity') @($item.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
            $item.name -isnot [string] -or [string]::IsNullOrWhiteSpace($item.name) -or $item.name.Length -gt 120 -or $item.name -cmatch '[\p{C}\p{Zl}\p{Zp}<>]' -or
            ($item.price -isnot [int] -and $item.price -isnot [long]) -or $item.price -lt 0 -or $item.price -gt 100000000 -or
            ($item.quantity -isnot [int] -and $item.quantity -isnot [long]) -or $item.quantity -lt 1 -or $item.quantity -gt 99) { throw 'Baris menu F&B tidak valid.' }
        $sum += [long]$item.price * $item.quantity
    }
    if (($data.total -isnot [int] -and $data.total -isnot [long]) -or $data.total -le 0 -or $data.total -ne $sum) { throw 'Total F&B tidak cocok.' }
}

function Assert-OfficialPreview($data, [switch]$Physical) {
    if ($data.layout -ceq 'fnb_order') { Assert-FnbOfficial $data -Physical:$Physical; return }
    $expectedSchema = if ($Physical) { 'pos58-official-print-v1' } else { 'pos58-official-preview-v1' }
    $fields = @('schema','terminal_id','receipt_id','payment_id','actor_id','print_request_id','print_no',
        'transaction_number','registration_number','payment_reference','transaction_type','room','room_type',
        'package_name','check_in','check_out','current_payment','payment_history','total_bill','total_paid',
        'outstanding_balance','extra_guest_charge','payment_status','expires_at_ms')
    $hasDisplay = 'display_details' -cin @($data.PSObject.Properties.Name)
    if ($hasDisplay) {
        $fields += 'display_details'
        $details = $data.display_details
        if ($details -isnot [pscustomobject]) { throw 'Informasi struk tidak valid.' }
        $names = @($details.PSObject.Properties.Name)
        if ($names.Count -eq 0) { throw 'Informasi struk kosong.' }
        foreach ($name in $names) {
            if ($name -cin @('guest_name','guest_phone','served_by_name')) {
                if (-not (Test-OfficialText $details.$name)) { throw 'Informasi teks struk tidak valid.' }
            } elseif ($name -ceq 'guest_count') {
                if (($details.guest_count -isnot [int] -and $details.guest_count -isnot [long]) -or $details.guest_count -lt 1 -or $details.guest_count -gt 1000) { throw 'Jumlah tamu struk tidak valid.' }
            } elseif ($name -ceq 'day_mode') {
                if ($details.day_mode -isnot [string] -or $details.day_mode -cnotin @('weekday','weekend')) { throw 'Season struk tidak valid.' }
            } else { throw 'Kolom informasi struk tidak dikenal.' }
        }
    }
    $hasChargeDetails = 'charge_details' -cin @($data.PSObject.Properties.Name)
    if ($hasChargeDetails) { $fields += 'charge_details' }
    $hasComponents = 'payment_components' -cin @($data.PSObject.Properties.Name)
    if ($hasComponents) { $fields += 'payment_components' }
    $hasStay = 'stay_actions' -cin @($data.PSObject.Properties.Name)
    if ($hasStay) { $fields += 'stay_actions' }
    $hasLayout = 'layout' -cin @($data.PSObject.Properties.Name)
    if ($hasLayout) { $fields += 'layout' }
    $optionalCharges = @('room_transfer_charge','extend_charge','overtime_charge')
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name)) { $fields += $optionalCharge }
    }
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
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name) -and -not (Test-OfficialMoney $data.$optionalCharge)) {
            throw "Nominal pratinjau tidak valid: $optionalCharge"
        }
    }
    $sumCharges = [long]$data.extra_guest_charge
    foreach ($optionalCharge in $optionalCharges) {
        if ($optionalCharge -cin @($data.PSObject.Properties.Name)) { $sumCharges += [long]$data.$optionalCharge }
    }
    if ($sumCharges -gt [long]$data.total_bill) { throw 'Rincian biaya melebihi total tagihan.' }
    if ($hasRefund -and -not (Test-OfficialMoney $data.refund_total)) { throw 'Nominal refund tidak valid.' }
    if ($data.total_paid -gt $data.total_bill -or $data.outstanding_balance -ne ($data.total_bill - $data.total_paid)) { throw 'Total bersih dan sisa tagihan tidak cocok.' }
    if (-not (Test-OfficialTime $data.check_in) -or ($null -ne $data.check_out -and -not (Test-OfficialTime $data.check_out))) {
        throw 'Waktu pratinjau tidak valid.'
    }
    if ($hasLayout -and ($data.layout -cne 'compact_charge' -or
        $data.current_payment.charge_kind -cnotin @('extra_guest','extend','overtime') -or
        -not (Test-OfficialMoney $data.current_payment.amount) -or $data.current_payment.amount -le 0)) {
        throw 'Layout pembayaran tambahan tidak sah.'
    }
    if ($hasChargeDetails) {
        $event=$data.charge_details
        if ($event -isnot [pscustomobject] -or $event.kind -cne $data.current_payment.charge_kind -or
            -not (Test-OfficialMoney $event.event_amount) -or $event.event_amount -lt $data.current_payment.amount) {
            throw 'Rincian aksi pembayaran tidak valid.'
        }
        $eventFields=@('kind','event_amount')
        switch -CaseSensitive ($event.kind) {
            'room_transfer' {
                $eventFields+=@('source_room','target_room','source_type','target_type')
                foreach($f in @('source_room','target_room','source_type','target_type')) {
                    if(-not (Test-OfficialText $event.$f)){throw 'Rincian pindah kamar tidak valid.'}
                }
            }
            'extra_guest' {
                $eventFields+=@('previous_guest_count','added_count','current_guest_count')
                foreach($f in @('previous_guest_count','added_count','current_guest_count')){
                    if(($event.$f -isnot [int] -and $event.$f -isnot [long]) -or $event.$f -lt 1 -or $event.$f -gt 1000){throw 'Rincian tambah tamu tidak valid.'}
                }
                if($event.previous_guest_count+$event.added_count -ne $event.current_guest_count){throw 'Jumlah tamu tidak cocok.'}
            }
            'extend' {
                $eventFields+=@('extend_package','deadline_before','deadline_after')
                if(-not (Test-OfficialText $event.extend_package) -or -not (Test-OfficialTime $event.deadline_before) -or
                   -not (Test-OfficialTime $event.deadline_after) -or [DateTimeOffset]::Parse($event.deadline_after) -le [DateTimeOffset]::Parse($event.deadline_before)){
                    throw 'Rincian extend tidak valid.'
                }
            }
            'overtime' {
                $eventFields+=@('deadline_before','hours_billed','hourly_rate')
                if(-not (Test-OfficialTime $event.deadline_before) -or ($event.hours_billed -isnot [int] -and $event.hours_billed -isnot [long]) -or
                   $event.hours_billed -lt 1 -or $event.hours_billed -gt 1000 -or -not (Test-OfficialMoney $event.hourly_rate) -or
                   $event.hourly_rate -le 0 -or ([long]$event.hours_billed*$event.hourly_rate) -ne $event.event_amount){
                    throw 'Rincian overtime tidak valid.'
                }
            }
            default {throw 'Jenis rincian aksi tidak dikenal.'}
        }
        if(@(Compare-Object $eventFields @($event.PSObject.Properties.Name) -CaseSensitive).Count -ne 0){throw 'Skema rincian aksi tidak valid.'}
    }
    if ($hasComponents) {
        $parts=@($data.payment_components)
        if ($data.payment_components -isnot [array] -or $parts.Count -lt 2 -or $parts.Count -gt 6 -or (-not $hasStay -and $parts.Count -ne 2)) { throw 'Jumlah komponen pembayaran gabungan tidak valid.' }
        $groupTotal=[long]0
        $componentIds=@()
        foreach($part in $parts) {
            $componentId=[guid]::Empty
            if($part -isnot [pscustomobject] -or @(Compare-Object @('payment_id','method','amount','created_at') @($part.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
                $part.payment_id -isnot [string] -or -not [guid]::TryParseExact($part.payment_id,'D',[ref]$componentId) -or $componentId -eq [guid]::Empty -or
                $part.method -cnotin @('Cash','QRIS','Transfer') -or -not (Test-OfficialMoney $part.amount) -or $part.amount -le 0 -or
                -not (Test-OfficialTime $part.created_at)) { throw 'Komponen pembayaran gabungan tidak valid.' }
            if($part.payment_id -cin $componentIds){ throw 'Komponen pembayaran gabungan tidak valid.' }
            $componentIds+=$part.payment_id
            $groupTotal+=[long]$part.amount
        }
        $last=$parts[$parts.Count-1]
        if((-not $hasStay -and $parts[0].method -ceq $last.method) -or
            $last.payment_id -cne $data.payment_id -or $last.method -cne $data.current_payment.method -or $last.amount -ne $data.current_payment.amount -or
            [DateTimeOffset]::Parse($last.created_at) -ne [DateTimeOffset]::Parse($data.current_payment.created_at) -or
            $groupTotal -gt $data.total_bill -or $groupTotal -gt ([long]$data.total_paid+[long]$data.refund_total) -or
            (-not $hasStay -and $data.current_payment.charge_kind -and (-not $hasChargeDetails -or $groupTotal -ne $data.charge_details.event_amount))) {
            throw 'Total atau identitas kelompok pembayaran gabungan tidak cocok.'
        }
    }
    if ($hasStay) {
        # One confirmation of several stay actions: one receipt, fees equal the money received.
        $actions=@($data.stay_actions)
        if ($data.stay_actions -isnot [array] -or $actions.Count -lt 2 -or $actions.Count -gt 3 -or $hasChargeDetails -or $hasLayout) {
            throw 'Rincian Tindakan Menginap tidak valid.'
        }
        $stayTotal=[long]0
        $stayKinds=@()
        $anchorPaid=$false
        foreach($action in $actions) {
            Assert-OfficialStayAction $action
            if($action.kind -cin $stayKinds){ throw 'Rincian Tindakan Menginap tidak valid.' }
            $stayKinds+=$action.kind
            $stayTotal+=[long]$action.event_amount
            if($action.kind -ceq $data.current_payment.charge_kind -and $action.event_amount -gt 0){ $anchorPaid=$true }
        }
        $received=[long]$data.current_payment.amount
        if($hasComponents){ $received=[long](@($data.payment_components)|Measure-Object -Property amount -Sum).Sum }
        if(-not $anchorPaid -or $stayTotal -ne $received){ throw 'Total Tindakan Menginap tidak cocok dengan pembayaran.' }
    }
    if ($data.payment_history -isnot [array] -or $data.payment_history.Count -gt 20) { throw 'Riwayat pratinjau tidak valid.' }
    foreach ($payment in @($data.current_payment) + $data.payment_history) {
        $paymentFields = @('amount','method','kind','created_at')
        if ('charge_kind' -cin @($payment.PSObject.Properties.Name)) { $paymentFields += 'charge_kind' }
        if ($payment -isnot [pscustomobject] -or
            @(Compare-Object $paymentFields @($payment.PSObject.Properties.Name) -CaseSensitive).Count -ne 0 -or
            $payment.method -isnot [string] -or $payment.method -cnotin @('Cash','QRIS','Transfer') -or
            -not (Test-OfficialMoney $payment.amount) -or -not (Test-OfficialText $payment.kind) -or
            -not (Test-OfficialTime $payment.created_at)) { throw 'Rincian pembayaran pratinjau tidak valid.' }
        if ('charge_kind' -cin @($payment.PSObject.Properties.Name) -and
            ($payment.charge_kind -isnot [string] -or $payment.charge_kind -cnotin @('extra_guest','room_transfer','extend','overtime'))) {
            throw 'Jenis biaya pada pembayaran tidak valid.'
        }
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

# Recovery only for a freshly verified official request, after explicit local
# operator confirmation. Missing ordinals are permanently retired, never
# represented as submitted. Existing uncertain or later records are not repaired.
function Test-RecoveredPrintGap($record, $data, $ordinal) {
    return $data.schema -ceq 'pos58-official-print-v1' -and $record.status -ceq 'OPERATOR_CONFIRMED_NOT_PRINTED' -and
        $record.payment_id -ceq $data.payment_id -and $record.terminal_id -ceq $terminalId -and
        $record.print_no -eq $ordinal -and $record.recovery_request_id -ceq $data.print_request_id
}

function Get-MissingPrintHistory($directory, $data) {
    if ($data.schema -cne 'pos58-official-print-v1' -or $data.print_no -le 1) { throw 'Pemulihan hanya untuk paket resmi dengan nomor sebelumnya.' }
    [void][IO.Directory]::CreateDirectory($directory)
    if ([IO.File]::Exists((Join-Path $directory ($data.print_request_id + '.request')))) { throw 'Permintaan ini sudah dicadangkan.' }
    foreach ($item in Get-ChildItem -LiteralPath $directory -File -Filter ($data.payment_id + '-*.jsonl')) {
        if ($item.BaseName -match ('^' + [regex]::Escape($data.payment_id) + '-([0-9]+)$') -and [long]$Matches[1] -ge $data.print_no) {
            throw 'Nomor ini atau nomor yang lebih baru sudah tercatat. Jangan cetak ulang.'
        }
    }
    for ($i=1; $i -lt $data.print_no; $i++) {
        $path = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, $i)
        if (-not [IO.File]::Exists($path)) { $i; continue }
        $last = Get-Content -LiteralPath $path -Tail 1 | ConvertFrom-Json
        if (Test-RecoveredPrintGap $last $data $i) { continue }
        if ($last.status -cne 'SUBMITTED_PHYSICAL_UNVERIFIED' -or $last.payment_id -cne $data.payment_id -or
            $last.terminal_id -cne $terminalId -or $last.print_no -ne $i) {
            throw 'Ada jurnal sebelumnya yang belum pasti. Pemulihan otomatis ditolak.'
        }
    }
}

function Write-RecoveredPrintHistory($directory, $data, [int[]]$missing) {
    foreach ($i in $missing) {
        $path = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, $i)
        # CreateNew permanently prevents a delayed older package from printing.
        $file = [IO.File]::Open($path, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
        try {
            $record = [ordered]@{
                utc = [datetime]::UtcNow.ToString('o'); terminal_id = $terminalId; printer = 'POS-58 (1)'
                payment_id = $data.payment_id; print_no = $i; status = 'OPERATOR_CONFIRMED_NOT_PRINTED'
                recovery_request_id = $data.print_request_id
                detail = 'Operator confirmed missing ordinal never printed and printer queue empty; retired without submission.'
            }
            $bytes = [Text.Encoding]::UTF8.GetBytes(($record | ConvertTo-Json -Compress) + [Environment]::NewLine)
            $file.Write($bytes, 0, $bytes.Length)
            $file.Flush($true)
        } finally { $file.Dispose() }
    }
}

function Assert-EmptyPos58Queue {
    $printer = Get-Printer -Name 'POS-58 (1)' -ErrorAction Stop
    if (-not $printer -or @(Get-PrintJob -PrinterName 'POS-58 (1)' -ErrorAction Stop).Count -ne 0) {
        throw 'Antrean POS58 tidak kosong atau tidak dapat diperiksa.'
    }
}

function Confirm-MissingPrintHistory($directory, $data) {
    $missing = @(Get-MissingPrintHistory $directory $data)
    if ($missing.Count -eq 0) { return }
    if ($missing.Count -gt 99) { throw 'Terlalu banyak nomor yang hilang. Perlu pemeriksaan manual.' }
    Assert-EmptyPos58Queue
    $message = "Transaksi: $($data.transaction_number)`nNomor cetak sekarang: $($data.print_no)`nNomor tanpa jurnal: $($missing -join ', ')`n`nPilih Yes hanya jika Anda telah memastikan semua nomor yang tidak tercatat BELUM PERNAH keluar pada printer mana pun dan antrean kosong.`nNomor lama akan ditutup tanpa dicetak. Paket resmi yang sekarang tetap menggunakan nomor yang sama.`nJika ragu pilih No."
    $answer = [Windows.Forms.MessageBox]::Show($message,'Pemulihan Cetak Struk POS58',
        [Windows.Forms.MessageBoxButtons]::YesNo, [Windows.Forms.MessageBoxIcon]::Warning,
        [Windows.Forms.MessageBoxDefaultButton]::Button2)
    if ($answer -ne [Windows.Forms.DialogResult]::Yes) { throw 'Pemulihan dibatalkan oleh operator.' }
    Assert-DemoExpiry $data
    Assert-EmptyPos58Queue
    $again = @(Get-MissingPrintHistory $directory $data)
    if (($again -join ',') -cne ($missing -join ',')) { throw 'Jurnal berubah selama konfirmasi. Ulangi pemeriksaan.' }
    Write-RecoveredPrintHistory $directory $data $missing
    Write-Host "Pemulihan tercatat untuk $($data.print_request_id); tidak ada paket lama yang dicetak." -ForegroundColor Green
}

function Open-PrintReservation($directory, $data) {
    [void][IO.Directory]::CreateDirectory($directory)
    if ($data.print_no -gt 1) {
        $previous = Join-Path $directory ('{0}-{1}.jsonl' -f $data.payment_id, ($data.print_no - 1))
        if (-not [IO.File]::Exists($previous)) { throw 'Cetak sebelumnya belum tercatat.' }
        $last = Get-Content -LiteralPath $previous -Tail 1 | ConvertFrom-Json
        if (-not (Test-RecoveredPrintGap $last $data ($data.print_no - 1)) -and
            ($last.status -cne 'SUBMITTED_PHYSICAL_UNVERIFIED' -or $last.payment_id -cne $data.payment_id -or
            $last.terminal_id -cne $terminalId -or $last.print_no -ne ($data.print_no - 1))) {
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


# All master tokens below are generated locally AFTER the signed package is verified.
# Optional signed display_details extends v1; authorization, keys, replay journal and driver are unchanged.
function Master-Token($kind,$value) { return (@($kind,$value) -join [char]9) }
function Master-Row($label,$value) { return (@('R',$label,$value) -join [char]9) }
function Master-Money($value) { return ('Rp' + ([long]$value).ToString('N0',$culture)) }
function Master-Display($value) {
    if ($null -eq $value -or [string]::IsNullOrWhiteSpace([string]$value) -or ([string]$value).Trim() -eq '-') { return 'Tidak tercatat' }
    return [string]$value
}
function Master-Package($value) { return (Master-Display $value) -replace '^Paket\s+','' }
function Master-Time($value) {
    if (-not $value) { return 'Tidak tercatat' }
    $t = [DateTimeOffset]::Parse($value,[Globalization.CultureInfo]::InvariantCulture).ToOffset([TimeSpan]::FromHours(7))
    return ($t.ToString("dddd, dd'/'MM'/'yyyy",$culture) + ' ' + $t.ToString('HH.mm') + ' WIB')
}
# One receipt for one Tindakan Menginap confirmation. Uses the same master
# tokens, renderer, margins and feed as every other official receipt.
function Get-StayReceiptLines($data) {
    $payment=$data.current_payment
    $paymentAmount=[long]$payment.amount
    $parts=@($data.payment_components)
    if($data.payment_components){$paymentAmount=[long]($parts|Measure-Object -Property amount -Sum).Sum}
    $display=$data.display_details
    $move=$null
    $extend=$null
    $guest=$null
    foreach($action in @($data.stay_actions)){
        if($action.kind -ceq 'room_transfer'){$move=$action}
        elseif($action.kind -ceq 'extend'){$extend=$action}
        elseif($action.kind -ceq 'extra_guest'){$guest=$action}
    }
    $lines=@('@MASTER1',(Master-Token C 'BUKTI PEMBAYARAN'),(Master-Token C 'TINDAKAN MENGINAP'),(Master-Token C $data.transaction_number),(Master-Token H (Master-Time $payment.created_at)),'S')
    $lines+=Master-Row 'Nama Tamu' (Master-Display $display.guest_name)
    $lines+=Master-Row 'Tipe Kamar' $(if($move){$move.target_type}else{$data.room_type})
    $lines+=Master-Row 'No. Kamar' $(if($move){$move.target_room}else{$data.room})
    $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
    if($move){
        $lines+=Master-Row 'Kamar asal' ([string]$move.source_room+' / '+[string]$move.source_type)
        $lines+=Master-Row 'Kamar tujuan' ([string]$move.target_room+' / '+[string]$move.target_type)
    }
    if($extend){
        $mins=[long][Math]::Floor(([DateTimeOffset]::Parse($extend.deadline_after)-[DateTimeOffset]::Parse($extend.deadline_before)).TotalMinutes)
        $lines+=Master-Row 'Paket tambahan' (Master-Package $extend.extend_package)
        $lines+=Master-Row 'Durasi tambahan' ([string][Math]::Floor($mins/60)+' Jam '+[string]($mins%60)+' Menit')
    }
    if($guest){
        $lines+=Master-Row 'Tamu tambahan' ([string]$guest.added_count+' Orang')
        $lines+=Master-Row 'Jumlah tamu sekarang' ([string]$guest.current_guest_count+' Orang')
    }
    $lines+='S'
    if($extend){
        $lines+=(@('D','CO Lama',(Master-Time $extend.deadline_before),'CO Baru',(Master-Time $extend.deadline_after)) -join [char]9)
    }else{
        $lines+=(@('D','Check-in',(Master-Time $data.check_in),'Check-out',(Master-Time $data.check_out)) -join [char]9)
    }
    $lines+=Master-Token B 'DETAIL PEMBAYARAN'
    if($move){$lines+=Master-Row 'Biaya Pindah Kamar' (Master-Money $move.event_amount)}
    if($extend){$lines+=Master-Row 'Biaya Extend' (Master-Money $extend.event_amount)}
    if($guest){$lines+=Master-Row 'Tamu Tambahan' (Master-Money $guest.event_amount)}
    $lines+='S'
    $lines+=Master-Token C 'TOTAL DIBAYAR'
    $lines+=Master-Token A (Master-Money $paymentAmount)
    $lines+='S'
    if($data.payment_components){
        # The same method used for several actions is one line with its total.
        $methods=@()
        foreach($component in $parts){ if($component.method -cnotin $methods){ $methods+=$component.method } }
        foreach($method in $methods){
            $methodTotal=[long]0
            foreach($component in $parts){ if($component.method -ceq $method){ $methodTotal+=[long]$component.amount } }
            $lines+=Master-Row $method.ToUpperInvariant() (Master-Money $methodTotal)
        }
    }else{$lines+=Master-Row 'Metode Bayar' $payment.method.ToUpperInvariant()}
    $lines+=Master-Row 'Payment Status' 'RECEIVED'
    $lines+=Master-Row 'Served by' (Master-Display $display.served_by_name)
    $lines+=Master-Token M ('Print #'+$data.print_no)
    $lines+='S'
    $lines+=Master-Token F $(if($data.transaction_type -ceq 'BOOKING'){'Thank you for your booking'}else{'Thank you for your visit'})
    return $lines
}

function Get-MasterReceiptLines($data) {
    if($data.stay_actions){ return (Get-StayReceiptLines $data) }
    $payment=$data.current_payment
    $paymentAmount=[long]$payment.amount
    $parts=@($data.payment_components)
    if($data.payment_components){$paymentAmount=[long]($parts|Measure-Object -Property amount -Sum).Sum}
    $charge=[string]$payment.charge_kind
    $booking=$data.transaction_type -ceq 'BOOKING'
    $paid=$data.outstanding_balance -eq 0 -and $data.payment_status -cin @('PAID','PAID IN FULL')
    $dp=$payment.kind -cin @('dp','DEPOSIT')
    $priorDp=0
    foreach($h in @($data.payment_history)){if($h.kind -cin @('dp','DEPOSIT')){$priorDp+=$h.amount}}
    $title=if(-not $booking){'CHECK-IN'}elseif($paid -and @($data.payment_history).Count -eq 0){'BOOKING LUNAS'}elseif($dp){'BOOKING DP'}elseif($paid -and $priorDp -gt 0){'PELUNASAN BOOKING'}else{'BOOKING'}
    $titles=@{extra_guest='TAMBAH TAMU';room_transfer='PINDAH KAMAR';extend='EXTEND';overtime='OVERTIME'}
    if($charge){$title=$titles[$charge]}
    $lines=@('@MASTER1',(Master-Token C 'BUKTI PEMBAYARAN'),(Master-Token C $title),(Master-Token C $data.transaction_number),(Master-Token H (Master-Time $payment.created_at)),'S')
    $display=$data.display_details
    $event=$data.charge_details
    $lines+=Master-Row 'Nama Tamu' (Master-Display $display.guest_name)
    if(-not $charge){$lines+=Master-Row 'No. WhatsApp' (Master-Display $display.guest_phone)}
    $lines+=Master-Row 'Tipe Kamar' $(if($charge -ceq 'room_transfer' -and $event){$event.target_type}else{$data.room_type})
    $lines+=Master-Row 'No. Kamar' $(if($charge -ceq 'room_transfer' -and $event){$event.target_room}else{$data.room})
    if(-not $charge){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Season' $(if($display.day_mode -ceq 'weekday'){'Weekday'}elseif($display.day_mode -ceq 'weekend'){'Weekend'}else{'Tidak tercatat'})
        $lines+=Master-Row 'Jumlah Tamu' $(if($display.guest_count -gt 0){([string]$display.guest_count+' Orang')}else{'Tidak tercatat'})
    }elseif($charge -ceq 'extra_guest'){
        $lines+=Master-Row 'Tamu sebelumnya' $(if($event){([string]$event.previous_guest_count+' Orang')}else{'Tidak tercatat'})
        $lines+=Master-Row 'Tamu tambahan' $(if($event){([string]$event.added_count+' Orang')}else{'Tidak tercatat'})
        $lines+=Master-Row 'Jumlah tamu sekarang' $(if($event){([string]$event.current_guest_count+' Orang')}elseif($display.guest_count -gt 0){([string]$display.guest_count+' Orang')}else{'Tidak tercatat'})
    }elseif($charge -ceq 'extend'){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Paket tambahan' $(if($event){Master-Package $event.extend_package}else{'Tidak tercatat'})
        $duration='Tidak tercatat'
        if($event){
            $mins=[long][Math]::Floor(([DateTimeOffset]::Parse($event.deadline_after)-[DateTimeOffset]::Parse($event.deadline_before)).TotalMinutes)
            $duration=([string][Math]::Floor($mins/60)+' Jam '+[string]($mins%60)+' Menit')
        }
        $lines+=Master-Row 'Durasi tambahan' $duration
     }elseif($charge -ceq 'overtime'){
        $late='Tidak tercatat'
        $deadline=if($event){$event.deadline_before}else{$data.check_out}
        if($deadline){
            $minutes=[Math]::Floor(([DateTimeOffset]::Parse($payment.created_at)-[DateTimeOffset]::Parse($deadline)).TotalMinutes)
            if($minutes -ge 0){$late=([string]$minutes+' Menit')}
        }
        $lines+=Master-Row 'Keterlambatan tercatat' $late
        $lines+=Master-Row 'Toleransi' '15 Menit'
        $lines+=Master-Row 'Tarif per jam' $(if($event){Master-Money $event.hourly_rate}else{Master-Money 50000})
    }elseif($charge -ceq 'room_transfer'){
        $lines+=Master-Row 'Paket' (Master-Package $data.package_name)
        $lines+=Master-Row 'Kamar asal' $(if($event){([string]$event.source_room+' / '+[string]$event.source_type)}else{'Tidak tercatat'})
        $lines+=Master-Row 'Kamar tujuan' $(if($event){([string]$event.target_room+' / '+[string]$event.target_type)}else{'Tidak tercatat'})
    }
    $lines+='S'
    $firstLabel=if($charge -ceq 'extend' -and $event){'CO Lama'}elseif($charge -cin @('extend','overtime')){'Check-out'}else{'Check-in'}
    $secondLabel=if($charge -ceq 'extend' -and $event){'CO Baru'}elseif($charge -ceq 'extend'){'Extend'}elseif($charge -ceq 'overtime'){'Overtime'}else{'Check-out'}
    $firstValue=if($charge -cin @('extend','overtime') -and $event){Master-Time $event.deadline_before}elseif($charge -cin @('extend','overtime')){Master-Time $data.check_out}else{Master-Time $data.check_in}
    $secondValue=if($charge -ceq 'extend' -and $event){Master-Time $event.deadline_after}elseif($charge -cin @('extend','overtime')){Master-Time $payment.created_at}else{Master-Time $data.check_out}
    $lines+=(@('D',$firstLabel,$firstValue,$secondLabel,$secondValue) -join [char]9)
    $lines+=Master-Token B 'DETAIL PEMBAYARAN'
    if($charge){
        $label=@{extra_guest='Tamu Tambahan';room_transfer='Biaya Pindah Kamar';extend='Biaya Extend';overtime='Biaya Overtime'}[$charge]
        $lines+=Master-Row $label (Master-Money $paymentAmount)
    }else{
        $base=$data.total_bill-$data.extra_guest_charge-[long]$data.room_transfer_charge-[long]$data.extend_charge-[long]$data.overtime_charge
        if($base -lt 0){throw 'Rincian tagihan snapshot tidak cocok.'}
        $lines+=Master-Row 'Harga Kamar' (Master-Money $base)
        $lines+=Master-Row 'Tamu Tambahan' (Master-Money $data.extra_guest_charge)
        foreach($spec in @(@{Key='room_transfer_charge';Label='Pindah Kamar'},@{Key='extend_charge';Label='Extend'},@{Key='overtime_charge';Label='Overtime'})){
            if($data.($spec.Key) -gt 0){$lines+=Master-Row $spec.Label (Master-Money $data.($spec.Key))}
        }
        $lines+=Master-Row 'Total Tagihan' (Master-Money $data.total_bill)
        if($booking -and ($dp -or $priorDp -gt 0)){$lines+=Master-Row 'DP Diterima' (Master-Money ($priorDp+$(if($dp){$paymentAmount}else{0})))}
        if($booking -and -not $dp -and $priorDp -gt 0){$lines+=Master-Row 'Pelunasan' (Master-Money $paymentAmount)}
        if(@($data.payment_history).Count -gt 0 -or $data.total_paid -ne $paymentAmount -or $data.refund_total -gt 0){$lines+=Master-Row 'Total Dibayar' (Master-Money $data.total_paid)}
        if($data.refund_total -gt 0){$lines+=Master-Row 'Refund' (Master-Money $data.refund_total)}
        $lines+=Master-Row 'Sisa Tagihan' (Master-Money $data.outstanding_balance)
    }
    $lines+='S'
    $lines+=Master-Token C $(if(-not $charge -and @($data.payment_history).Count -gt 0){'DIBAYAR SAAT INI'}else{'TOTAL DIBAYAR'})
    $lines+=Master-Token A (Master-Money $paymentAmount)
    $lines+='S'
    if($data.payment_components){
        foreach($component in $parts){$lines+=Master-Row $component.method.ToUpperInvariant() (Master-Money $component.amount)}
    }else{$lines+=Master-Row 'Metode Bayar' $payment.method.ToUpperInvariant()}
    $status=if($charge){'RECEIVED'}elseif($paid){'PAID IN FULL'}elseif($dp -and -not $data.refund_total){'DOWN PAYMENT'}else{$data.payment_status}
    $lines+=Master-Row 'Payment Status' $status
    $lines+=Master-Row 'Served by' (Master-Display $display.served_by_name)
    $lines+=Master-Token M ('Print #'+$data.print_no)
    $lines+='S'
    $lines+=Master-Token F $(if($booking){'Thank you for your booking'}else{'Thank you for your visit'})
    return $lines
}

function Invoke-DemoRender($data, [switch]$Submit, [string]$OutputPath, [switch]$PreflightPhysical) {
    $previewMode = Test-PackagePreviewOnly $data
    if ($PreflightPhysical -and ($Submit -or $previewMode -or $data.schema -cne 'pos58-official-print-v1')) {
        throw 'Preflight fisik hanya untuk paket resmi tanpa pengiriman.'
    }
    if ($previewMode -and $Submit) { throw 'Preview Only: pengiriman fisik dinonaktifkan.' }
    if ($data.schema -cin @('pos58-official-preview-v1','pos58-official-print-v1')) {
        $copy = if ($data.print_no -gt 1) { 'SALINAN ' + ($data.print_no - 1) } else { '' }
        $lines = @(Get-MasterReceiptLines $data)
        if ($data.schema -ceq 'pos58-official-print-v1' -and $Submit) {
            & $renderer -OfficialPrint -PrintOnce -ReceiptLines $lines -CopyLabel $copy -RequestId ([guid]$data.print_request_id)
        } elseif ($PreflightPhysical) {
            & $renderer -OfficialPrintPreflight -ReceiptLines $lines -CopyLabel $copy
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

# Only completed, explicitly named receipt files are candidates; never recurse.
function Get-Pos58DownloadsFolder($override) {
    $path=$override
    if (-not $path) {
        $shell=Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders' -ErrorAction SilentlyContinue
        $path=$shell.'{374DE290-123F-4565-9164-39C4925E467B}'
        if (-not $path) { $path=Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Downloads' }
    }
    $path=[Environment]::ExpandEnvironmentVariables($path)
    if ($path -notmatch '^[A-Za-z]:\\' -or -not (Test-Path -LiteralPath $path -PathType Container)) {
        throw 'Folder Downloads lokal tidak ditemukan. Periksa lokasi unduhan Edge.'
    }
    return (Get-Item -LiteralPath $path).FullName
}
function Get-Pos58WatchFiles($folder,$downloads) {
    $roots=@($folder)
    if ($downloads -and $downloads -ine $folder) { $roots+=$downloads }
    foreach ($root in $roots) {
        foreach ($file in Get-ChildItem -LiteralPath $root -File -Filter 'baturaden-struk-*.pos58' -ErrorAction Stop) {
            if ($file.Length -lt 1 -or $file.Length -gt 16000 -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint)) { continue }
            if ($file.Name -cnotmatch '^baturaden-struk-(preview|resmi)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?: \([1-9][0-9]*\))?\.pos58$') { continue }
            if ($root -ine $folder -and $file.Name -cnotmatch '^baturaden-struk-resmi-') { continue }
            $file
        }
    }
}
function Get-Pos58FileStamp($file) {
    return ('{0}:{1}:{2}' -f $file.Length,$file.CreationTimeUtc.Ticks,$file.LastWriteTimeUtc.Ticks)
}
function Initialize-Pos58Seen($folder,$downloads,$seen) {
    $count=0
    foreach ($file in Get-Pos58WatchFiles $folder $downloads) {
        if ($file.Name -cmatch '^baturaden-struk-resmi-') {
            $seen[$file.FullName]=Get-Pos58FileStamp $file
            $count++
        }
    }
    return $count
}
function Get-Pos58ReadyFiles($folder,$downloads,$seen,$observed,[switch]$Once) {
    foreach ($file in Get-Pos58WatchFiles $folder $downloads) {
        $stamp=Get-Pos58FileStamp $file
        if ($seen[$file.FullName] -eq $stamp) { continue }
        if (-not $Once -and $observed[$file.FullName] -ne $stamp) {
            $observed[$file.FullName]=$stamp
            continue
        }
        $seen[$file.FullName]=$stamp
        $observed.Remove($file.FullName)
        $file
    }
}

# One watcher per paired Windows user/terminal, including the console mode.
# The durable receipt journal remains the separate per-payment replay guard.
function Open-Pos58WatcherMutex([string]$identity) {
    $name='Global\B25.POS58.Watcher.'+($identity.Replace('+','-').Replace('/','_').TrimEnd('='))
    $mutex=[Threading.Mutex]::new($false,$name)
    $owned=$false
    try {
        try { $owned=$mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned=$true }
        if($owned){return $mutex}
        return $null
    } finally {if(-not $owned){$mutex.Dispose()}}
}

function Initialize-Pos58Tray([string]$logPath,[switch]$Hidden) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    if(-not ('B25Pos58TrayIcon' -as [type])){
        Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class B25Pos58TrayIcon {
    [DllImport("user32.dll", SetLastError=true)] private static extern bool DestroyIcon(IntPtr hIcon);
    public static Icon Build(string state) {
        Color dot = state == "ready" ? Color.FromArgb(40,158,93) :
            state == "busy" ? Color.FromArgb(42,123,218) :
            state == "warning" ? Color.FromArgb(224,76,55) : Color.FromArgb(217,153,31);
        using (var bitmap = new Bitmap(32,32)) using (var g = Graphics.FromImage(bitmap)) {
            g.Clear(Color.Transparent);
            g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            using(var dark = new SolidBrush(Color.FromArgb(38,43,52))) {
                g.FillRectangle(dark,3,10,26,16);
                g.FillRectangle(Brushes.White,8,3,16,12);
                g.DrawRectangle(Pens.DimGray,8,3,15,11);
                g.FillRectangle(Brushes.White,8,19,16,10);
                g.DrawRectangle(Pens.DimGray,8,19,15,9);
                g.DrawLine(Pens.Gray,11,24,20,24);
                g.FillEllipse(Brushes.White,21,13,3,3);
            }
            using(var brush=new SolidBrush(dot)) { g.FillEllipse(Brushes.White,20,19,12,12);g.FillEllipse(brush,21,20,10,10); }
            IntPtr handle=bitmap.GetHicon();
            try { using(Icon borrowed=Icon.FromHandle(handle)){return (Icon)borrowed.Clone();} }
            finally {DestroyIcon(handle);}
        }
    }
}
'@ -ErrorAction Stop
    }
    $script:Pos58TrayStop=$false
    $script:Pos58TrayLog=$logPath
    $script:Pos58TrayIcons=@{}
    foreach($state in 'ready','busy','warning','sent'){$script:Pos58TrayIcons[$state]=[B25Pos58TrayIcon]::Build($state)}
    $script:Pos58TrayMenu=[Windows.Forms.ContextMenuStrip]::new()
    $script:Pos58TrayStatusItem=[Windows.Forms.ToolStripMenuItem]::new('Memulai Pendamping...')
    $script:Pos58TrayStatusItem.Enabled=$false
    [void]$script:Pos58TrayMenu.Items.Add($script:Pos58TrayStatusItem)
    [void]$script:Pos58TrayMenu.Items.Add([Windows.Forms.ToolStripSeparator]::new())
    $openLog=[Windows.Forms.ToolStripMenuItem]::new('Buka log Pendamping')
    $openLog.add_Click({
        try {
            if(Test-Path -LiteralPath $script:Pos58TrayLog -PathType Leaf){
                Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\notepad.exe') -ArgumentList ('"'+$script:Pos58TrayLog+'"')
            }
        } catch {
            [void][Windows.Forms.MessageBox]::Show('Log belum dapat dibuka.','Pendamping POS58')
        }
    })
    [void]$script:Pos58TrayMenu.Items.Add($openLog)
    $close=[Windows.Forms.ToolStripMenuItem]::new('Berhenti / tutup Pendamping')
    $close.add_Click({
        $answer=[Windows.Forms.MessageBox]::Show('Hentikan Pendamping? Struk tidak akan dikirim sampai Pendamping dijalankan kembali. Tunggu antrean printer kosong sebelum melakukan update.', 'Pendamping POS58',
            [Windows.Forms.MessageBoxButtons]::YesNo,[Windows.Forms.MessageBoxIcon]::Question,[Windows.Forms.MessageBoxDefaultButton]::Button2)
        if($answer -eq [Windows.Forms.DialogResult]::Yes){$script:Pos58TrayStop=$true}
    })
    [void]$script:Pos58TrayMenu.Items.Add($close)
    $script:Pos58TrayIcon=[Windows.Forms.NotifyIcon]::new()
    $script:Pos58TrayIcon.ContextMenuStrip=$script:Pos58TrayMenu
    $script:Pos58TrayIcon.Icon=$script:Pos58TrayIcons['ready']
    $script:Pos58TrayIcon.Text='Baturaden 25 POS58 - memulai'
    $script:Pos58TrayIcon.add_DoubleClick({
        try { $script:Pos58TrayIcon.ShowBalloonTip(3000,'Baturaden 25 POS58',$script:Pos58TrayStatusItem.Text,[Windows.Forms.ToolTipIcon]::Info) } catch {}
    })
    $script:Pos58TrayIcon.Visible=-not $Hidden
}
function Set-Pos58TrayStatus([string]$state,[string]$message,[switch]$Notify) {
    if(-not $script:Pos58TrayIcon){return}
    try{
        $script:Pos58TrayStatusItem.Text=$message
        $tooltip='Baturaden 25 POS58 - '+$message
        if($tooltip.Length -gt 63){$tooltip=$tooltip.Substring(0,63)}
        $script:Pos58TrayIcon.Text=$tooltip
        $script:Pos58TrayIcon.Icon=$script:Pos58TrayIcons[$state]
        Write-Host ('STATUS POS58: '+$message)
        if($Notify -and $script:Pos58TrayIcon.Visible){
            $kind=if($state -ceq 'warning'){[Windows.Forms.ToolTipIcon]::Warning}else{[Windows.Forms.ToolTipIcon]::Info}
            $script:Pos58TrayIcon.ShowBalloonTip(5000,'Baturaden 25 POS58',$message,$kind)
        }
    }catch{} # UI failures never change the authorized print outcome.
}
function Close-Pos58Tray {
    if($script:Pos58TrayIcon){$script:Pos58TrayIcon.Visible=$false;$script:Pos58TrayIcon.Dispose();$script:Pos58TrayIcon=$null}
    if($script:Pos58TrayMenu){$script:Pos58TrayMenu.Dispose();$script:Pos58TrayMenu=$null}
    if($script:Pos58TrayIcons){foreach($icon in $script:Pos58TrayIcons.Values){$icon.Dispose()};$script:Pos58TrayIcons=$null}
}

function Receive-Pos58Inbox($folder,$state,$downloads,$seen,[switch]$Once) {
    $observed=@{}
    for (;;) {
        if($Tray){
            [Windows.Forms.Application]::DoEvents()
            if($script:Pos58TrayStop){return}
        }
        foreach ($file in Get-Pos58ReadyFiles $folder $downloads $seen $observed -Once:$Once) {
            if($Tray){Set-Pos58TrayStatus 'busy' 'Memeriksa paket struk'}
            try { $package = Import-DemoData $file.FullName } catch {
                Write-Warning "Paket ditolak ($($file.Name)): $($_.Exception.Message) Tidak mencetak."
                if($Tray){Set-Pos58TrayStatus 'warning' 'Paket ditolak; buka log' -Notify}
                continue
            }
            if (($file.Name -cmatch '^baturaden-struk-resmi-' -and $package.schema -cne 'pos58-official-print-v1') -or
                ($file.Name -cmatch '^baturaden-struk-preview-' -and $package.schema -cne 'pos58-official-preview-v1')) {
                Write-Warning "Jenis paket tidak sesuai nama file: $($file.Name). Tidak mencetak."
                if($Tray){Set-Pos58TrayStatus 'warning' 'Paket tidak sesuai; buka log' -Notify}
                continue
            }
            $requestId = ([guid]$package.print_request_id).ToString('D')
            if ($package.schema -ceq 'pos58-official-print-v1') {
                if (-not $EnableOfficialPhysicalPrint -or $PreviewOnly) { continue }
                $ledger = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\journal'
                try {
                    Invoke-DemoRender $package -PreflightPhysical
                    # Split payments are independent receipts. Let an earlier
                    # spool job finish before reserving the next print number.
                    $deadline = [DateTime]::UtcNow.AddSeconds(12)
                    while (@(Get-PrintJob -PrinterName 'POS-58 (1)' -ErrorAction Stop).Count -gt 0 -and [DateTime]::UtcNow -lt $deadline) {
                        Start-Sleep -Milliseconds 500
                    }
                    Assert-EmptyPos58Queue
                    Assert-DemoExpiry $package
                } catch {
                    Write-Warning "Paket belum dikirim ke printer ($requestId): $($_.Exception.Message) Tidak mencetak."
                    if($Tray){Set-Pos58TrayStatus 'warning' 'Paket belum dikirim; buka log' -Notify}
                    continue
                }
                $reservation = $null
                try {
                    if (-not $Once -and $package.print_no -gt 1) {
                        $previous = Join-Path $ledger ('{0}-{1}.jsonl' -f $package.payment_id, ($package.print_no - 1))
                        if (-not [IO.File]::Exists($previous)) {
                            if($Tray){Set-Pos58TrayStatus 'warning' 'Menunggu konfirmasi pemulihan'}
                            Confirm-MissingPrintHistory $ledger $package
                        }
                    }
                    Assert-EmptyPos58Queue
                    Assert-DemoExpiry $package
                    $reservation = Open-PrintReservation $ledger $package
                    try {
                        if($Tray){Set-Pos58TrayStatus 'busy' 'Mengirim ke printer'}
                        Invoke-DemoRender $package -Submit
                        Write-PrintEvent $reservation $package 'SUBMITTED_PHYSICAL_UNVERIFIED' 'GDI returned without error; physical result not confirmed.'
                        "GDI resmi dikirim, hasil fisik belum pasti: $requestId"
                        if($Tray){Set-Pos58TrayStatus 'sent' 'Dikirim; periksa hasil fisik'}
                    } catch {
                        Write-PrintEvent $reservation $package 'ERROR_SUBMISSION_UNCERTAIN' $_.Exception.Message
                        Write-Warning "Status cetak $requestId tidak pasti. Jangan klik ulang atau mengirim ulang otomatis."
                        if($Tray){Set-Pos58TrayStatus 'warning' 'Hasil cetak belum pasti; buka log' -Notify}
                    }
                } catch {
                    Write-Warning "Permintaan $requestId tidak dikirim: $($_.Exception.Message) Jangan buat nomor cetak baru jika hasil sebelumnya belum pasti."
                    if($Tray){Set-Pos58TrayStatus 'warning' 'Cetak tertahan; buka log' -Notify}
                } finally { if ($reservation) { $reservation.Dispose() } }
                continue
            }
            if ($package.schema -cne 'pos58-official-preview-v1') { continue }
            $marker = Join-Path $state "$requestId.preview"
            try { $claim = [IO.File]::Open($marker, [IO.FileMode]::CreateNew) }
            catch [IO.IOException] { if($Tray){Set-Pos58TrayStatus 'ready' 'Siap menerima struk'}; continue }
            try { $claim.Flush($true) } finally { $claim.Dispose() }

            # A consumed package is never redispatched automatically. Manual
            # import remains available for inspecting an interrupted preview.
            $png = Join-Path $state "$requestId.png"
            try {
                Invoke-DemoRender $package -OutputPath $png
                "Preview Only diterima: $requestId"
                if($Tray){Set-Pos58TrayStatus 'ready' 'Pratinjau siap; tidak mencetak'}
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
                if($Tray){Set-Pos58TrayStatus 'warning' 'Pratinjau gagal; buka log' -Notify}
            } finally { if ([IO.File]::Exists($png)) { [IO.File]::Delete($png) } }
        }
        if ($Once) { return }
        Start-Sleep -Milliseconds 750
    }
}

if ($WatchInbox) {
    if($Tray -and ($ScanOnce -or -not $EnableOfficialPhysicalPrint -or $PreviewOnly)){
        throw 'Tray hanya untuk Pendamping cetak resmi interaktif.'
    }
    $mutex=Open-Pos58WatcherMutex $terminalId
    if(-not $mutex){
        if(-not $Tray){Write-Host 'Pendamping POS58 sudah aktif. Tidak membuka proses kedua.'}
        return
    }
    $transcribing=$false
    try {
        if($Tray){
            Add-Type -AssemblyName System.Windows.Forms
            $logDir=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Official\logs'
            [void][IO.Directory]::CreateDirectory($logDir)
            $logPath=Join-Path $logDir ('pos58-tray-'+(Get-Date -Format 'yyyyMMdd-HHmmss-fff')+'-'+$PID+'.log')
            Start-Transcript -LiteralPath $logPath -ErrorAction Stop | Out-Null
            $transcribing=$true
            Initialize-Pos58Tray $logPath
        }
    if (-not $InboxPath) {
        $InboxPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Baturaden25\Pos58Inbox'
    }
    $folder = [IO.Directory]::CreateDirectory($InboxPath).FullName
    $state = [IO.Directory]::CreateDirectory((Join-Path $folder '.preview-state')).FullName
    $downloads=$null
    $seen=@{}
    if ($EnableOfficialPhysicalPrint -and -not $ScanOnce) { $downloads=Get-Pos58DownloadsFolder $DownloadsPath }
    if (-not $ScanOnce) {
        $old=Initialize-Pos58Seen $folder $downloads $seen
        Add-Type -AssemblyName System.Windows.Forms
        Add-Type -AssemblyName System.Drawing
        if(-not $Tray){[Windows.Forms.Clipboard]::SetText($folder)}
        $mode = if ($EnableOfficialPhysicalPrint) { 'CETAK FISIK RESMI DIAKTIFKAN. Hanya paket bertanda tangan khusus cetak yang akan dikirim ke POS-58 (1).' }
            else { 'Preview Only: pengiriman fisik OFF.' }
        $message=$mode+[Environment]::NewLine+"Inbox: $folder"
        if ($downloads) { $message += [Environment]::NewLine+"Downloads: $downloads" }
        $message += [Environment]::NewLine+"$old paket resmi lama diabaikan saat startup. Jangan gunakan paket lama."
        if(-not $Tray){[void][Windows.Forms.MessageBox]::Show($message,'Pendamping POS58')}
        Write-Host 'SIAP - Pendamping POS58 aktif.' -ForegroundColor Green
        Write-Host "Inbox: $folder"
        if ($downloads) { Write-Host "Downloads: $downloads" }
        if ($old) { Write-Warning "$old paket resmi lama diabaikan. Jangan pindahkan atau cetak ulang paket lama." }
        if($Tray){Set-Pos58TrayStatus 'ready' 'Siap menerima struk' -Notify}
    }
    Receive-Pos58Inbox $folder $state $downloads $seen -Once:$ScanOnce
    } catch {
        if(-not $Tray){throw}
        Write-Warning ('Pendamping berhenti: '+$_.Exception.Message)
        try {
            Add-Type -AssemblyName System.Windows.Forms
            [void][Windows.Forms.MessageBox]::Show('Pendamping POS58 tidak dapat berjalan. Periksa log dan antrean sebelum menjalankan kembali. '+$_.Exception.Message,'Pendamping POS58 - Bermasalah',[Windows.Forms.MessageBoxButtons]::OK,[Windows.Forms.MessageBoxIcon]::Error)
        } catch {}
    } finally {
        if($Tray){try{Close-Pos58Tray}catch{}}
        if($transcribing){try{Stop-Transcript | Out-Null}catch{}}
        $mutex.ReleaseMutex()
        $mutex.Dispose()
    }
    return
}

# Visual/status smoke test in CI only; no package, spooler, journal or autostart.
if($TraySelfTest){
    $id='selftest-'+[guid]::NewGuid().ToString('N')
    $m=Open-Pos58WatcherMutex $id
    if(-not $m){throw 'First watcher lock failed.'}
    try {
        # Mutexes are reentrant on the same thread. Test with another process/thread.
        $runspace=[RunspaceFactory]::CreateRunspace()
        $runspace.ThreadOptions=[Management.Automation.Runspaces.PSThreadOptions]::ReuseThread
        $runspace.Open()
        $check=[powershell]::Create()
        $check.Runspace=$runspace
        try {
            $fn=${function:Open-Pos58WatcherMutex}.ToString()
            [void]$check.AddScript('param($id,$fn) . ([scriptblock]::Create("function Open-Pos58WatcherMutex {"+$fn+"}")); $other=Open-Pos58WatcherMutex $id; if($other){$other.ReleaseMutex();$other.Dispose();"ACQUIRED"}else{"BLOCKED"}').AddArgument($id).AddArgument($fn)
            $result=@($check.Invoke())
            if($check.HadErrors -or ($result -join '') -cne 'BLOCKED'){throw 'Second watcher lock was not rejected.'}
        } finally {$check.Dispose();$runspace.Dispose()}
        Initialize-Pos58Tray (Join-Path ([IO.Path]::GetTempPath()) 'pos58-tray-test.log') -Hidden
        foreach($state in 'ready','busy','sent','warning'){
            Set-Pos58TrayStatus $state ('Selftest '+$state)
            if($script:Pos58TrayStatusItem.Text -cne ('Selftest '+$state) -or -not $script:Pos58TrayIcon.Icon){throw 'Tray state not updated.'}
        }
        'PASS: single watcher, tray icon, status transitions; no physical print.'
    } finally {Close-Pos58Tray;$m.ReleaseMutex();$m.Dispose()}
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
    # Simulate recovery from missing ordinals only, without showing a dialog or
    # sending to any printer. Retired numbers and a different request cannot print.
    $gapJournal = Join-Path $scratch 'gap'
    $gap = $copy.PSObject.Copy()
    $gap.schema = 'pos58-official-print-v1'
    $gap.print_no = 3
    $gap.print_request_id = [guid]::NewGuid().ToString('D')
    $missing = @(Get-MissingPrintHistory $gapJournal $gap)
    if (($missing -join ',') -cne '1,2') { throw 'Missing history was not correctly detected.' }
    Write-RecoveredPrintHistory $gapJournal $gap $missing
    $different = $gap.PSObject.Copy()
    $different.print_request_id = [guid]::NewGuid().ToString('D')
    foreach ($attempt in @($first, $copy, $different)) {
        try { $unexpected = Open-PrintReservation $gapJournal $attempt } catch { $unexpected = $null }
        if ($unexpected) { $unexpected.Dispose(); throw 'Retired ordinal or other request accepted.' }
    }
    $file = Open-PrintReservation $gapJournal $gap
    try { Write-PrintEvent $file $gap 'SUBMITTED_PHYSICAL_UNVERIFIED' 'SIMULATION ONLY' } finally { $file.Dispose() }
    try { $unexpected = Open-PrintReservation $gapJournal $gap } catch { $unexpected = $null }
    if ($unexpected) { $unexpected.Dispose(); throw 'Recovery request replay accepted.' }
    $uncertainGap = Join-Path $scratch 'uncertain-gap'
    $file = Open-PrintReservation $uncertainGap $first
    try { Write-PrintEvent $file $first 'ERROR_SUBMISSION_UNCERTAIN' 'SIMULATION ONLY' } finally { $file.Dispose() }
    $blocked = $false
    try { $null = @(Get-MissingPrintHistory $uncertainGap $gap) } catch { $blocked = $true }
    if (-not $blocked) { throw 'Uncertain prior journal was accepted for recovery.' }
    'PASS: confirmed missing history retires old ordinals; replays and uncertain journals remain blocked.'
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
if ($data.schema -ceq 'pos58-official-print-v1') {
    Invoke-DemoRender $data -PreflightPhysical
    Assert-EmptyPos58Queue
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
