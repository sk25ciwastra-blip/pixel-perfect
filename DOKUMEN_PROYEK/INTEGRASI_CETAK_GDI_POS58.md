# Integrasi cetak GDI POS-58

## Baseline perangkat

Owner mengonfirmasi Job 12 lulus secara fisik pada antrean `POS-58 (1)`, port `USB002`, driver `POS-58 11.3.0.1`. Gambar asli berukuran 352 × 612 piksel pada 203 dpi dan halaman aktual 57,81 × 76,70 mm. Renderer mempertahankan 48 baris putih setelah tinta terakhir, dengan ruang sekitar 6,1 mm setelah pembulatan halaman. Jangan mengurangi ruang ini sebelum perilaku feed dan jarak mekanis dipahami.

## Audit alur aplikasi

- `src/components/receipt-actions.tsx` memakai pengunci klik dalam satu sesi UI. `src/lib/feature-flags.ts` mewajibkan flag fitur, kesiapan backend, dan persetujuan Owner. Flag UI tidak menggantikan otorisasi server.
- `receiptPaymentIds` membaca transaksi dan pembayaran melalui klien browser dengan cakupan RLS. `prepareReceiptPrint` meminta struk per `payment_id` melalui `issue_payment_receipt` dan meminta satu kesempatan cetak melalui `request_receipt_print`. Kunci idempotensi dipertahankan pada percobaan ulang alur browser hingga rangkaian berhasil. Backend mengembalikan `print_request_id`, `print_no`, dan snapshot struk serta template.
- Renderer browser menampilkan `SALINAN n/COPY n` untuk `print_no > 1`, dengan `n = print_no - 1`. Hasil `PRINT_DIALOG_OPENED` dicatat terhadap `print_request_id` dan hanya menyatakan dialog dibuka.
- Checkout ini memiliki pemeriksaan rekonsiliasi untuk RPC, grant dan status RLS, tetapi tidak memuat definisi SQL RPC receipt. Sebelum produksi, periksa definisi dan uji di staging bahwa backend mengotorisasi aktor dan pembayaran, menegakkan satu struk per pembayaran, mengalokasikan nomor cetak secara atomik dan menyimpan hasil sesuai permintaan. Tidak ada verifikasi kebijakan LIVE pada tahap ini.

## Pendamping Windows untuk DEMO lokal

Jalankan dari direktori repositori dalam Windows PowerShell dengan profil pengguna Windows yang akan melakukan UAT. Paket DEMO berisi JSON versi tetap dengan data fiktif, dilindungi DPAPI `CurrentUser` dan terikat pada identitas terminal dan SID Windows. Generator hanya membuat fixture atau salinannya. Impor memeriksa batas ukuran, skema, terminal, ID, waktu, serta nominal sebelum memanggil renderer bundel. Tidak ada listener jaringan, handler URL, eksekusi data, atau koneksi ke backend.

```powershell
.\scripts\pos58-print-companion.ps1 -SelfTest
.\scripts\pos58-print-companion.ps1 -NewDemoPackage .\demo.pos58
.\scripts\pos58-print-companion.ps1 -PackagePath .\demo.pos58 -PreviewPath .\demo.png
.\scripts\pos58-print-companion.ps1 -NewDemoPackage .\copy.pos58 -CopyOf .\demo.pos58
.\scripts\pos58-print-companion.ps1 -PackagePath .\copy.pos58 -PreviewPath .\copy.png
```

Impor standar hanya menjalankan prapemeriksaan GDI. Untuk UAT fisik yang sudah disetujui Owner, operator meninjau gambar lalu menjalankan impor dengan `-PrintOnce` dan mengonfirmasi prompt Windows PowerShell. Jurnal lokal berada di `%LOCALAPPDATA%\Baturaden25\Pos58Demo\journal`. Reservasi atomik memblokir penggunaan kembali ID permintaan dan ordinal pembayaran. Salinan mempertahankan pembayaran dan referensi awal serta memakai ID permintaan baru dan label `SALINAN`. Jika pengiriman tidak pasti, periksa antrean dan hasil fisik. Tidak ada retry otomatis. Status `SUBMITTED_PHYSICAL_UNVERIFIED` menyatakan GDI kembali tanpa error. Nama dokumen spooler memuat ID permintaan untuk pencocokan.

DPAPI dan jurnal per profil cukup untuk UAT lokal dengan data fiktif. Keduanya tidak membuktikan otorisasi dari aplikasi web atau mencegah perubahan oleh pengguna yang menguasai profil Windows yang sama.

## DEMO web ke Windows

- Tombol **Unduh DEMO POS58** tampil untuk Owner dengan VITE_POS58_DEMO_ENABLED=true. Server juga mewajibkan POS58_DEMO_ENABLED=true, origin tepat sesuai POS58_DEMO_ORIGIN, terminal terdaftar dalam POS58_DEMO_TERMINALS (dipisahkan koma), dan hasil positif dari RPC has_role untuk pengguna terautentikasi. Gunakan aplikasi lokal atau staging terisolasi.
- Simpan kunci privat RSA PKCS#8 PEM dengan eksponen 65537 dan panjang 2048–4096 bit dalam secret server POS58_DEMO_PRIVATE_KEY_PEM. Pasang hanya kunci publik pada terminal melalui file pos58-demo-public-key.json di samping skrip. Isinya objek modulus dan exponent dalam Base64 standar dari parameter publik RSA. Distribusikan file melalui instalasi yang tepercaya. Jangan mengambil kunci dari paket atau browser.
- Klik ganda **Pendamping-POS58.cmd**. Peluncur menyalin ID terminal dan membuka pemilih paket. Owner menempel ID di formulir web setelah terminal didaftarkan, lalu memilih paket .pos58 yang diunduh. Pendamping memeriksa tanda tangan RSA-SHA256, masa berlaku 30 menit, terminal dan skema sebelum menampilkan pratinjau. Tutup jendela untuk uji tanpa cetak. Tombol konfirmasi di pratinjau mengirim satu pekerjaan.
- Server menyusun snapshot DEMO termasuk referensi, nominal, dan nomor cetak. Formulir hanya mengirim ID terminal. Penerbit DEMO tidak memanggil RPC penerbitan struk resmi atau mengubah pembayaran. Generator lokal menolak membuat salinan dari paket web. Jurnal tetap mengikuti perlindungan Job 13.
- Peluncur menghormati Execution Policy Windows. Gunakan skrip bertanda tangan dan lokasi instalasi yang dilindungi untuk distribusi yang dikelola. Tahap DEMO tidak memasang asosiasi file atau handler URL.

## Tahap setelah persetujuan Owner

1. Job 13 telah lulus UAT fisik paket lokal. Uji instalasi dan ekspor paket DEMO bertanda tangan di staging sampai pratinjau. Cetak fisik berikutnya memerlukan persetujuan tersendiri.
2. Di staging, tambahkan ekspor manual paket bertanda tangan server dari snapshot dan permintaan cetak yang sudah diotorisasi. Ikat paket pada terminal terdaftar, masa berlaku pendek, dan versi skema. Verifikasi tanda tangan dengan kunci publik yang dipasang pada pendamping. Antrean, port, dan opsi GDI tetap dikendalikan dari instalasi lokal.
3. Uji penerusan status teknis dan konfirmasi fisik secara terpisah. Gunakan `print_request_id` yang sama sepanjang alur dan larang fallback otomatis ke browser bila status pengiriman lokal tidak pasti.
4. Setelah UAT staging, minta persetujuan Owner untuk pengiriman dari tombol aplikasi, pendaftaran terminal produksi, dan aktivasi struk resmi. Pertahankan metode browser sampai perpindahan produksi disetujui.
