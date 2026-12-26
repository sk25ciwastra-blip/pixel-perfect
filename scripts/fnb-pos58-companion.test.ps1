$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot 'pos58-print-companion.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
$renderer=Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1'
$null=[System.Management.Automation.Language.Parser]::ParseFile($renderer,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
$names=@('Test-OfficialTime','Assert-FnbOfficial','Assert-FnbServiceOfficial','Assert-OfficialPreview','Master-Token','Master-Row','Master-Money','Master-Time','Get-FnbReceiptLines','Get-FnbServiceReceiptLines','Get-MasterReceiptLines')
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

$id2=[guid]::NewGuid().ToString('D')
$v2=[pscustomobject]@{schema='pos58-official-print-v1';layout='fnb_service_v2';terminal_id=$terminalId;receipt_id=$id2;payment_id=$id2;actor_id=[guid]::NewGuid().ToString('D');print_request_id=$id2;print_no=1;kind='DELIVERY';transaction_number='BTRDFNB-000001';room='09';issued_at='2026-12-27T10:00:00Z';served_by='Angga';guest_name='Gavin';method='CASH';paid=$false;items=@([pscustomobject]@{name='Nasi Goreng';price=12000;quantity=2});total=24000;note='Sambal dipisah';expires_at_ms=123456}
Assert-OfficialPreview $v2 -Physical
$lines=@(Get-MasterReceiptLines $v2)
if($lines[0] -cne '@FNB2' -or ($lines -join ' ') -notmatch 'BELUM LUNAS' -or ($lines -join ' ') -notmatch 'Terima Kasih' -or ($lines -join ' ') -notmatch 'Gavin' -or ($lines -join ' ') -notmatch 'Sambal dipisah'){throw 'Compact delivery layout missing'}
$v2.kind='KITCHEN';Assert-OfficialPreview $v2 -Physical
$lines=@(Get-MasterReceiptLines $v2)
if(($lines -join ' ') -notmatch 'TIKET DAPUR' -or ($lines -join ' ') -match 'TOTAL|BELUM LUNAS'){throw 'Compact kitchen layout invalid'}
$v2.method='QRIS';$failed=$false
try{Assert-OfficialPreview $v2 -Physical}catch{$failed=$true}
if(-not $failed){throw 'Unpaid QRIS ticket accepted'}
Write-Host 'PASS: compact service layout and COD/QRIS validation, no actual printing'

# Compile exact production C# renderer and render an image only; no PrintDocument.
$rendererAst=[System.Management.Automation.Language.Parser]::ParseFile($renderer,[ref]$tokens,[ref]$errors)
$source=$rendererAst.Find({param($x) $x -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $x.Value.Contains('public static class Pos58GdiDemo')},$true)
if(-not $source){throw 'Renderer C# source missing'}
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $source.Value
$v2.kind='DELIVERY';$v2.method='CASH';$v2.paid=$false
$lines=@(Get-MasterReceiptLines $v2)
$png=Join-Path ([IO.Path]::GetTempPath()) ('fnb-compact-'+[guid]::NewGuid()+'.png')
try{
 [Pos58GdiDemo]::RenderMasterPhysicalLayoutImage('unused-for-fnb',$png,[string[]]$lines,'')
 $img=[System.Drawing.Image]::FromFile($png)
 try{if($img.Width -ne 352 -or $img.Height -lt 160 -or $img.Height -gt 850){throw "Unexpected compact bitmap: $($img.Width)x$($img.Height)"};Write-Host "PASS: F&B physical layout bitmap $($img.Width)x$($img.Height), no printer"}finally{$img.Dispose()}
}finally{Remove-Item -LiteralPath $png -ErrorAction SilentlyContinue}
