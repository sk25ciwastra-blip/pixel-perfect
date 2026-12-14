[CmdletBinding()]
param([switch]$PrintOnce, [switch]$PreviewOnly, [switch]$FullReceipt, [switch]$OfficialPreview, [switch]$OfficialPrint, [string]$PreviewPath,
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
                throw new InvalidOperationException("Receipt does not fit the driver printable area.");
        }
    }

    private static Rectangle VerifyDrawBounds(Graphics graphics, Rectangle target, string stage)
    {
        graphics.PageUnit = GraphicsUnit.Pixel;
        RectangleF clip = graphics.VisibleClipBounds;
        Console.WriteLine("{0}: target {1}; visible GDI+ clip {2}", stage, target, clip);
        if (!clip.Contains(target))
            throw new InvalidOperationException("Receipt extends beyond the visible GDI+ clipping bounds.");
        return target;
    }

    private static Bitmap RenderReceipt(string logoPath, string[] details, string copyLabel, bool officialPreview, bool physicalPrint)
    {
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

    private static Bitmap TrimVerticalWhitespace(Bitmap rendered)
    {
        const int topPadding = 2;
        // Job 11 clipped the footer with only 12 dots after the final ink row.
        // Job 12 passed with 48 dots plus page rounding (about 6.1 mm).
        const int bottomPadding = 48;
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

    public static void RunOfficialPrint(string logoPath, string[] details, string copyLabel, Guid requestId)
    {
        if (requestId == Guid.Empty) throw new InvalidOperationException("Print request ID is required.");
        RunCore(true, false, logoPath, null, details, copyLabel, requestId, true);
    }

    private static void RunCore(bool printOnce, bool previewOnly, string logoPath, string previewPath,
        string[] details, string copyLabel, Guid requestId, bool officialPreview)
    {
        if (previewOnly && printOnce)
            throw new InvalidOperationException("Preview Only: physical GDI submission is disabled.");
        if (officialPreview && String.IsNullOrEmpty(logoPath))
            throw new InvalidOperationException("Official POS58 requires the full receipt logo asset.");

        using (Bitmap receipt = String.IsNullOrEmpty(logoPath) ? null : RenderReceipt(logoPath, details, copyLabel, officialPreview, officialPreview && printOnce))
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
            document.DefaultPageSettings.PaperSize = new PaperSize("DEMO 58 mm", 228, height);
            document.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0);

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
                        VerifyMedia(dc, "Preflight", targetHeight, receipt);
                        if (receipt != null)
                        {
                            var target = new Rectangle((GetDeviceCaps(dc, 8) - receipt.Width) / 2, 0,
                                receipt.Width, receipt.Height);
                            using (var graphics = Graphics.FromHdc(dc))
                                VerifyDrawBounds(graphics, target, "Preflight");
                        }
                    }
                    finally { DeleteDC(dc); }
                }
                finally { GlobalUnlock(mode); }
            }
            finally { GlobalFree(mode); }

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

if ($OfficialPreview -and $OfficialPrint) { throw 'Mode pratinjau dan mode cetak resmi saling eksklusif.' }
if ($OfficialPreview -and $PrintOnce) { throw 'Preview Only: physical GDI submission is disabled.' }
if ($OfficialPrint -and (-not $PrintOnce -or $PreviewOnly)) {
    throw 'Cetak resmi memerlukan otorisasi paket terpisah dan mode PrintOnce.'
}
if ($PrintOnce) {
    if ($PreviewOnly) { throw 'Preview Only: physical GDI submission is disabled.' }
    $printer = Get-Printer -Name 'POS-58 (1)'
    if ($printer.DriverName -ne 'POS-58 11.3.0.1' -or $printer.PortName -ne 'USB002' -or
        $printer.PrinterStatus -ne 'Normal' -or (Get-PrintJob -PrinterName $printer.Name)) {
        throw 'Printer atau antrean tidak sesuai untuk satu uji fisik.'
    }
}
$logoPath = if ($FullReceipt -or $OfficialPreview -or $OfficialPrint) {
    Join-Path (Split-Path -Parent $PSScriptRoot) 'src/assets/receipt-thermal-logo-monochrome.png'
} else { '' }
if ($OfficialPreview) {
    if (-not $ReceiptLines -or $ReceiptLines.Count -gt 48) { throw 'Jumlah baris pratinjau tidak valid.' }
    [Pos58GdiDemo]::RunOfficialPreview($logoPath, $PreviewPath, $ReceiptLines, $CopyLabel)
    return
}
if ($OfficialPrint) {
    if (-not $ReceiptLines -or $ReceiptLines.Count -gt 48) { throw 'Jumlah baris cetak resmi tidak valid.' }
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
