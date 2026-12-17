$ErrorActionPreference='Stop'
$source=Join-Path $PSScriptRoot 'pos58-print-companion.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
foreach($name in @('Get-Pos58DownloadsFolder','Get-Pos58WatchFiles','Get-Pos58FileStamp','Initialize-Pos58Seen','Get-Pos58ReadyFiles','Receive-Pos58Inbox')){
    $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -ceq $name},$true)
    if(-not $fn){throw "Missing $name"}
    . ([scriptblock]::Create($fn.Extent.Text))
}
function Assert($ok,$message){if(-not $ok){throw $message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('b25-watch-'+[guid]::NewGuid())
try{
    $inbox=Join-Path $root 'inbox';$downloads=Join-Path $root 'Downloads'
    $null=New-Item -ItemType Directory -Force $inbox,$downloads
    Assert ((Get-Pos58DownloadsFolder $downloads) -eq $downloads) 'Explicit local Downloads path failed'
    $id=[guid]::NewGuid().ToString('D');$id2=[guid]::NewGuid().ToString('D')
    $old=Join-Path $downloads "baturaden-struk-resmi-$id.pos58"
    $oldInbox=Join-Path $inbox "baturaden-struk-resmi-$id.pos58"
    Set-Content -LiteralPath $old -Value 'old';Set-Content -LiteralPath $oldInbox -Value 'old'
    $seen=@{};$observed=@{}
    Assert ((Initialize-Pos58Seen $inbox $downloads $seen) -eq 2) 'Old packages not baselined'
    $fresh=Join-Path $downloads "baturaden-struk-resmi-$id (1).pos58"
    $preview=Join-Path $inbox "baturaden-struk-preview-$id2.pos58"
    $wrongPreview=Join-Path $downloads "baturaden-struk-preview-$id2.pos58"
    $partial=Join-Path $downloads "baturaden-struk-resmi-$id2.pos58.crdownload"
    Set-Content -LiteralPath $fresh -Value 'new';Set-Content -LiteralPath $preview -Value 'preview'
    Set-Content -LiteralPath $wrongPreview -Value 'ignore';Set-Content -LiteralPath $partial -Value 'partial'
    Assert (@(Get-Pos58ReadyFiles $inbox $downloads $seen $observed).Count -eq 0) 'Unstable file emitted'
    $ready=@(Get-Pos58ReadyFiles $inbox $downloads $seen $observed)
    Assert ($ready.Count -eq 2 -and $ready.FullName -contains $fresh -and $ready.FullName -contains $preview) 'Dual-folder / duplicate suffix failed'
    Assert (@(Get-Pos58ReadyFiles $inbox $downloads $seen $observed).Count -eq 0) 'Same file emitted again'
    Set-Content -LiteralPath $old -Value 'explicitly renewed signed package'
    Assert (@(Get-Pos58ReadyFiles $inbox $downloads $seen $observed).Count -eq 0) 'Renewed file not stable'
    $ready=@(Get-Pos58ReadyFiles $inbox $downloads $seen $observed)
    Assert ($ready.Count -eq 1 -and $ready[0].FullName -eq $old) 'Renewed download not recognized'
    # Actual receiver with a rejecting import stub. Any renderer call fails test.
    function Import-DemoData($file){throw 'Masa berlaku paket web tidak valid.'}
    function Invoke-DemoRender {throw 'TEST MUST NEVER RENDER OR PRINT'}
    $EnableOfficialPhysicalPrint=$true;$PreviewOnly=$false
    $warnings=@(Receive-Pos58Inbox $inbox $inbox $downloads @{} -Once 3>&1)
    Assert (@($warnings | Where-Object { "$_" -match 'Masa berlaku paket web tidak valid' }).Count -eq 4) 'Rejection diagnostics missing'
    Write-Host 'PASS: dual folders, startup exclusion, suffix, stability, renewal, rejection diagnostics. Zero prints.'
} finally { Remove-Item -LiteralPath $root -Recurse -Force }
