# Image-only integration tests; no printer, keys, production data or DB.
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$source=Get-Content (Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1') -Raw
$start="Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'"
$tail=$source.Substring($source.IndexOf($start)+$start.Length)
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $tail.Substring(0,$tail.IndexOf("'@"))
$companion=Get-Content (Join-Path $PSScriptRoot 'pos58-print-companion.ps1') -Raw
$i=$companion.IndexOf('function Master-Token(');$j=$companion.IndexOf('function Invoke-DemoRender(',$i)
. ([scriptblock]::Create($companion.Substring($i,$j-$i)))
$culture=[Globalization.CultureInfo]::GetCultureInfo('id-ID')
$logo=(Resolve-Path (Join-Path $root 'src/assets/receipt-thermal-logo-monochrome.png')).Path
$out=(New-Item -ItemType Directory -Force (Join-Path $root 'artifacts-v1')).FullName
function Fixture([string]$type='WALK_IN',[long]$bill=90000,[long]$paid=90000,[string]$method='Cash',[string]$kind='FINAL_PAYMENT'){
    $when=if($type -eq 'WALK_IN'){'2026-12-29T15:00:00+07:00'}else{'2026-12-29T10:00:00+07:00'}
    [pscustomobject]@{transaction_type=$type;transaction_number='BTRDTRX-000130';payment_reference='SIM-PAY';room='03';room_type='Superior B';package_name='Paket 6 Jam';check_in=$when;check_out='2026-12-29T21:00:00+07:00';total_bill=$bill;total_paid=$paid;outstanding_balance=$bill-$paid;payment_status=$(if($bill -eq $paid){'PAID IN FULL'}else{'BALANCE DUE'});extra_guest_charge=0;room_transfer_charge=0;extend_charge=0;overtime_charge=0;refund_total=0;print_no=1;payment_history=@();payment_components=$null;stay_actions=$null;charge_details=$null;display_details=[pscustomobject]@{guest_name='Tamu Contoh';guest_phone='081234567890';served_by_name='Staf Contoh';guest_count=2;day_mode='weekend'};current_payment=[pscustomobject]@{method=$method;kind=$kind;amount=$paid;created_at=$when;charge_kind=$null}}
}
function Component($method,$amount){[pscustomobject]@{method=$method;amount=$amount}}
function Charges($actions,$parts){
    $a=Fixture
    $a.current_payment.created_at='2026-12-29T10:00:00+07:00'
    $a.current_payment.charge_kind=$actions[-1].kind
    $a.current_payment.amount=$parts[-1].amount
    $a.current_payment.method=$parts[-1].method
    $a.total_bill=90000+[long]($actions|Measure-Object -Property event_amount -Sum).Sum
    $a.total_paid=$a.total_bill
    if($actions.Count -eq 1){$a.charge_details=$actions[0]}else{$a.stay_actions=$actions}
    if($parts.Count -gt 1){$a.payment_components=$parts}
    return $a
}
$extend=[pscustomobject]@{kind='extend';event_amount=50000;deadline_before='2026-12-29T12:00:00+07:00';deadline_after='2026-12-29T16:00:00+07:00';extend_package='4 Jam'}
$move=[pscustomobject]@{kind='room_transfer';event_amount=15000;source_room='03';source_type='Superior B';target_room='05';target_type='Deluxe'}
$moveExtend=[pscustomobject]@{kind='room_transfer';event_amount=20000;source_room='03';source_type='Superior B';target_room='05';target_type='Deluxe'}
$guest=[pscustomobject]@{kind='extra_guest';event_amount=50000;previous_guest_count=2;added_count=1;current_guest_count=3}
$ot=[pscustomobject]@{kind='overtime';event_amount=750000;deadline_before='2026-12-28T18:49:55+07:00';hours_billed=15;hourly_rate=50000}
$cases=[ordered]@{}
$a=Fixture;$a.payment_components=@((Component Cash 40000),(Component QRIS 50000));$a.current_payment.amount=50000;$a.current_payment.method='QRIS';$cases['01-WALK-IN']=$a
$a=Fixture BOOKING 100000 50000 QRIS DEPOSIT;$a.room='05';$a.room_type='Deluxe';$a.check_in='2026-12-30T10:00:00+07:00';$cases['02-BOOKING-DP']=$a
$cases['03-BOOKING-LUNAS']=Fixture BOOKING 100000 100000 Transfer
$a=Fixture BOOKING 100000 100000 Cash;$a.current_payment.amount=50000;$a.payment_history=@([pscustomobject]@{kind='DEPOSIT';method='QRIS';amount=50000});$cases['04-BOOKING-PELUNASAN']=$a
$cases['05-EXTEND']=Charges @($extend) @((Component Cash 50000))
$cases['06-EXTEND-PINDAH']=Charges @($extend,$moveExtend) @((Component QRIS 50000),(Component QRIS 20000))
$cases['07-OVERTIME']=Charges @($ot) @((Component Cash 750000))
$cases['08-PINDAH-KAMAR']=Charges @($move) @((Component Cash 15000))
$a=Charges @($guest) @((Component QRIS 50000));$a.room='11';$a.room_type='Superior A';$cases['09-TAMBAH-TAMU']=$a
$cases['10-EXTEND-TAMBAH']=Charges @($extend,$guest) @((Component Cash 50000),(Component Cash 50000))
$cases['11-PINDAH-TAMBAH']=Charges @($move,$guest) @((Component QRIS 15000),(Component QRIS 50000))
$cases['12-EXTEND-PINDAH-TAMBAH']=Charges @($extend,$moveExtend,$guest) @((Component Cash 50000),(Component Cash 10000),(Component QRIS 60000))
$a=Fixture WALK_IN 12345678 12345678 Cash;$a.display_details.guest_name='Nama Tamu Contoh Sangat Panjang Sekali';$cases['13-STRESS-NAMA-NOMINAL']=$a
$heights=@(1022,1024,1022,1074,972,1127,977,946,941,1096,1096,1251,1072)
$expectedHashes=@(
'5ba6db43cbe1e2d1ac95822cf15767a1f96710ca2acc50af7418c88a94031665',
'9827f4a22ce2084a51c62e0de2f159d57d1368e02156e665772a08d56ce35023',
'ee01c53e01a1e37dc1580c60c73d4ff11fdb9c3b9260d874b6940eed42f63e2b',
'971d7bb2c479f72585fc7589ddd388771a9496c2eb1da461ee1d8e4b1a365dde',
'b420a3b8079ab9f93ad9a234ebbd64e44387fe757c20a877aab7f77ad3af23fa',
'fb353b5c605fbcbd71ab466859636d33c25c5c53c663b047cc606c47c5d19069',
'9a955d6fad12b51993dd322b743d5036dcdc4598a86dd141cc406031fbe8874e',
'570508581e56559374c6d949bf066047f2c155597f0ced4de5689c2453ffb203',
'bc62fc9741f6fe2d9e82d39ecd0f9a020134976a66502bc00e4181d347481665',
'e1c6aa3b11891d113797c11771b19a6ef522137d8fb6b7b8ed4dd35d75266542',
'a4135f8429bf4314ae17e98f6d3eae631c1f552e2a357e8155ab030a1e7a1c6a',
'b749cdb04cf9328565b2b61a84632c107ab8e1f66d49b264a8e1d73b73e6da34',
'4df1a3a370191dc64944fd0c74eb575c24b96071f4d1466875ca15a2582d0fb6')
$idx=0;$mismatches=@()
foreach($key in $cases.Keys){
    $lines=@(Get-MasterReceiptLines $cases[$key]);$lines|Set-Content (Join-Path $out ($key+'.txt')) -Encoding UTF8
    if($lines[0] -cne '@MASTER-V1' -or $lines[-2] -cne 'E' -or $lines.Count -gt 48){throw "Incorrect V1 token structure: $key"}
    if($lines -match 'SIM-PAY|Print #|No. WhatsApp'){throw "Unexpected legacy metadata: $key"}
    $path=Join-Path $out ($key+'.png')
    [Pos58GdiDemo]::RenderMasterPhysicalLayoutImage($logo,$path,[string[]]$lines,'')
    $bmp=[Drawing.Bitmap]::new($path)
    try{
        $hash=(Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant()
        Write-Host "$key $($bmp.Width)x$($bmp.Height) $hash"
        if($bmp.Width -ne 352 -or $bmp.Height -ne $heights[$idx] -or $hash -ne $expectedHashes[$idx]){$mismatches+=$key}
    }finally{$bmp.Dispose()}
    $idx++
}
$ny=Fixture WALK_IN 150000 150000 Cash
$ny.display_details.day_mode='new_year'
$nyLines=@(Get-MasterReceiptLines $ny)
if($nyLines -cnotcontains (Master-Row 'Season' 'New Year Edition')){throw 'New Year Edition missing from official mapper'}
[Pos58GdiDemo]::RenderMasterPhysicalLayoutImage($logo,(Join-Path $out '14-NEW-YEAR-EDITION.png'),[string[]]$nyLines,'')
$copy=Join-Path $out 'COPY-WALK-IN.png'
[Pos58GdiDemo]::RenderMasterPhysicalLayoutImage($logo,$copy,[string[]]@(Get-MasterReceiptLines $cases['01-WALK-IN']),'SALINAN 1')
$a=Fixture BOOKING 100000 100000 Cash;$a.current_payment.amount=50000
if((@(Get-MasterReceiptLines $a))[0] -cne '@MASTER1'){throw 'Missing history must use legacy'}
$a=Fixture BOOKING 100000 90000 Cash;$a.refund_total=10000;$a.current_payment.amount=100000
$lines=@(Get-MasterReceiptLines $a)
if($lines -cnotcontains (Master-Row 'Cash' 'Rp. 100.000') -or $lines -cnotcontains (Master-Row 'Refund' 'Rp. 10.000') -or $lines -cnotcontains (@('Z','TOTAL DIBAYAR','Rp. 90.000') -join [char]9)){throw 'Refund allocation incorrect'}
$a=Charges @($guest) @((Component Cash 20000))
$lines=@(Get-MasterReceiptLines $a)
if($lines -cnotcontains (Master-Row 'Payment Status' 'DITERIMA') -or $lines -cnotcontains (Master-Row 'Sisa Tagihan' 'Tidak tercatat')){throw 'Partial charge must not claim settled'}
$f=[pscustomobject]@{layout='fnb_service_v2';kind='KITCHEN';issued_at='2026-12-29T10:00:00+07:00';transaction_number='SIM-FNB';guest_name='Fixture';room='03';items=@([pscustomobject]@{name='Nasi';quantity=1;price=10000});served_by='Fixture'}
if((@(Get-MasterReceiptLines $f) -join [char]10) -cne (@(Get-LegacyMasterReceiptLines $f) -join [char]10)){throw 'F&B mapper changed'}
if($mismatches.Count){throw ('Approved raster mismatch: '+($mismatches -join ', '))}
Write-Host 'PASS: 13 approved PNG hashes, signed snapshot mapping, historical fallback, refund, partial-charge and F&B parity.'
