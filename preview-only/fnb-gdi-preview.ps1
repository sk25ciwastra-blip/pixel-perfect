$ErrorActionPreference='Stop'
$renderer=Join-Path $PSScriptRoot '..\scripts\pos58-gdi-demo.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($renderer,[ref]$tokens,[ref]$errors)
if($errors.Count){throw ($errors|Out-String)}
$node=$ast.Find({param($x) $x -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $x.Value.Contains('public static class Pos58GdiDemo')},$true)
if(-not $node){throw 'renderer absent'}
$source=$node.Value
$a='RenderThermalLogo(logo,fnb?210:264)'; $b='RenderThermalLogo(logo,264)'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='new Font("Arial",6.4f))'; $b='new Font("Arial",fnb?7.0f:6.4f))'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='new Font("Arial",6.5f))'; $b='new Font("Arial",7.6f))'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='new Font("Arial",6.4f,FontStyle.Bold))'; $b='new Font("Arial",7.6f,FontStyle.Bold))'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='g.FillRectangle(Brushes.Black,6,sy,width-12,1)'; $b='g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?2:1)'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='else line("Jl. Baturaden Raya No. 25 Bandung",dateCompact,centered);'; $b='else line("Jl. Baturaden Raya No. 25 Bandung",fnbAddress,centered);'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='g.DrawRectangle(Pens.Black,xr.X,xr.Y,xr.Width,xr.Height);'; $b='using(var framePen=new Pen(Color.Black,2f)){g.DrawRectangle(framePen,xr.X,xr.Y,xr.Width,xr.Height);}'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='new float[]{38,248,54}:new float[]{38,112,36,77,77}'; $b='new float[]{38,248,54}:new float[]{38,120,36,73,73}'; if(([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='for(int j=0;j<jw.Length;j++){jr[j]=new RectangleF(jx,y,jw[j],jh);jx+=jw[j];}'; $b='for(int j=0;j<jw.Length;j++){float inset=j==1?4:0;float endPad=jw.Length==5&&j==3?2:0;jr[j]=new RectangleF(jx+inset,y,jw[j]-inset-endPad,jh);jx+=jw[j];}'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='measure.MeasureString(jtext[j],jf,(int)jw[j],jfms[j])'; $b='measure.MeasureString(jtext[j],jf,(int)jw[j]-(j==1?4:0)-(jw.Length==5&&j==3?2:0),jfms[j])'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='using(var dateTight=new Font("Arial",5.8f))'; $b='using(var dateTight=new Font("Arial",5.8f)) using(var fnbAddress=new Font("Arial",6.4f))'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='paint.Add(g=>g.DrawImageUnscaled(thermalLogo,(width-thermalLogo.Width)/2,6));'; $b='paint.Add(g=>g.DrawImageUnscaled(thermalLogo,(width-thermalLogo.Width)/2,6)); if(fnb){ int lineY=6+thermalLogo.Height-5; int logoLeft=(width-thermalLogo.Width)/2; paint.Add(g=>{g.FillRectangle(Brushes.Black,logoLeft+3,lineY,width/2-52-logoLeft-3,2);g.FillRectangle(Brushes.Black,width/2+52,lineY,width/2-52-logoLeft-3,2);}); }'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='float vh=(float)Math.Ceiling(Math.Max(measure.MeasureString(dval,dateCompact,218).Height,measure.MeasureString(tval,dateCompact,100,right).Height))+3;'; $b='float tw=(float)Math.Ceiling(measure.MeasureString(tval,dateCompact).Width)+4; float dateWidth=width-12-tw-8; float vh=(float)Math.Ceiling(Math.Max(measure.MeasureString(dval,dateCompact,(int)dateWidth).Height,measure.MeasureString(tval,dateCompact,(int)tw,right).Height))+3;'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='float tw=(float)Math.Ceiling(measure.MeasureString(tval,dateCompact).Width);'; $b=''; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='float dx=width-6-tw-17, dy=y+Math.Max(2,(vh-13)/2);'; $b=''; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='var vd=new RectangleF(6,y,dx-9,vh); var vt=new RectangleF(dx+15,y,width-6-(dx+15),vh);'; $b='var vd=new RectangleF(6,y,dateWidth,vh); var vt=new RectangleF(width-6-tw,y,tw,vh);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='g.DrawEllipse(Pens.Black,dx,dy,12,12);g.DrawLine(Pens.Black,dx+6,dy+2,dx+6,dy+6);g.DrawLine(Pens.Black,dx+6,dy+6,dx+10,dy+8);'; $b=''; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='line("Kritik & saran",small,centered);'; $b='line("Kritik & Saran",italic,centered);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='width/2-52-logoLeft-3,2);'; $b='width/2-52-logoLeft-3,3);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 2){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?2:1));y+=5;'; $b='g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?4:1));y+=fnb?7:5;'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='g.FillRectangle(Brushes.Black,6,sy,width-12,2));
                            y+=5;'; $b='g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?4:2));
                            y+=fnb?7:5;'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='using(var framePen=new Pen(Color.Black,2f)){g.DrawRectangle(framePen,xr.X,xr.Y,xr.Width,xr.Height);}'; $b='int fx=(int)Math.Round(xr.X),fy=(int)Math.Round(xr.Y),fw=(int)Math.Round(xr.Width),fh=(int)Math.Round(xr.Height);g.FillRectangle(Brushes.Black,fx,fy,fw,4);g.FillRectangle(Brushes.Black,fx,fy+fh-4,fw,4);g.FillRectangle(Brushes.Black,fx,fy,2,fh);g.FillRectangle(Brushes.Black,fx+fw-2,fy,2,fh);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='var xt=new RectangleF(12,y+3,width-24,xh-3);'; $b='var xt=new RectangleF(12,y+5,width-24,xh-3);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='Height)+6;
                        var xr=new RectangleF'; $b='Height)+10;
                        var xr=new RectangleF'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$a='line("Kritik & Saran",italic,centered);line("Hello@baturaden25.com",small,centered);
                            line(value,bold,centered);'; $b='line(value,bold,centered);line("Selamat Menikmati!",bold,centered);y+=6;line("Kritik & Saran:",italic,centered);line("hello@baturaden25.com",italic,centered);'; if (([regex]::Matches($source,[regex]::Escape($a))).Count -ne 1){throw 'Revision 3 preview patch mismatch'}; $source=$source.Replace($a,$b)
$source=$source.Replace('Pos58GdiDemo','Pos58GdiDemoPreviewDraft')
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $source
$out=Join-Path $PWD 'fnb-native-preview'
New-Item -ItemType Directory -Path $out -Force|Out-Null
$tab=[char]9
foreach($kind in @('kitchen','cash','qris')){
 $title=if($kind -eq 'kitchen'){'TIKET ORDERAN'}else{'STRUK PEMBAYARAN'}
 $time=if($kind -eq 'kitchen'){'11.30 WIB'}else{'11.45 WIB'}
 $lines=@('@FNB2',("X"+$tab+$title),("C"+$tab+'BTRDFNB-000001'),(@('V','Minggu, 27/12/2026',$time)-join $tab),'S',(@('R','Nama','Tamu Contoh')-join $tab),(@('R','No. Kamar','09')-join $tab),'S')
 if($kind -eq 'kitchen'){
   $lines+=@((@('J','No.','Pesanan','Qty')-join $tab),'S',(@('J','1','Nasi Goreng','2')-join $tab),(@('J','2','Es Teh','2')-join $tab),'S',("M"+$tab+'Catatan: Sambal dipisah'),(@('R','Served by','Angga')-join $tab))
 }else{
   $method=if($kind -eq 'cash'){'CASH'}else{'QRIS'}
   $status=if($kind -eq 'cash'){'BELUM LUNAS'}else{'LUNAS'}
   $lines+=@((@('J','No.','Pesanan','Qty','Harga','Total')-join $tab),'S',(@('J','1','Nasi Goreng','2','12.000','24.000')-join $tab),(@('J','2','Es Teh','2','4.000','8.000')-join $tab),'S',("T"+$tab+'TOTAL PEMBAYARAN'),("A"+$tab+'Rp32.000'),(@('R','Metode Bayar',$method)-join $tab),(@('R','Status',$status)-join $tab))
   if($kind -eq 'cash'){$lines+=("M"+$tab+'Bayar saat diantar')}
   $lines+=@(("M"+$tab+'Catatan: Sambal dipisah'),(@('R','Served by','Angga')-join $tab),'S',("F"+$tab+'Hatur Nuhun'))
 }
 $path=Join-Path $out ($kind+'.png')
 [Pos58GdiDemoPreviewDraft]::RenderMasterPhysicalLayoutImage('unused-for-fnb',$path,[string[]]$lines,'')
 $img=[System.Drawing.Image]::FromFile($path)
 try{ if($img.Width -ne 352){throw 'unexpected width'}; Write-Host "$kind $($img.Width)x$($img.Height) 203 DPI"}finally{$img.Dispose()}
 Write-Host ("PREVIEW_SHA "+$kind+" "+(Get-FileHash -LiteralPath $path).Hash)
}
