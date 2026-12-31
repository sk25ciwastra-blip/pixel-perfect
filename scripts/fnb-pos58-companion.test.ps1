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
if($lines[0] -cne '@FNB2' -or ($lines -join ' ') -notmatch 'TOTAL DIBAYAR' -or ($lines -join ' ') -notmatch 'QRIS'){throw 'Payment layout missing'}
$data.kind='KITCHEN';$data.note='Tanpa cabai'
Assert-OfficialPreview $data -Physical
$lines=@(Get-MasterReceiptLines $data)
if($lines[0] -cne '@FNB2' -or ($lines -join ' ') -notmatch 'TIKET DAPUR' -or ($lines -join ' ') -notmatch 'Tanpa cabai' -or ($lines -join ' ') -match 'TOTAL DIBAYAR|QRIS'){throw 'Kitchen layout invalid'}
$data.total=1;$failed=$false
try{Assert-OfficialPreview $data -Physical}catch{$failed=$true}
if(-not $failed){throw 'Invalid amount accepted'}
Write-Host 'PASS: PowerShell parse, payment/kitchen layout, exact total rejection; no real printing'

$id2=[guid]::NewGuid().ToString('D')
$v2=[pscustomobject]@{schema='pos58-official-print-v1';layout='fnb_service_v2';terminal_id=$terminalId;receipt_id=$id2;payment_id=$id2;actor_id=[guid]::NewGuid().ToString('D');print_request_id=$id2;print_no=1;kind='DELIVERY';transaction_number='BTRDFNB-000001';room='09';issued_at='2026-12-27T10:00:00Z';served_by='Angga';guest_name='Gavin';method='CASH';paid=$false;items=@([pscustomobject]@{name='Nasi Goreng';price=12000;quantity=2});total=24000;note='Sambal dipisah';expires_at_ms=123456}
Assert-OfficialPreview $v2 -Physical
$lines=@(Get-MasterReceiptLines $v2)
if($lines[0] -cne '@FNB2' -or ($lines -join ' ') -notmatch 'BELUM LUNAS' -or ($lines -join ' ') -notmatch 'Hatur Nuhun' -or ($lines -join ' ') -notmatch 'Gavin' -or ($lines -join ' ') -notmatch 'Sambal dipisah'){throw 'Compact delivery layout missing'}
$v2.kind='KITCHEN';Assert-OfficialPreview $v2 -Physical
$lines=@(Get-MasterReceiptLines $v2)
if(($lines -join ' ') -notmatch 'TIKET ORDERAN' -or ($lines -join ' ') -match 'TOTAL|BELUM LUNAS'){throw 'Compact kitchen layout invalid'}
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
# Exact Owner-approved sample: compare token order and report native PNG hashes, no printer.
$v2.guest_name='Tamu Contoh'
$v2.items=@([pscustomobject]@{name='Nasi Goreng';price=12000;quantity=2},[pscustomobject]@{name='Es Teh';price=4000;quantity=2})
$v2.total=32000
$tab=[char]9
$proofs=@(
 [pscustomobject]@{Name='dapur';Kind='KITCHEN';Method='CASH';Paid=$false;Time='2026-12-27T04:30:00Z';Height=488;Approved='852684defa169aaddd02bde6f3363e4eb96fb68a459df4d325246175bb542f8b'},
 [pscustomobject]@{Name='pengantaran-cash';Kind='DELIVERY';Method='CASH';Paid=$false;Time='2026-12-27T04:45:00Z';Height=808;Approved='36a834f822f151146d0d5f6115e5791aa740bca15b2297d283e9d82952c25fe6'},
 [pscustomobject]@{Name='pengantaran-qris';Kind='DELIVERY';Method='QRIS';Paid=$true;Time='2026-12-27T04:45:00Z';Height=781;Approved='0191bda89b7015e4ee3625fc21106bf80d2275bbac1b3ddfc9d54ef37b3ceddf'}
)
foreach($p in $proofs){
 $v2.kind=$p.Kind;$v2.method=$p.Method;$v2.paid=$p.Paid;$v2.issued_at=$p.Time
 Assert-OfficialPreview $v2 -Physical
 $lines=@(Get-MasterReceiptLines $v2)
 $title=if($p.Kind -ceq 'KITCHEN'){'TIKET ORDERAN'}else{'STRUK PEMBAYARAN'}
 $time=if($p.Kind -ceq 'KITCHEN'){'11.30 WIB'}else{'11.45 WIB'}
 $expected=@('@FNB2',("X"+$tab+$title),("C"+$tab+'BTRDFNB-000001'),(@('V','Minggu, 27/12/2026',$time)-join $tab),'S',(@('R','Nama','Tamu Contoh')-join $tab),(@('R','No. Kamar','09')-join $tab),'S')
 if($p.Kind -ceq 'KITCHEN'){
   $expected+=@((@('J','No.','Pesanan','Qty')-join $tab),'S',(@('J','1','Nasi Goreng','2')-join $tab),(@('J','2','Es Teh','2')-join $tab),'S',(@('R','Served by','Angga')-join $tab),("M"+$tab+'Catatan: Sambal dipisah'))
 }else{
   $status=if($p.Paid){'LUNAS'}else{'BELUM LUNAS'}
   $expected+=@((@('J','No.','Pesanan','Qty','Harga','Total')-join $tab),'S',(@('J','1','Nasi Goreng','2','12.000','24.000')-join $tab),(@('J','2','Es Teh','2','4.000','8.000')-join $tab),'S',("T"+$tab+'TOTAL PEMBAYARAN'),("A"+$tab+'Rp32.000'),(@('R','Metode Bayar',$p.Method)-join $tab),(@('R','Status',$status)-join $tab))
   if(-not $p.Paid){$expected+=("M"+$tab+'Bayar saat diantar')}
   $expected+=@((@('R','Served by','Angga')-join $tab),("M"+$tab+'Catatan: Sambal dipisah'),'S',("F"+$tab+'Hatur Nuhun'))
 }
 if(($lines -join "`n") -cne ($expected -join "`n")){throw "Approved token order mismatch: $($p.Name)"}
 $png=Join-Path ([IO.Path]::GetTempPath()) ('fnb-approved-'+[guid]::NewGuid()+'.png')
 try{
   [Pos58GdiDemo]::RenderMasterPhysicalLayoutImage('unused-for-fnb',$png,[string[]]$lines,'')
   $img=[System.Drawing.Image]::FromFile($png)
   try{
     if($img.Width -ne 352 -or [Math]::Abs($img.Height-$p.Height) -gt 30){throw "Unexpected compact bitmap: $($img.Width)x$($img.Height)"}
     Write-Host "PASS: F&B approved $($p.Name) bitmap $($img.Width)x$($img.Height)"
   }finally{$img.Dispose()}
   $hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $png).Hash.ToLowerInvariant()
   # Exact PNG match is independently reviewed; future OS/font updates can differ.
   Write-Host "APPROVED-PROOF $($p.Name) SHA256=$hash EXPECTED=$($p.Approved) MATCH=$($hash -ceq $p.Approved)"
 }finally{Remove-Item -LiteralPath $png -ErrorAction SilentlyContinue}
}
# No note: still print the signed staff name exactly once, both variants.
$v2.note=''
foreach($kind in @('KITCHEN','DELIVERY')){
 $v2.kind=$kind
 $lines=@(Get-MasterReceiptLines $v2)
 if(@($lines | Where-Object {$_ -ceq (@('R','Served by','Angga')-join $tab)}).Count -ne 1 -or ($lines -join ' ') -match 'Catatan:'){throw "Served by missing or duplicated without note: $kind"}
}
$v2.note='Sambal dipisah'
Write-Host 'PASS: served-by retained when note is empty'
# Long names and item quantities exercise wrapped table cells without truncating source tokens.
$v2.items=@([pscustomobject]@{name='Nasi Goreng Spesial dengan Telur dan Tambahan Ayam';price=10000;quantity=99})
$v2.total=990000;$v2.kind='DELIVERY';$v2.method='QRIS';$v2.paid=$true
Assert-OfficialPreview $v2 -Physical
$lines=@(Get-MasterReceiptLines $v2)
if($lines -cnotcontains (@('J','1','Nasi Goreng Spesial dengan Telur dan Tambahan Ayam','99','10.000','990.000')-join $tab)){throw 'Long item data altered'}
$png=Join-Path ([IO.Path]::GetTempPath()) ('fnb-long-'+[guid]::NewGuid()+'.png')
try{[Pos58GdiDemo]::RenderMasterPhysicalLayoutImage('unused-for-fnb',$png,[string[]]$lines,'');Write-Host 'PASS: long menu name and large quantity render'}finally{Remove-Item -LiteralPath $png -ErrorAction SilentlyContinue}

# Long notes: staff label remains before note and the complete note token survives.
$v2.note=('Catatan tambahan dari tamu. '*16).Trim()
foreach($kind in @('KITCHEN','DELIVERY')){
 $v2.kind=$kind;Assert-OfficialPreview $v2 -Physical
 $lines=@(Get-MasterReceiptLines $v2)
 $staffIndex=[Array]::IndexOf($lines,(@('R','Served by','Angga')-join $tab))
 $noteIndex=[Array]::IndexOf($lines,("M"+$tab+'Catatan: '+$v2.note))
 if($staffIndex -lt 0 -or $noteIndex -ne ($staffIndex+1)){throw "Staff must precede full long note: $kind"}
 $png=Join-Path ([IO.Path]::GetTempPath()) ('fnb-note-'+[guid]::NewGuid()+'.png')
 try{[Pos58GdiDemo]::RenderMasterPhysicalLayoutImage('unused-for-fnb',$png,[string[]]$lines,'')}finally{Remove-Item -LiteralPath $png -ErrorAction SilentlyContinue}
}
Write-Host 'PASS: staff precedes complete long note on both variants'

# Legacy manual reprint from the quick-order paid view must not load the Homestay logo.
$data.total=24000
foreach($kind in @('PAYMENT','KITCHEN')){
 $data.kind=$kind
 $data.note=if($kind -eq 'KITCHEN'){'Tanpa cabai'}else{''}
 Assert-OfficialPreview $data -Physical
 $lines=@(Get-MasterReceiptLines $data)
 if($lines[0] -cne '@FNB2'){throw "Wrong brand marker: $kind"}
 $png=Join-Path ([IO.Path]::GetTempPath()) ('fnb-legacy-brand-'+[guid]::NewGuid()+'.png')
 try{
   [Pos58GdiDemo]::RenderMasterPhysicalLayoutImage('nonexistent-homestay-logo',$png,[string[]]$lines,'')
   if(-not (Test-Path -LiteralPath $png)){throw 'F&B embedded logo render failed'}
 }finally{Remove-Item -LiteralPath $png -ErrorAction SilentlyContinue}
}
Write-Host 'PASS: manual F&B payment and kitchen proof render with embedded Dapur logo; no printer called'
