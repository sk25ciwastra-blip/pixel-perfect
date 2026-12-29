# Preview only: compiles a modified copy of the native GDI renderer in memory.
# Does not execute printer companion, spool jobs, or read operational records.
param([string]$OutputDirectory='artifacts')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$source=Get-Content (Join-Path $PSScriptRoot 'pos58-gdi-demo.ps1') -Raw
$start="Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'"
$i=$source.IndexOf($start)
if($i -lt 0){throw 'Native renderer not found'}
$tail=$source.Substring($i+$start.Length)
$cs=$tail.Substring(0,$tail.IndexOf("'@"))
function Replace-Exact([string]$old,[string]$new){
    if(!$script:cs.Contains($old)){throw "Native source changed: $old"}
    $script:cs=$script:cs.Replace($old,$new)
}
Replace-Exact 'if(!fnb)line("Jl. Baturaden Raya No. 25",small,centered);' 'if(!fnb)line("Jl. Baturaden Raya No. 25 Bandung",fnbAddress,centered);'
Replace-Exact 'if(!fnb)separator();' 'if(!fnb && details[0]!="@MASTER-V1-PROOF")separator();'
Replace-Exact 'if(!fnb || fields.Length!=2)throw new InvalidOperationException("F&B boxed title invalid.");' 'if(fields.Length!=2)throw new InvalidOperationException("Boxed title invalid.");'
Replace-Exact 'if(!fnb || fields.Length!=3)throw new InvalidOperationException("Date/time row invalid.");' 'if(fields.Length!=3)throw new InvalidOperationException("Date/time row invalid.");'
Replace-Exact 'using(var regular=new Font("Arial",7.6f))' @'
        using(var idItalic=new Font("Courier New",7.0f,FontStyle.Bold|FontStyle.Italic))
        using(var pairDetail=new Font("Arial",6.4f,FontStyle.Bold))
        using(var pairDetailTight=new Font("Arial",5.8f,FontStyle.Bold))
        using(var pairLabel=new Font("Arial",6.6f,FontStyle.Bold))
        using(var roomLarge=new Font("Arial",20f,FontStyle.Bold))
        using(var timeLarge=new Font("Arial",14f,FontStyle.Bold))
        using(var oldValue=new Font("Arial",10f,FontStyle.Bold))
        using(var longDuration=new Font("Arial",11f,FontStyle.Bold))
        using(var regular=new Font("Arial",7.6f))
'@
Replace-Exact 'case "R":if(fields.Length!=3)' @'
                    // Q: two cells, each label/detail/value/unit/style.
                    case "Q": {
                        if(fields.Length!=11)throw new InvalidOperationException("Pair data invalid.");
                        float cw=166, x1=8,x2=178;
                        int boxTop=(int)Math.Ceiling(y)-4;
                        for(int stage=0;stage<3;stage++){
                            string a=fields[1+stage],b=fields[6+stage];
                            Font fa=stage==0?bold:stage==1?pairDetail:stage==3?small:
                                fields[5]=="room"?roomLarge:fields[5]=="old"?oldValue:fields[5]=="duration"?longDuration:timeLarge;
                            Font fb=stage==0?bold:stage==1?pairDetail:stage==3?small:
                                fields[10]=="room"?roomLarge:fields[10]=="old"?oldValue:fields[10]=="duration"?longDuration:timeLarge;
                            if(stage==0 && (measure.MeasureString(a,fa).Width>cw || measure.MeasureString(b,fb).Width>cw)){fa=pairLabel;fb=pairLabel;}
                            if(stage==1 && (measure.MeasureString(a,fa).Width>cw || measure.MeasureString(b,fb).Width>cw)){fa=pairDetailTight;fb=pairDetailTight;}
                            if(a.Length==0 && b.Length==0)continue;
                            float ah=a.Length==0?0:measure.MeasureString(a,fa,(int)cw,centered).Height;
                            float bh2=b.Length==0?0:measure.MeasureString(b,fb,(int)cw,centered).Height;
                            if(stage==2 && (measure.MeasureString(a,fa).Width>cw || measure.MeasureString(b,fb).Width>cw))
                                throw new InvalidOperationException("Prominent value would wrap: "+a+" / "+b);
                            float h=(float)Math.Ceiling(Math.Max(ah,bh2))+1;
                            var ar=new RectangleF(x1,y+(h-ah)/2,cw,ah+1);var br=new RectangleF(x2,y+(h-bh2)/2,cw,bh2+1);
                            Font f1=fa,f2=fb;string t1=a,t2=b;
                            if(stage==2){
                                string[] vals={t1,t2};string[] units={fields[4],fields[9]};Font[] fonts={f1,f2};
                                float[] xs={x1,x2};float[] hs={ah,bh2};
                                for(int k=0;k<2;k++){
                                    string main=vals[k],unit=units[k];Font mf=fonts[k];
                                    if(unit.Length==0){
                                        var rect=new RectangleF(xs[k],y+(h-hs[k])/2,cw,hs[k]+1);
                                        paint.Add(g=>g.DrawString(main,mf,Brushes.Black,rect,centered));continue;
                                    }
                                    float mw=measure.MeasureString(main,mf,1000,words).Width;
                                    float uw=measure.MeasureString(unit,small,1000,words).Width;
                                    float total=mw+4+uw;
                                    if(total>cw)throw new InvalidOperationException("Value plus unit would wrap: "+main+" "+unit+" / "+total);
                                    float left=xs[k]+(cw-total)/2;
                                    float lineY=y+(h-hs[k])/2;
                                    float unitY=lineY+Math.Max(0,(hs[k]-small.GetHeight(measure))*0.75f);
                                    var mp=new PointF(left,lineY);var up=new PointF(left+mw+4,unitY);
                                    paint.Add(g=>{g.DrawString(main,mf,Brushes.Black,mp,words);g.DrawString(unit,small,Brushes.Black,up,words);});
                                }
                            }else paint.Add(g=>{if(t1.Length>0)g.DrawString(t1,f1,Brushes.Black,ar,centered);if(t2.Length>0)g.DrawString(t2,f2,Brushes.Black,br,centered);});
                            y+=h;
                        }
                        int boxBottom=(int)Math.Ceiling(y)+1;
                        paint.Add(g=>{
                            for(int by=boxTop;by<=boxBottom;by+=12){
                                int length=Math.Min(8,boxBottom-by+1);
                                g.FillRectangle(Brushes.Black,6,by,2,length);
                                g.FillRectangle(Brushes.Black,175,by,2,length);
                                g.FillRectangle(Brushes.Black,344,by,2,length);
                            }
                        });
                        separator();break;
                    }
                    case "E": {
                        int sy=(int)Math.Ceiling(y)+1;
                        paint.Add(g=>g.FillRectangle(Brushes.Black,6,sy,width-12,3));y+=7;break;
                    }
                    case "Z": {
                        if(fields.Length!=3)throw new InvalidOperationException("Special row invalid.");
                        string lval=fields[1],rval=fields[2];
                        Font rf=lval=="ID Transaksi"?idItalic:amount;
                        Font lf=lval=="ID Transaksi"?regular:bold;
                        float rw=(float)Math.Ceiling(measure.MeasureString(rval,rf).Width)+4;
                        float lw=width-18-rw;
                        if(lw<measure.MeasureString(lval,lf).Width+2){
                            if(lval=="ID Transaksi")throw new InvalidOperationException("Transaction ID too wide: "+lw+" / "+measure.MeasureString(lval,lf).Width);
                            line(lval,lf,centered);line(rval,rf,centered);
                        }else{
                            float zh=(float)Math.Ceiling(Math.Max(measure.MeasureString(lval,lf,(int)lw).Height,measure.MeasureString(rval,rf,(int)rw,right).Height))+1;
                            var zl=new RectangleF(6,y,lw,zh);var zr=new RectangleF(width-6-rw,y,rw,zh);
                            paint.Add(g=>{g.DrawString(lval,lf,Brushes.Black,zl);g.DrawString(rval,rf,Brushes.Black,zr,right);});y+=zh;
                        }
                        break;
                    }
                    case "R":if(fields.Length!=3)
'@
# Compact only the native master line spacing; keep glyphs, font sizes and wrap
# rectangles unchanged (the paint rectangles retain their measured height).
Replace-Exact 'paint.Add(g=>g.DrawString(value,font,Brushes.Black,area,format));y+=h;' 'paint.Add(g=>g.DrawString(value,font,Brushes.Black,area,format));y+=h-2;'
Replace-Exact 'g.DrawString(value,bold,Brushes.Black,r,right);});y+=h;' 'g.DrawString(value,bold,Brushes.Black,r,right);});y+=h-2;'
# Use deterministic, two-native-dot dashes, not anti-aliased thin strokes.
Replace-Exact 'paint.Add(g=>g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?4:1));y+=fnb?7:5;' @'
                paint.Add(g=>{for(int sx=6;sx<width-6;sx+=12)g.FillRectangle(Brushes.Black,sx,sy,Math.Min(8,width-6-sx),2);});y+=5;
'@
# This preview uses dashed separators for every S token; only E is solid.
Replace-Exact 'if(i==4 || (i==5 && details[4].StartsWith("H\t",StringComparison.Ordinal)) ||' 'if(details[0]!="@MASTER-V1-PROOF" && (i==4 || (i==5 && details[4].StartsWith("H\t",StringComparison.Ordinal)) ||'
Replace-Exact '(i+1<details.Length && details[i+1].StartsWith("F\t",StringComparison.Ordinal))){' '(i+1<details.Length && details[i+1].StartsWith("F\t",StringComparison.Ordinal)))){'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $cs
$null=New-Item -ItemType Directory -Force $OutputDirectory
$out=(Resolve-Path $OutputDirectory).Path
$logo=(Resolve-Path (Join-Path $PSScriptRoot '../src/assets/receipt-thermal-logo-monochrome.png')).Path
function T { $args -join [char]9 }
function Initial([string]$status,[bool]$dp=$false,[string]$identity='normal'){
    '@MASTER-V1-PROOF'
    T X $(if($dp){'STRUK BOOKING'}else{'STRUK PEMBAYARAN'})
    T Z 'ID Transaksi' 'BTRDTRX-000130'
    T R Status $status
    T V 'Selasa, 29/12/2026' $(if($status -eq 'Walk-In'){'15.00 WIB'}else{'10.00 WIB'})
    T S
    T R 'Nama Tamu' 'Tamu Contoh'
    T R Whatsapp '081234567890'
    if($identity -eq 'guest'){T R Kamar ('Superior A '+[char]0x00B7+' 11')}else{T R Paket '6 Jam'}
    if($identity -eq 'normal' -or $identity -eq 'extend-guest'){T R Season Weekend}
    if($identity -eq 'normal'){T R 'Jumlah Tamu' '2 Orang'}
    T R 'Served by' 'Staf Contoh'
    T S
}
function RoomOut {T Q Kamar 'Superior B' '03' '' room 'Check-Out' 'Selasa, 29/12/2026' '21.00' WIB time}
function TimeChange {T Q 'Check-Out Lama' 'Selasa, 29/12/2026' '12.00' WIB old 'Check-Out Baru' 'Selasa, 29/12/2026' '16.00' WIB time}
function RoomChange {T Q 'Kamar Lama' 'Superior B' '03' '' old 'Kamar Baru' Deluxe '05' '' room}
function GuestChange {T Q 'Tamu Sebelumnya' '' '2' Orang old 'Tamu Sekarang' '' '3' Orang room}
function Price([long]$n){'Rp. '+$n.ToString('N0',[Globalization.CultureInfo]::GetCultureInfo('id-ID'))}
function Pay([string[]]$charges,[long]$bill,[long]$transfer,[long]$cash,[long]$qris,[string]$status,[long]$dpPrior=0){
    $paid=$transfer+$cash+$qris
    if($paid -gt $bill){throw 'Fixture overpaid'}
    T B 'DETAIL PEMBAYARAN'
    foreach($c in $charges){$p=$c.Split('|');T R $p[0] (Price ([long]$p[1]))}
    T R 'Total Tagihan' (Price $bill)
    if($dpPrior -gt 0){T R 'DP Sebelumnya' (Price $dpPrior);T R 'Pelunasan Saat Ini' (Price ($paid-$dpPrior))}
    T R Transfer (Price $transfer)
    T R Cash (Price $cash)
    T R QRIS (Price $qris)
    T R 'Sisa Tagihan' (Price ($bill-$paid))
    T S
    T Z 'TOTAL DIBAYAR' (Price $paid)
    T S
    $methods=@(if($transfer -gt 0){'Transfer'};if($cash -gt 0){'Cash'};if($qris -gt 0){'QRIS'})
    T R 'Metode Bayar' ($methods -join ' & ')
    T R 'Payment Status' $status
    T E
    T F 'Terima kasih'
}
$cases=[ordered]@{}
$cases['01-WALK-IN']=@(Initial Walk-In;RoomOut;Pay @('Harga kamar|90000','Tamu Tambahan|0') 90000 0 40000 50000 LUNAS)
$cases['02-BOOKING-DP']=@(Initial Booking $true;T Q 'Check-In' 'Rabu, 30/12/2026' '10.00' WIB time Kamar Deluxe '05' '' room;Pay @('Harga kamar|100000','Tamu Tambahan|0') 100000 0 0 50000 'DP 50%')
$cases['03-BOOKING-LUNAS']=@(Initial Booking;RoomOut;Pay @('Harga kamar|100000','Tamu Tambahan|0') 100000 100000 0 0 LUNAS)
$cases['04-BOOKING-PELUNASAN']=@(Initial Booking;RoomOut;Pay @('Harga kamar|100000','Tamu Tambahan|0') 100000 0 50000 50000 LUNAS 50000)
$cases['05-EXTEND']=@(Initial Extend;TimeChange;Pay @('Extend|50000') 50000 0 50000 0 LUNAS)
$cases['06-EXTEND-PINDAH']=@(Initial Extend;TimeChange;RoomChange;Pay @('Extend|50000','Selisih Harga Kamar|20000') 70000 0 0 70000 LUNAS)
$cases['07-OVERTIME']=@(Initial Overtime;T Q 'Check-Out' 'Senin, 28/12/2026' '18.49' WIB time Overtime 'Durasi Melebihi' '15:10:05' '' duration;Pay @('Overtime|750000') 750000 0 750000 0 LUNAS)
$cases['08-PINDAH-KAMAR']=@(Initial 'Pindah Kamar' $false 'move';RoomChange;Pay @('Pindah Kamar|15000') 15000 0 15000 0 LUNAS)
$cases['09-TAMBAH-TAMU']=@(Initial 'Tambah Tamu' $false 'guest';GuestChange;Pay @('Tamu Tambahan|50000') 50000 0 0 50000 LUNAS)
$cases['10-EXTEND-TAMBAH']=@(Initial Extend $false 'extend-guest';TimeChange;GuestChange;Pay @('Extend|50000','Tamu Tambahan|50000') 100000 0 100000 0 LUNAS)
$cases['11-PINDAH-TAMBAH']=@(Initial 'Pindah Kamar' $false 'move';RoomChange;GuestChange;Pay @('Pindah Kamar|15000','Tamu Tambahan|50000') 65000 0 0 65000 LUNAS)
$cases['12-EXTEND-PINDAH-TAMBAH']=@(Initial Extend $false 'extend-guest';TimeChange;RoomChange;GuestChange;Pay @('Extend|50000','Selisih Harga Kamar|20000','Tamu Tambahan|50000') 120000 0 60000 60000 LUNAS)
# Stress fixture only tests shape, not ledger. Keep all payment values consistent.
$cases['13-STRESS-NAMA-NOMINAL']=@(Initial Walk-In | ForEach-Object {if($_ -eq (T R 'Nama Tamu' 'Tamu Contoh')){T R 'Nama Tamu' 'Nama Tamu Contoh Sangat Panjang Sekali'}else{$_}};RoomOut;Pay @('Harga kamar|12345678','Tamu Tambahan|0') 12345678 0 12345678 0 LUNAS)
$metrics=@()
foreach($key in $cases.Keys){
    $path=Join-Path $out ($key+'.png')
    [Pos58GdiDemo]::RenderMasterPhysicalLayoutImage($logo,$path,[string[]]$cases[$key],'')
    $bmp=[Drawing.Bitmap]::new($path)
    try{
        if($bmp.Width -ne 352 -or [Math]::Abs($bmp.HorizontalResolution-203) -gt 0.1){throw "Unexpected dimensions: $key"}
        $first=$bmp.Height;$last=-1;$minX=$bmp.Width;$maxX=-1
        for($y=0;$y -lt $bmp.Height;$y++){for($x=0;$x -lt $bmp.Width;$x++){
            if($bmp.GetPixel($x,$y).ToArgb() -ne [Drawing.Color]::White.ToArgb()){
                $first=[Math]::Min($first,$y);$last=$y;$minX=[Math]::Min($minX,$x);$maxX=[Math]::Max($maxX,$x)
            }
        }}
        if($first -ne 2 -or $bmp.Height-$last-1 -ne 24 -or $minX -lt 1 -or $maxX -ge 351){throw "Incorrect raster margins: $key"}
        $metrics+=[pscustomobject]@{case=$key;width_px=$bmp.Width;height_px=$bmp.Height;dpi=203;raster_mm=[Math]::Round($bmp.Height*25.4/203,1);estimated_physical_mm=[Math]::Round(($last-$first+1)*25.4/203+24,1);top_blank_px=$first;bottom_blank_px=$bmp.Height-$last-1;left_ink_px=$minX;right_ink_px=$maxX}
    }finally{$bmp.Dispose()}
}
$metrics | Export-Csv (Join-Path $out 'measurements.csv') -NoTypeInformation
$metrics | Format-Table -AutoSize
'Proof only. Windows GDI 203 dpi, 352 dots, synthetic records. Physical length is estimated using prior measured 12 mm margins, not a hardware test. Do not install or print as receipts.' | Set-Content (Join-Path $out 'README.txt')
