[CmdletBinding()]
param([switch]$PrintOnce, [switch]$PreviewOnly, [switch]$FullReceipt, [switch]$OfficialPreview, [switch]$OfficialPrint, [switch]$OfficialPrintPreflight, [string]$PreviewPath,
    [string[]]$ReceiptLines, [string]$CopyLabel, [guid]$RequestId = [guid]::Empty)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
if (-not ('Pos58GdiDemo' -as [type])) {
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.Runtime.InteropServices;

public static class Pos58GdiDemo
{
    private const string Queue = "POS-58 (1)";

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalLock(IntPtr memory);
    [DllImport("kernel32.dll")]
    private static extern bool GlobalUnlock(IntPtr memory);
    [DllImport("kernel32.dll")]
    private static extern IntPtr GlobalFree(IntPtr memory);
    [DllImport("gdi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateDC(string driver, string device, string port, IntPtr mode);
    [DllImport("gdi32.dll")]
    private static extern bool DeleteDC(IntPtr dc);
    [DllImport("gdi32.dll")]
    private static extern int GetDeviceCaps(IntPtr dc, int index);

    private static void VerifyMedia(IntPtr dc, string stage, double targetHeight, Bitmap receipt)
    {
        int dpiX = GetDeviceCaps(dc, 88);  // LOGPIXELSX
        int dpiY = GetDeviceCaps(dc, 90);  // LOGPIXELSY
        if (dpiX <= 0 || dpiY <= 0)
            throw new InvalidOperationException("Driver did not report printer DPI.");

        double width = GetDeviceCaps(dc, 110) * 25.4 / dpiX;  // PHYSICALWIDTH
        double height = GetDeviceCaps(dc, 111) * 25.4 / dpiY; // PHYSICALHEIGHT
        string result = String.Format("{0}: GDI physical page {1:F2} x {2:F2} mm, {3} x {4} dpi",
            stage, width, height, dpiX, dpiY);
        Console.WriteLine(result);
        if (Math.Abs(width - 58) > 0.6 || Math.Abs(height - targetHeight) > 0.6)
            throw new InvalidOperationException("Driver did not accept the requested page. " + result);
        if (receipt != null)
        {
            double printableWidth = GetDeviceCaps(dc, 8) * 25.4 / dpiX;
            double printableHeight = GetDeviceCaps(dc, 10) * 25.4 / dpiY;
            double left = GetDeviceCaps(dc, 112) * 25.4 / dpiX; // PHYSICALOFFSETX
            double top = GetDeviceCaps(dc, 113) * 25.4 / dpiY;  // PHYSICALOFFSETY
            Console.WriteLine("Printable area: {0:F2} x {1:F2} mm; hard margins L/T/R/B: {2:F2}/{3:F2}/{4:F2}/{5:F2} mm",
                printableWidth, printableHeight, left, top, width - printableWidth - left, height - printableHeight - top);
            if (dpiX != 203 || dpiY != 203 || GetDeviceCaps(dc, 8) < receipt.Width ||
                GetDeviceCaps(dc, 10) < receipt.Height)
                throw new InvalidOperationException(String.Format(
                    "Receipt does not fit the driver printable area. Bitmap {0}x{1} dots, printable {2}x{3} dots, DPI {4}x{5}, requested {6:F2} mm.",
                    receipt.Width, receipt.Height, GetDeviceCaps(dc, 8), GetDeviceCaps(dc, 10), dpiX, dpiY, targetHeight));
        }
    }

    private static Rectangle VerifyDrawBounds(Graphics graphics, Rectangle target, string stage)
    {
        graphics.PageUnit = GraphicsUnit.Pixel;
        RectangleF clip = graphics.VisibleClipBounds;
        Console.WriteLine("{0}: target {1}; visible GDI+ clip {2}", stage, target, clip);
        if (!clip.Contains(target))
            throw new InvalidOperationException(String.Format("Receipt extends beyond the visible GDI+ clipping bounds. Target {0}; clip {1}.", target, clip));
        return target;
    }


    // GDI custom page height is specified in hundredths of an inch, but
    // drivers may round down to whole printer dots. Preserve the bitmap and
    // negotiate the smallest supported taller page, never crop or rescale.
    public static int AdditionalPageHeightUnits(int bitmapHeight, int printableHeight, float clipBottom)
    {
        if (bitmapHeight <= 0 || printableHeight <= 0 || Single.IsNaN(clipBottom) ||
            Single.IsInfinity(clipBottom) || clipBottom <= 0)
            throw new InvalidOperationException("Invalid printable vertical area.");
        int usable = (int)Math.Min(printableHeight, Math.Floor(clipBottom));
        if (usable >= bitmapHeight) return 0;
        return Math.Max(1, (int)Math.Ceiling((bitmapHeight - usable + 1) * 100.0 / 203));
    }

    private static int MeasureOfficialHeightAdjustment(IntPtr dc, Bitmap receipt, double targetHeight)
    {
        int dpiX = GetDeviceCaps(dc, 88), dpiY = GetDeviceCaps(dc, 90);
        int printableWidth = GetDeviceCaps(dc, 8), printableHeight = GetDeviceCaps(dc, 10);
        using (var graphics = Graphics.FromHdc(dc))
        {
            graphics.PageUnit = GraphicsUnit.Pixel;
            RectangleF clip = graphics.VisibleClipBounds;
            var target = new Rectangle((printableWidth - receipt.Width) / 2, 0, receipt.Width, receipt.Height);
            string dimensions = String.Format("Bitmap {0}x{1} dots; printable {2}x{3} dots; DPI {4}x{5}; clip {6}; requested {7:F2} mm.",
                receipt.Width, receipt.Height, printableWidth, printableHeight, dpiX, dpiY, clip, targetHeight);
            Console.WriteLine("Official preflight: " + dimensions);
            if (dpiX != 203 || dpiY != 203 || printableWidth < receipt.Width ||
                clip.Left > target.Left || clip.Top > target.Top || clip.Right < target.Right)
                throw new InvalidOperationException("Receipt cannot fit native-width 203 DPI printable area. " + dimensions);
            int additional = AdditionalPageHeightUnits(receipt.Height, printableHeight, clip.Bottom);
            if (additional > 0)
                Console.WriteLine("Requesting additional page height: {0:F2} mm.", additional * 0.254);
            return additional;
        }
    }

    // Keep the supplied official artwork and its proportions. Rasterize once at the
    // actual printer resolution, then strengthen only the fine tagline area.
    private static Bitmap RenderThermalLogo(Image logo, int width)
    {
        int height=Math.Max(1,(int)Math.Round(width*(double)logo.Height/logo.Width));
        var result=CreateReceiptBitmap(width,height);
        using(var g=Graphics.FromImage(result)){
            g.Clear(Color.White);
            g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
            g.DrawImage(logo,new Rectangle(0,0,width,height),0,0,logo.Width,logo.Height,GraphicsUnit.Pixel);
        }
        var ink=new bool[width,height];
        int taglineStart=(int)Math.Floor(height*0.84);
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            Color c=result.GetPixel(x,y);
            int gray=(299*c.R+587*c.G+114*c.B)/1000;
            ink[x,y]=gray<=(y>=taglineStart?200:155);
        }
        for(int y=0;y<height;y++)for(int x=0;x<width;x++){
            bool black=ink[x,y];
            // At most one additional native dot to the right/below existing
            // tagline ink; no synthetic text, rebranding, or changed logo asset.
            if(y>=taglineStart){
                black=black||(x>0&&ink[x-1,y])||(y>taglineStart&&ink[x,y-1]);
            }
            result.SetPixel(x,y,black?Color.Black:Color.White);
        }
        return result;
    }

    // Image-only test entry point: never creates a PrintDocument.
    public static void RenderThermalLogoPreview(string logoPath,string output){
        using(var source=Image.FromFile(logoPath))
        using(var bitmap=RenderThermalLogo(source,264))
            bitmap.Save(output,System.Drawing.Imaging.ImageFormat.Png);
    }

    private static Bitmap RenderMasterReceipt(string logoPath,string[] details,string copyLabel,bool physicalPrint)
    {
        const int width=352;
        bool fnb=details.Length>0 && details[0]=="@FNB2";
        bool masterV1=details.Length>0 && details[0]=="@MASTER-V1";
        // Owner-supplied Dapur Baturaden logo; trimmed to actual ink and rasterized at native size.
        using(var dapurBytes=fnb?new System.IO.MemoryStream(Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAQgAAAB0CAMAAABOv1zDAAAABlBMVEX///8AAABVwtN+AAAD/0lEQVR42u2b27bbIAxE0f//dFe7EluXkcBpHBnQvNQHMIw25mKctpYseinbx0Mw7E6ChLLdPIJD25kEGWU7KhBPA7EZiSNoAGIjHjZskJJt8rccAIkzIdvnb0HQviDggIA8sp2mcmjsItvq7SCGle21QBSIAlEgCkS6ikOB+JBEts+nkMh2+RQS2R5/iYIBaXtisCSavMh29/VQu9kYxMeVPlHdZxznhvdMOW66w/2VpWeG+I75SAwN+GurxcjQeaD6wV1bOKddU/qxXQEx8eLaj05lBUXn3mR0O1oyMIkXanq4mPPBRz54cNq8HBpeHgMKqJDJmY+DH0vIwS+THcd3SZCT3C+RHcU3UbQREjJ7zm11j0SjLgl9z3pvo2IJ8Vjw9DlfLS6gsG8LeI5E6cvoFVgvvsFiU+s1MqIY34/D6j8M6MyBbFRkO/0FCO9ggU8Oi4NgawHeUK+7WjggLAqJYXUSct/AwjUY1gZhdpJsqYy2mcsJv18Qzsg2m0ECoci2+hQS2UbTSNBq5zDfQZHtMZnEVv9dI0YRfv1cUgGKrRT9Rj/b2y8xuJuorVAEm6itSMh4t0URb6O2QeEEvBuKKNyNSPQj3QTFYITrgyiVSqVSqVQqlfZQtLFHv38Tfx7XoAhsRCdDH+Ll/MzsNRGGpNJ4pjgYaeCHGzLhLNxUTYoIRoqytFN0eMVyz2ZBE8arDulM0/555aAyDEJEbTrjKOKAaD6Is6P+/dtvIuo0GNJhXIJhtVs0piT3OALCkEAgnBMJ2MvaIgIB7wT9zu4gUbscLWdlsrkbQMhJ4n9AgF/0mhrB8+6CaN8CoTn4IDrT0p0g+DAPQNANIJTZz0GY+5oxay7FXHk0Ty4IknWbLDgNsTJwbUPrHgxoBASaWsZAmAnSrCSoAswITayDILRZE/jtIJp6Is4n1QdhuvC9gHdcOt/19cBy9kaDQwOuGeSZk4+wXTIpBqGNAc+uS3eyRA18AMLsR/w4gl0SZ6ij1wtKGwMh04ZAYHsGhOo/vEL7myd3kyQMQBC2mA9CxeTudj4F0caa4CGNgCBZJQCBbgJXJjZtHAwOUj3pVEuYC5gGwbAh7N/eadkets3SIvLklbCpp1OnsG7CKeneJxNEUVSVjYinGeSsImWANcKfRa+fWX2oHRsQgQbOUpZ21AQH0QsJdYV64kqlUqlUKpVKpVKpNJ3+vg8e10fK+zWWHZuuLnGa9z46JTqoNE2CnSKZ93maGBp84ZcH+s2cPwhw8oZpBY8+9KEvAkEWxMTPg5gjEBMI4igTH/POJfDxoQOCBU+mkjVAeIE5XwhR2BODUIvFkXgGpj9Z6cmSnxnPDMJ+oZEfrdwja4qquEN/ABSpD0lVRcsjAAAAAElFTkSuQmCC")):null)
        using(var logo=fnb?Image.FromStream(dapurBytes):Image.FromFile(logoPath))
        using(var thermalLogo=RenderThermalLogo(logo,264))
        using(var idItalic=new Font("Courier New",7.0f,FontStyle.Bold|FontStyle.Italic))
        using(var pairDetail=new Font("Arial",6.4f,FontStyle.Bold))
        using(var pairDetailTight=new Font("Arial",5.8f,FontStyle.Bold))
        using(var pairLabel=new Font("Arial",6.6f,FontStyle.Bold))
        using(var roomLarge=new Font("Arial",20f,FontStyle.Bold))
        using(var timeLarge=new Font("Arial",14f,FontStyle.Bold))
        using(var oldValue=new Font("Arial",10f,FontStyle.Bold))
        using(var longDuration=new Font("Arial",11f,FontStyle.Bold))
        using(var regular=new Font("Arial",7.6f))
        using(var bold=new Font("Arial",7.6f,FontStyle.Bold))
        using(var headline=new Font("Arial",9.5f,FontStyle.Bold))
        using(var codeFont=new Font("Courier New",8.2f,FontStyle.Bold))
        using(var issuedFont=new Font("Arial",7.0f))
        using(var amount=new Font("Arial",16f,FontStyle.Bold))
        using(var small=new Font("Arial",7.4f))
        using(var dateCompact=new Font("Arial",fnb?7.0f:6.4f))
        using(var dateTight=new Font("Arial",5.8f)) using(var fnbAddress=new Font("Arial",6.4f))
        using(var italic=new Font("Arial",7.5f,FontStyle.Italic))
        using(var emph=new Font("Arial",7.2f,FontStyle.Italic|FontStyle.Bold))
        using(var fnbTable=new Font("Arial",7.6f))
        using(var fnbHead=new Font("Arial",7.6f,FontStyle.Bold))
        using(var fnbLeft=(StringFormat)StringFormat.GenericTypographic.Clone())
        using(var fnbCenter=(StringFormat)StringFormat.GenericTypographic.Clone())
        using(var fnbRight=(StringFormat)StringFormat.GenericTypographic.Clone())
        using(var mb=CreateReceiptBitmap(1,1))
        using(var measure=Graphics.FromImage(mb))
        using(var centered=new StringFormat{Alignment=StringAlignment.Center})
        using(var right=new StringFormat{Alignment=StringAlignment.Far})
        using(var words=(StringFormat)StringFormat.GenericTypographic.Clone())
        {
            words.FormatFlags|=StringFormatFlags.MeasureTrailingSpaces;
            fnbCenter.Alignment=StringAlignment.Center; fnbRight.Alignment=StringAlignment.Far;
            var paint=new List<Action<Graphics>>();
            float y=6;
            paint.Add(g=>g.DrawImageUnscaled(thermalLogo,(width-thermalLogo.Width)/2,6)); if(fnb){ int lineY=6+thermalLogo.Height-5; int logoLeft=(width-thermalLogo.Width)/2; paint.Add(g=>{g.FillRectangle(Brushes.Black,logoLeft+3,lineY,width/2-52-logoLeft-3,3);g.FillRectangle(Brushes.Black,width/2+52,lineY,width/2-52-logoLeft-3,3);}); }
            y+=thermalLogo.Height+3;
            Action<string,Font,StringFormat> line=(value,font,format)=>{
                float h=(float)Math.Ceiling(measure.MeasureString(value,font,width-12,format).Height)+1;
                var area=new RectangleF(6,y,width-12,h);
                paint.Add(g=>g.DrawString(value,font,Brushes.Black,area,format));y+=masterV1?h-2:h;
            };
            Action separator=()=>{
                int sy=(int)Math.Ceiling(y)+1;
                if(masterV1){paint.Add(g=>{for(int sx=6;sx<width-6;sx+=12)g.FillRectangle(Brushes.Black,sx,sy,Math.Min(8,width-6-sx),2);});y+=5;}else{paint.Add(g=>g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?4:1));y+=fnb?7:5;}
            };
            Action<string,string> row=(label,value)=>{
                // Allocate both columns from the measured, unwrapped text.
                // Keep the full-size label when it fits; allow genuine long names
                // and charge labels to wrap, rather than clipping either column.
                float available=width-18, leftWidth=158;
                Font labelFont=regular;
                float labelNeed=(float)Math.Ceiling(measure.MeasureString(label,labelFont).Width)+2;
                float valueNeed=(float)Math.Ceiling(measure.MeasureString(value,bold).Width)+2;
                if(labelNeed+valueNeed>available && (label=="Payment Status"||label=="Metode Bayar"||label=="Tamu Tambahan")){
                    labelFont=small;
                    labelNeed=(float)Math.Ceiling(measure.MeasureString(label,labelFont).Width)+2;
                }
                if(labelNeed+valueNeed<=available)
                    leftWidth=Math.Max(labelNeed,Math.Min(leftWidth,available-valueNeed));
                else if(label=="Tamu Tambahan" && valueNeed<available-196) leftWidth=196;
                float rightWidth=available-leftWidth;
                float h=(float)Math.Ceiling(Math.Max(measure.MeasureString(label,labelFont,(int)leftWidth).Height,
                    measure.MeasureString(value,bold,(int)rightWidth,right).Height))+1;
                var l=new RectangleF(6,y,leftWidth,h);var r=new RectangleF(12+leftWidth,y,rightWidth,h);
                Font drawLabel=labelFont;
                paint.Add(g=>{g.DrawString(label,drawLabel,Brushes.Black,l);g.DrawString(value,bold,Brushes.Black,r,right);});y+=masterV1?h-2:h;
            };
            Action<string,string,string,string> timePair=(label1,value1,label2,value2)=>{
                float cellWidth=width/2f-10, x1=6, x2=width/2f+4;
                string[] v1=value1.EndsWith(" WIB")?new[]{value1.Substring(0,value1.Length-10),value1.Substring(value1.Length-9)}:new[]{value1,""};
                string[] v2=value2.EndsWith(" WIB")?new[]{value2.Substring(0,value2.Length-10),value2.Substring(value2.Length-9)}:new[]{value2,""};
                // Walk-in only: the room number occupies the left time cell.
                // The right Check-out date/time retains the existing measured rows.
                bool roomCell=!fnb && label1=="No. Kamar";
                string[] left={label1,roomCell?"":v1[0],roomCell?value1:v1[1]},rightText={label2,v2[0],v2[1]};
                for(int r=0;r<3;r++){
                    Font f=r==0?bold:r==1?dateCompact:headline;
                    if(r==1 && (measure.MeasureString(left[r],f).Width>cellWidth || measure.MeasureString(rightText[r],f).Width>cellWidth)) f=dateTight;
                    Font leftFont=roomCell && r==2?amount:f;
                    float h=(float)Math.Ceiling(Math.Max(measure.MeasureString(left[r],leftFont,(int)cellWidth,centered).Height,
                        measure.MeasureString(rightText[r],f,(int)cellWidth,centered).Height))+1;
                    var rect1=new RectangleF(x1,y,cellWidth,h);var rect2=new RectangleF(x2,y,cellWidth,h);
                    string t1=left[r],t2=rightText[r];Font font=f;
                    paint.Add(g=>{g.DrawString(t1,leftFont,Brushes.Black,rect1,centered);g.DrawString(t2,font,Brushes.Black,rect2,centered);});
                    y+=h;
                }
                separator();
            };
            Action<string,string> term=(prefix,important)=>{
                float cursor=6,lineHeight=(float)Math.Ceiling(italic.GetHeight(measure))+2;
                foreach(var part in new[]{new KeyValuePair<string,Font>(prefix,italic),new KeyValuePair<string,Font>(important,emph)}){
                    foreach(string word in part.Key.Split(new[]{' '},StringSplitOptions.RemoveEmptyEntries)){
                        string value=word+" ";Font font=part.Value;
                        float w=measure.MeasureString(value,font,1000,words).Width;
                        if(cursor+w>width-6&&cursor>6){cursor=6;y+=lineHeight;}
                        float tx=cursor,ty=y;
                        paint.Add(g=>g.DrawString(value,font,Brushes.Black,new PointF(tx,ty),words));cursor+=w;
                    }
                }
                y+=lineHeight;
            };
            if(masterV1)line("Jl. Baturaden Raya No. 25 Bandung",fnbAddress,centered); else if(!fnb)line("Jl. Baturaden Raya No. 25",small,centered); else line("Jl. Baturaden Raya No. 25 Bandung",fnbAddress,centered);
            if(!physicalPrint)line("PRATINJAU - BELUM DICETAK",small,centered);
            if(!String.IsNullOrEmpty(copyLabel))line(copyLabel,bold,centered);
            if(!fnb && !masterV1)separator();
            for(int i=1;i<details.Length;i++){
                string[] fields=details[i].Split('\t');
                string kind=fields[0],value=fields.Length>1?fields[1]:"";
                switch(kind){
                    case "X": {
                        if((!fnb && !masterV1) || fields.Length!=2)throw new InvalidOperationException("Boxed title invalid.");
                        float xh=(float)Math.Ceiling(measure.MeasureString(value,headline,width-24,centered).Height)+10;
                        var xr=new RectangleF(6,y+1,width-13,xh);
                        var xt=new RectangleF(12,y+5,width-24,xh-3);
                        string xval=value;
                        paint.Add(g=>{int fx=(int)Math.Round(xr.X),fy=(int)Math.Round(xr.Y),fw=(int)Math.Round(xr.Width),fh=(int)Math.Round(xr.Height);g.FillRectangle(Brushes.Black,fx,fy,fw,4);g.FillRectangle(Brushes.Black,fx,fy+fh-4,fw,4);g.FillRectangle(Brushes.Black,fx,fy,2,fh);g.FillRectangle(Brushes.Black,fx+fw-2,fy,2,fh);g.DrawString(xval,headline,Brushes.Black,xt,centered);});
                        y+=xh+6;break;
                    }
                    case "V": {
                        if((!fnb && !masterV1) || fields.Length!=3)throw new InvalidOperationException("Date/time row invalid.");
                        string dval=fields[1], tval=fields[2];
                        float tw=(float)Math.Ceiling(measure.MeasureString(tval,dateCompact).Width)+4; float dateWidth=width-12-tw-8; float vh=(float)Math.Ceiling(Math.Max(measure.MeasureString(dval,dateCompact,(int)dateWidth).Height,measure.MeasureString(tval,dateCompact,(int)tw,right).Height))+3;
                        
                        
                        var vd=new RectangleF(6,y,dateWidth,vh); var vt=new RectangleF(width-6-tw,y,tw,vh);
                        paint.Add(g=>{g.DrawString(dval,dateCompact,Brushes.Black,vd);g.DrawString(tval,dateCompact,Brushes.Black,vt,right);});
                        y+=vh;break;
                    }
                    case "J": {
                        if(!fnb || (fields.Length!=4 && fields.Length!=6))throw new InvalidOperationException("F&B table row invalid.");
                        bool jhead=fields[1]=="No.";
                        Font jf=jhead?fnbHead:fnbTable;
                        float[] jw=fields.Length==4?new float[]{38,248,54}:new float[]{38,120,36,73,73};
                        string[] jtext=new string[jw.Length]; RectangleF[] jr=new RectangleF[jw.Length]; StringFormat[] jfms=new StringFormat[jw.Length];
                        float jh=0,jx=6;
                        for(int j=0;j<jw.Length;j++){
                          jtext[j]=fields[j+1];jfms[j]=(j==0||j==2)?fnbCenter:j==1?fnbLeft:fnbRight;
                          jh=Math.Max(jh,(float)Math.Ceiling(measure.MeasureString(jtext[j],jf,(int)jw[j]-(j==1?4:0)-(jw.Length==5&&j==3?2:0),jfms[j]).Height)+1);
                        }
                        for(int j=0;j<jw.Length;j++){float inset=j==1?4:0;float endPad=jw.Length==5&&j==3?2:0;jr[j]=new RectangleF(jx+inset,y,jw[j]-inset-endPad,jh);jx+=jw[j];}
                        paint.Add(g=>{for(int j=0;j<jr.Length;j++)g.DrawString(jtext[j],jf,Brushes.Black,jr[j],jfms[j]);});
                        y+=jh;break;
                    }
                    // Q: two cells, each label/detail/value/unit/style.
                    case "Q": {
                        if(!masterV1 || fields.Length!=11)throw new InvalidOperationException("Pair data invalid.");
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
                        if(!masterV1)throw new InvalidOperationException("Master divider invalid.");
                        int sy=(int)Math.Ceiling(y)+1;
                        paint.Add(g=>g.FillRectangle(Brushes.Black,6,sy,width-12,3));y+=7;break;
                    }
                    case "Z": {
                        if(!masterV1 || fields.Length!=3)throw new InvalidOperationException("Special row invalid.");
                        string lval=fields[1],rval=fields[2];
                        Font rf=lval=="ID Transaksi"?idItalic:amount;
                        Font lf=lval=="ID Transaksi"?regular:bold;
                        float rw=(float)Math.Ceiling(measure.MeasureString(rval,rf).Width)+4;
                        float lw=width-18-rw;
                        if(lw<measure.MeasureString(lval,lf).Width+2){
                            // Unusually long historical IDs use a second line, never truncate.
                            line(lval,lf,centered);line(rval,rf,centered);
                        }else{
                            float zh=(float)Math.Ceiling(Math.Max(measure.MeasureString(lval,lf,(int)lw).Height,measure.MeasureString(rval,rf,(int)rw,right).Height))+1;
                            var zl=new RectangleF(6,y,lw,zh);var zr=new RectangleF(width-6-rw,y,rw,zh);
                            paint.Add(g=>{g.DrawString(lval,lf,Brushes.Black,zl);g.DrawString(rval,rf,Brushes.Black,zr,right);});y+=zh;
                        }
                        break;
                    }
                    case "R":if(fields.Length!=3)throw new InvalidOperationException("Master row invalid.");row(value,fields[2]);break;
                    case "S":
                        if(!masterV1 && (i==4 || (i==5 && details[4].StartsWith("H\t",StringComparison.Ordinal)) ||
                           (i+1<details.Length && details[i+1].StartsWith("F\t",StringComparison.Ordinal)))){
                            // Header and footer: two whole black dots on the native 203dpi raster.
                            int sy=(int)Math.Ceiling(y)+1;
                            paint.Add(g=>g.FillRectangle(Brushes.Black,6,sy,width-12,fnb?4:2));
                            y+=fnb?7:5;
                        }else separator();
                        break;
                    case "C":line(value,fnb?codeFont:(i==3?codeFont:i<=2?headline:bold),centered);break;
                    case "I":
                        if(!fnb || fields.Length!=4)throw new InvalidOperationException("F&B item row invalid.");
                        Font itemFont=fields[1]=="DESKRIPSI" && fields[2]=="QTY"?bold:regular;
                        float nameWidth=String.IsNullOrEmpty(fields[3])?286:190, qtyWidth=38, priceWidth=width-12-nameWidth-qtyWidth;
                        float ih=(float)Math.Ceiling(Math.Max(measure.MeasureString(fields[1],itemFont,(int)nameWidth).Height,
                          Math.Max(measure.MeasureString(fields[2],itemFont,(int)qtyWidth,centered).Height,
                          String.IsNullOrEmpty(fields[3])?0:measure.MeasureString(fields[3],itemFont,(int)priceWidth,right).Height)))+1;
                        var ni=new RectangleF(6,y,nameWidth,ih);var qi=new RectangleF(6+nameWidth,y,qtyWidth,ih);
                        var pi=new RectangleF(6+nameWidth+qtyWidth,y,priceWidth,ih);
                        string name=fields[1],qty=fields[2],price=fields[3];
                        paint.Add(g=>{g.DrawString(name,itemFont,Brushes.Black,ni);g.DrawString(qty,itemFont,Brushes.Black,qi,centered);if(price.Length>0)g.DrawString(price,itemFont,Brushes.Black,pi,right);});y+=ih;break;
                    case "H":line(value,issuedFont,centered);break;
                    case "T":line(value,bold,centered);break;
                    case "D":if(fields.Length!=5)throw new InvalidOperationException("Master time row invalid.");timePair(value,fields[2],fields[3],fields[4]);break;
                    case "A":line(value,amount,centered);break;
                    case "M":line(value,small,StringFormat.GenericDefault);break;
                    case "B":
                        float bh=(float)Math.Ceiling(measure.MeasureString(value,bold,width-16,centered).Height)+5;
                        var bar=new RectangleF(6,y,width-12,bh);var txt=new RectangleF(8,y+2,width-16,bh-2);
                        paint.Add(g=>{g.FillRectangle(Brushes.Black,bar);g.DrawString(value,bold,Brushes.White,txt,centered);});
                        y+=bh+3;break;
                    case "N":
                        // Older companion may still emit N; render only a divider.
                        separator();break;
                    case "F":
                        if(fnb){
                            line(value,bold,centered);line("Selamat Menikmati!",bold,centered);y+=6;line("Kritik & Saran:",italic,centered);line("hello@baturaden25.com",italic,centered);
                        }else{
                            line(value,bold,centered);line("Kritik & Saran:",italic,centered);
                            line("hello@baturaden25.com",italic,centered);
                        }break;
                    default:throw new InvalidOperationException("Master layout token invalid.");
                }
            }
            using(var rendered=CreateReceiptBitmap(width,(int)Math.Ceiling(y)+8)){
                using(var graphics=Graphics.FromImage(rendered)){
                    graphics.Clear(Color.White);
                    graphics.TextRenderingHint=System.Drawing.Text.TextRenderingHint.SingleBitPerPixelGridFit;
                    foreach(var draw in paint)draw(graphics);
                }
                // Preserve the calibrated trial: 2 top / 24 bottom native dots.
                // Physical feed/tear-off adds space outside the bitmap. Owner's
                // measured 15mm bottom with 48 dots predicts ~12mm with 24.
                // Do not subtract more until both physical margins are measured.
                return TrimVerticalWhitespace(rendered,24);
            }
        }
    }

    // Test-only bitmap output: does not instantiate PrintDocument or access a printer.
    public static void RenderMasterPreviewImage(string logoPath,string output,string[] details){
        using(var image=RenderMasterReceipt(logoPath,details,"",false))
            image.Save(output,System.Drawing.Imaging.ImageFormat.Png);
    }

    // Image-only verification of the exact physical layout (including copy
    // label when provided), with no PrintDocument or printer access.
    public static void RenderMasterPhysicalLayoutImage(string logoPath,string output,string[] details,string copyLabel){
        using(var image=RenderMasterReceipt(logoPath,details,copyLabel,true))
            image.Save(output,System.Drawing.Imaging.ImageFormat.Png);
    }

    private static Bitmap RenderReceipt(string logoPath, string[] details, string copyLabel, bool officialPreview, bool physicalPrint)
    {
        if (officialPreview && details.Length>0 && (details[0]=="@MASTER1" || details[0]=="@MASTER-V1" || details[0]=="@FNB2"))
            return RenderMasterReceipt(logoPath,details,copyLabel,physicalPrint);
        const int width = 352;
        using (var logo = Image.FromFile(logoPath))
        using (var regular = new Font("Arial", 8.5f))
        using (var bold = new Font("Arial", 9, FontStyle.Bold))
        using (var measureBitmap = CreateReceiptBitmap(1, 1))
        using (var measure = Graphics.FromImage(measureBitmap))
        using (var centered = new StringFormat { Alignment = StringAlignment.Center })
        {
            var paint = new List<Action<Graphics>>();
            float y = 8;
            float logoWidth = 272;
            float logoHeight = logoWidth * logo.Height / logo.Width;
            float logoTop = y;
            paint.Add(g => g.DrawImage(logo, (width - logoWidth) / 2, logoTop, logoWidth, logoHeight));
            y += logoHeight + 6;

            Action<string, Font, StringFormat> line = (value, font, format) =>
            {
                SizeF size = measure.MeasureString(value, font, width - 16, format);
                var area = new RectangleF(8, y, width - 16, (float)Math.Ceiling(size.Height) + 2);
                paint.Add(g => g.DrawString(value, font, Brushes.Black, area, format));
                y += area.Height;
            };
            Action separator = () =>
            {
                float ruleY = y + 4;
                paint.Add(g => g.DrawLine(Pens.Black, 8, ruleY, width - 8, ruleY));
                y += 10;
            };
            line(physicalPrint ? "BUKTI PEMBAYARAN" : officialPreview ? "PRATINJAU - BELUM DICETAK" : "DEMO - STRUK UJI", bold, centered);
            if (!String.IsNullOrEmpty(copyLabel)) line(copyLabel, bold, centered);
            separator();
            if (officialPreview)
            {
                foreach (string detail in details)
                    line(detail, regular, StringFormat.GenericDefault);
            }
            else
            {
                line(details[0], regular, StringFormat.GenericDefault);
                line(details[1], bold, StringFormat.GenericDefault);
                line(details[2], regular, StringFormat.GenericDefault);
                line(details[3], regular, StringFormat.GenericDefault);
                line(details[4], regular, StringFormat.GenericDefault);
                separator();
                line("RINCIAN PEMBAYARAN", bold, StringFormat.GenericDefault);
                line(details[5], regular, StringFormat.GenericDefault);
                line(details[6], bold, StringFormat.GenericDefault);
                line(details[7], regular, StringFormat.GenericDefault);
                line(details[8], bold, StringFormat.GenericDefault);
            }
            separator();
            if (officialPreview)
            {
                // Contact identity only; demo baseline and all physical margins/feed stay unchanged.
                line("Jl. Baturaden Raya No. 25, Ciwastra", regular, centered);
                line("Kota Bandung", regular, centered);
                line("Reservasi & Informasi (24 Jam)", regular, centered);
                line("WhatsApp: 0811669805", regular, centered);
                line("Kritik & Saran:", regular, centered);
                line("hello@baturaden25.com", regular, centered);
                separator();
            }
            line("Terima kasih atas kunjungan", regular, centered);
            line(physicalPrint ? "AKHIR STRUK" : officialPreview ? "AKHIR PRATINJAU" : "AKHIR DEMO", bold, centered);
            using (var rendered = CreateReceiptBitmap(width, (int)Math.Ceiling(y) + 8))
            {
                using (var graphics = Graphics.FromImage(rendered))
                {
                    graphics.Clear(Color.White);
                    graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.SingleBitPerPixelGridFit;
                    foreach (var draw in paint) draw(graphics);
                }
                return TrimVerticalWhitespace(rendered);
            }
        }
    }

    private static Bitmap TrimVerticalWhitespace(Bitmap rendered, int bottomPadding = 48)
    {
        const int topPadding = 2;
        // Demo baseline retains 48 dots; master uses 24 dots for the Owner trial.
        // Job 11 clipped at 12 dots, so never reduce below 24.
        int first = rendered.Height;
        int last = -1;
        for (int y = 0; y < rendered.Height; y++)
        {
            for (int x = 0; x < rendered.Width; x++)
            {
                if (rendered.GetPixel(x, y).ToArgb() == Color.White.ToArgb()) continue;
                first = Math.Min(first, y);
                last = y;
                break;
            }
        }
        if (last < 0) throw new InvalidOperationException("Receipt rendered blank.");

        int inkHeight = last - first + 1;
        Console.WriteLine("Original blank rows above/below ink: {0}/{1}; optimized: {2}/{3} pixels",
            first, rendered.Height - last - 1, topPadding, bottomPadding);
        var trimmed = CreateReceiptBitmap(rendered.Width, inkHeight + topPadding + bottomPadding);
        using (var graphics = Graphics.FromImage(trimmed))
        {
            graphics.Clear(Color.White);
            graphics.DrawImageUnscaled(rendered, 0, topPadding - first);
            // The copy includes the original blank rows where present.
        }
        return trimmed;
    }

    private static Bitmap CreateReceiptBitmap(int width, int height)
    {
        var bitmap = new Bitmap(width, height);
        bitmap.SetResolution(203, 203);
        return bitmap;
    }

    public static void Run(bool printOnce, bool previewOnly, string logoPath, string previewPath, string[] details,
        string copyLabel, Guid requestId)
    {
        RunCore(printOnce, previewOnly, logoPath, previewPath, details, copyLabel, requestId, false);
    }

    public static void RunOfficialPreview(string logoPath, string previewPath, string[] details, string copyLabel)
    {
        RunCore(false, true, logoPath, previewPath, details, copyLabel, Guid.Empty, true);
    }

    public static void RunOfficialPrintPreflight(string logoPath, string[] details, string copyLabel)
    {
        RunCore(false, true, logoPath, null, details, copyLabel, Guid.Empty, true, true);
    }

    public static void RunOfficialPrint(string logoPath, string[] details, string copyLabel, Guid requestId)
    {
        if (requestId == Guid.Empty) throw new InvalidOperationException("Print request ID is required.");
        RunCore(true, false, logoPath, null, details, copyLabel, requestId, true);
    }

    private static void RunCore(bool printOnce, bool previewOnly, string logoPath, string previewPath,
        string[] details, string copyLabel, Guid requestId, bool officialPreview, bool physicalLayout = false)
    {
        if (previewOnly && printOnce)
            throw new InvalidOperationException("Preview Only: physical GDI submission is disabled.");
        if (officialPreview && String.IsNullOrEmpty(logoPath))
            throw new InvalidOperationException("Official POS58 requires the full receipt logo asset.");

        using (Bitmap receipt = String.IsNullOrEmpty(logoPath) ? null : RenderReceipt(logoPath, details, copyLabel, officialPreview, officialPreview && (printOnce || physicalLayout)))
        using (var document = new PrintDocument())
        {
            int height = receipt == null ? 138 : (int)Math.Ceiling(receipt.Height * 100.0 / 203);
            double targetHeight = height * 0.254;
            if (receipt != null)
            {
                Console.WriteLine("Rendered layout: {0} x {1} pixels at 203 dpi; requested height {2:F2} mm",
                    receipt.Width, receipt.Height, targetHeight);
                if (!String.IsNullOrEmpty(previewPath))
                    receipt.Save(previewPath, System.Drawing.Imaging.ImageFormat.Png);
            }
            document.DocumentName = officialPreview && printOnce ? "B25 STRUK RESMI GDI" :
                receipt == null ? "POS58 DEMO GDI 58 x 35 mm" : "POS58 DEMO GDI Struk Lengkap";
            if (requestId != Guid.Empty) document.DocumentName += " " + requestId.ToString("D");
            document.PrinterSettings.PrinterName = Queue;
            if (!document.PrinterSettings.IsValid)
                throw new InvalidOperationException("Printer queue is unavailable.");
            document.PrinterSettings.Copies = 1;
            document.DefaultPageSettings.Landscape = false;
            document.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0);

            // Only official receipt layouts negotiate height; the proven demo
            // baseline is unchanged. Limit extra feed to about 3 mm.
            const int maxExtraHeight = 12;
            int initialHeight = height;
            for (;;)
            {
                document.DefaultPageSettings.PaperSize = new PaperSize("DEMO 58 mm", 228, height);
                targetHeight = height * 0.254;
                int extra = 0;
                IntPtr mode = document.PrinterSettings.GetHdevmode(document.DefaultPageSettings);
                try
                {
                    IntPtr pointer = GlobalLock(mode);
                    if (pointer == IntPtr.Zero) throw new Win32Exception();
                    try
                    {
                        IntPtr dc = CreateDC("WINSPOOL", Queue, null, pointer);
                        if (dc == IntPtr.Zero) throw new Win32Exception();
                        try
                        {
                            if (officialPreview && receipt != null)
                            {
                                VerifyMedia(dc, "Preflight", targetHeight, null);
                                extra = MeasureOfficialHeightAdjustment(dc, receipt, targetHeight);
                            }
                            if (extra == 0)
                            {
                                VerifyMedia(dc, "Preflight", targetHeight, receipt);
                                if (receipt != null)
                                {
                                    var target = new Rectangle((GetDeviceCaps(dc, 8) - receipt.Width) / 2, 0,
                                        receipt.Width, receipt.Height);
                                    using (var graphics = Graphics.FromHdc(dc))
                                        VerifyDrawBounds(graphics, target, "Preflight");
                                }
                            }
                            else if (extra > maxExtraHeight - (height - initialHeight))
                                throw new InvalidOperationException(String.Format(
                                    "Driver cannot fit receipt within bounded extra page height. Bitmap {0}x{1} dots; printable {2}x{3} dots; requested {4:F2} mm; further adjustment {5:F2} mm.",
                                    receipt.Width, receipt.Height, GetDeviceCaps(dc, 8), GetDeviceCaps(dc, 10), targetHeight, extra * 0.254));
                        }
                        finally { DeleteDC(dc); }
                    }
                    finally { GlobalUnlock(mode); }
                }
                finally { GlobalFree(mode); }
                if (extra == 0) break;
                height += extra;
            }

            if (!printOnce) return;

            document.PrintController = new StandardPrintController();
            document.PrintPage += delegate(object sender, PrintPageEventArgs page)
            {
                IntPtr dc = page.Graphics.GetHdc();
                int printableWidth;
                try
                {
                    VerifyMedia(dc, "PrintPage", targetHeight, receipt);
                    printableWidth = GetDeviceCaps(dc, 8);
                }
                finally { page.Graphics.ReleaseHdc(dc); }
                if (receipt != null)
                {
                    var target = VerifyDrawBounds(page.Graphics,
                        new Rectangle((printableWidth - receipt.Width) / 2, 0, receipt.Width, receipt.Height), "PrintPage");
                    page.Graphics.DrawImage(receipt, target,
                        0, 0, receipt.Width, receipt.Height, GraphicsUnit.Pixel);
                }
                else
                {
                    page.Graphics.PageUnit = GraphicsUnit.Millimeter;
                    using (var font = new Font("Arial", 9))
                    {
                        page.Graphics.DrawString("DEMO - BATURADEN 25", font, Brushes.Black, 2, 2);
                        page.Graphics.DrawString("UJI FEED - AKHIR", font, Brushes.Black, 2, 7);
                    }
                }
                page.HasMorePages = false;
            };
            document.Print();
        }
    }
}
'@
}

if ($OfficialPrintPreflight -and ($OfficialPreview -or $OfficialPrint -or $PrintOnce -or $FullReceipt -or $PreviewPath)) {
    throw 'Official physical preflight cannot be combined with other render modes.'
}
if ($OfficialPreview -and $OfficialPrint) { throw 'Mode pratinjau dan mode cetak resmi saling eksklusif.' }
if ($OfficialPreview -and $PrintOnce) { throw 'Preview Only: physical GDI submission is disabled.' }
if ($OfficialPrint -and (-not $PrintOnce -or $PreviewOnly)) {
    throw 'Cetak resmi memerlukan otorisasi paket terpisah dan mode PrintOnce.'
}
if ($OfficialPrintPreflight) {
    $printer = Get-Printer -Name 'POS-58 (1)' -ErrorAction Stop
    if ($printer.DriverName -ne 'POS-58 11.3.0.1' -or $printer.PortName -ne 'USB002' -or $printer.PrinterStatus -ne 'Normal') {
        throw ('Printer tidak sesuai: driver=' + $printer.DriverName + '; port=' + $printer.PortName + '; status=' + $printer.PrinterStatus)
    }
}
if ($PrintOnce) {
    if ($PreviewOnly) { throw 'Preview Only: physical GDI submission is disabled.' }
    $printer = Get-Printer -Name 'POS-58 (1)'
    if ($printer.DriverName -ne 'POS-58 11.3.0.1' -or $printer.PortName -ne 'USB002' -or
        $printer.PrinterStatus -ne 'Normal' -or (Get-PrintJob -PrinterName $printer.Name)) {
        throw 'Printer atau antrean tidak sesuai untuk satu uji fisik.'
    }
}
$logoPath = if ($FullReceipt -or $OfficialPreview -or $OfficialPrint -or $OfficialPrintPreflight) {
    Join-Path (Split-Path -Parent $PSScriptRoot) 'src/assets/receipt-thermal-logo-monochrome.png'
} else { '' }
if ($OfficialPrintPreflight) {
    if (-not $ReceiptLines -or ($ReceiptLines.Count -gt 48 -and -not ($ReceiptLines.Count -le 80 -and ($ReceiptLines[0] -ceq '@FNB2' -or ($ReceiptLines[0] -ceq '@MASTER1' -and $ReceiptLines[1] -ceq ('C'+[char]9+'DAPUR BATURADEN')))))) { throw 'Jumlah baris preflight tidak valid.' }
    [Pos58GdiDemo]::RunOfficialPrintPreflight($logoPath, $ReceiptLines, $CopyLabel)
    return
}
if ($OfficialPreview) {
    if (-not $ReceiptLines -or ($ReceiptLines.Count -gt 48 -and -not ($ReceiptLines.Count -le 80 -and ($ReceiptLines[0] -ceq '@FNB2' -or ($ReceiptLines[0] -ceq '@MASTER1' -and $ReceiptLines[1] -ceq ('C'+[char]9+'DAPUR BATURADEN')))))) { throw 'Jumlah baris pratinjau tidak valid.' }
    [Pos58GdiDemo]::RunOfficialPreview($logoPath, $PreviewPath, $ReceiptLines, $CopyLabel)
    return
}
if ($OfficialPrint) {
    if (-not $ReceiptLines -or ($ReceiptLines.Count -gt 48 -and -not ($ReceiptLines.Count -le 80 -and ($ReceiptLines[0] -ceq '@FNB2' -or ($ReceiptLines[0] -ceq '@MASTER1' -and $ReceiptLines[1] -ceq ('C'+[char]9+'DAPUR BATURADEN')))))) { throw 'Jumlah baris cetak resmi tidak valid.' }
    [Pos58GdiDemo]::RunOfficialPrint($logoPath, $ReceiptLines, $CopyLabel, $RequestId)
    return
}
if (-not $ReceiptLines) {
    $ReceiptLines = @(
        'Referensi: DEMO-001', 'Kamar 09 - Standard', 'Paket: 2 Jam',
        'Check-in: 04/12/2026 14:00', 'Check-out: 04/12/2026 16:00',
        'Biaya kamar: Rp 80.000', 'Total tagihan: Rp 80.000',
        'Dibayar tunai: Rp 80.000', 'Sisa tagihan: Rp 0'
    )
}
if ($ReceiptLines.Count -ne 9) { throw 'DEMO memerlukan tepat sembilan baris rincian.' }
[Pos58GdiDemo]::Run($PrintOnce.IsPresent, $PreviewOnly.IsPresent, $logoPath, $PreviewPath,
    $ReceiptLines, $CopyLabel, $RequestId)
