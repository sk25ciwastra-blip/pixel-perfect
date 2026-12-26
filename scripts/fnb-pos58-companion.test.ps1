$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot 'pos58-print-companion.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
$renderer=Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1'
$null=[System.Management.Automation.Language.Parser]::ParseFile($renderer,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
$names=@('Test-OfficialTime','Assert-FnbOfficial','Assert-OfficialPreview','Master-Token','Master-Row','Master-Money','Master-Time','Get-FnbReceiptLines','Get-MasterReceiptLines')
foreach($name in $names){
 $fn=$ast.Find({param($x) $x -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $x.Name -eq $name},$true)
 if(-not $fn){throw "Missing $name"}
 . ([scriptblock]::Create($fn.Extent.Text))
}
$terminalId='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='
$culture=[Globalization.CultureInfo]::GetCultureInfo('id-ID')
$id=[guid]::NewGuid().ToString('D')
$data=[pscustomobject]@{schema='pos58-official-print-v1';layout='fnb_order';terminal_id=$terminalId;receipt_id=$id;payment_id=$id;actor_id=[guid]::NewGuid().ToString('D');print_request_id=[guid]::NewGuid().ToString('D');print_no=1;kind='PAYMENT';transaction_number='BTRDFNB-000001';room='09';paid_at='2026-12-26T10:00:00Z';paid_by_name='Petugas fixture';method='QRIS';items=@([pscustomobject]@{name='Nasi Goreng';price=12000;quantity=2});total=24000;note='';expires_at_ms=123456}
Assert-OfficialPreview $data -Physical
$lines=@(Get-MasterReceiptLines $data)
if(($lines -join ' ') -notmatch 'TOTAL DIBAYAR' -or ($lines -join ' ') -notmatch 'QRIS'){throw 'Payment layout missing'}
$data.kind='KITCHEN';$data.note='Tanpa cabai'
Assert-OfficialPreview $data -Physical
$lines=@(Get-MasterReceiptLines $data)
if(($lines -join ' ') -notmatch 'TIKET DAPUR' -or ($lines -join ' ') -notmatch 'Tanpa cabai' -or ($lines -join ' ') -match 'TOTAL DIBAYAR|QRIS'){throw 'Kitchen layout invalid'}
$data.total=1;$failed=$false
try{Assert-OfficialPreview $data -Physical}catch{$failed=$true}
if(-not $failed){throw 'Invalid amount accepted'}
Write-Host 'PASS: PowerShell parse, payment/kitchen layout, exact total rejection; no real printing'
