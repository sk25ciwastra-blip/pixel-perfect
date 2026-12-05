# Pengaturan cetak struk — EPPOS PLUS POS58L (58 mm)

Diberlakukan 3 Desember 2026 untuk **Baturaden 25 Homestay**. Menggantikan rujukan printer ZJ-5810. Ini hanya menyetel hasil cetak HTML dan panduan printer Windows, **bukan aktivasi fitur struk resmi**.

## Pengaturan aplikasi
- Media fisik resmi Owner: **Blueprint Oil Resistant 57 × 40 mm** (lebar kertas **57 mm**, diameter luar roll **40 mm**). Ini ukuran gulungan, **bukan kertas halaman setinggi 40 mm**.
- Profil driver printer tetap kelas **58 mm** (ukuran nominal POS58L); lebar kertas terpasang **57 mm**. Badan dokumen browser 58 mm dan konten **48 mm terpusat**, sehingga masih memiliki jarak aman terhadap tepi roll 57 mm.
- Margin konten: 1 mm kiri/kanan **di dalam** bidang 48 mm, jadi teks efektif 46 mm.
- Logo resmi monokrom: 40 mm lebar, proporsional.
- Ukuran font nominal/status, metode pembayaran, jadwal, serta aturan `SALINAN n` dipertahankan.
- Panjang halaman cetak kini dihitung dari tinggi **setiap isi struk** setelah logo dan font dimuat; Edge diberi ukuran halaman eksplisit `@page ticket_n { size:58mm <tinggi terukur>mm; margin:0 }`. Untuk lebih dari satu struk, setiap struk mendapat halaman bernama dan tinggi tersendiri; tanpa halaman kosong tambahan yang dipaksakan. Ini tidak dapat memaksa driver Windows mengabaikan ukuran kertas tetap. Gulungan Blueprint 57 × 40 mm berarti lebar 57 mm dan **diameter luar 40 mm**, bukan tinggi halaman 40 mm.
- Ini **profil awal konservatif** untuk printer thermal kelas 58 mm, bukan klaim terukur atas kepala cetak POS58L. Ukuran final harus dibuktikan dengan printer fisik.

## Pengaturan Windows / Edge
1. Pasang driver yang sesuai dengan **EPPOS PLUS POS58L** dan sambungkan via USB atau Bluetooth yang dikenali Windows.
2. Di Windows: **Settings → Bluetooth & devices → Printers & scanners → [printer POS58L] → Printing preferences**. Pilih profil paper/roll **58 mm** (atau **57 mm** bila driver POS58L menyediakan pilihan resmi). Kertas fisiknya tetap Blueprint 57 × 40 mm. Hindari A4, Letter, 80 mm, dan mengartikan **40 mm** sebagai panjang halaman.
3. Saat mencetak dari browser Edge, pilih **POS58L** sebagai printer tujuan, **scale 100%** (Actual size), **Margins: None**, **Headers and footers: Off**. Jika ada opsi **paper size**, pilih roll 58 mm/57 mm sesuai driver, **bukan 57 × 40 mm sebagai ukuran halaman**.
4. Gunakan **Tes Printer 58 mm** dari detail transaksi ketika login sebagai Owner. Pada struk tes wajib terlihat **TEST PRINT · DEMO** dan **NOT A VALID RECEIPT**. Tes tidak menyimpan transaksi, penerimaan, atau nomor salinan.
5. Evaluasi kiri/kanan, ketajaman logo, total dan pembayaran, garis putus-putus, kertas berhenti sesudah footer, serta tidak ada text terpotong.
6. Jika terpotong, jangan langsung mengubah data pembayaran: cek ukuran paper di driver dan scale/margins browser. Jika hasil tetap terlalu kecil, kalibrasi CSS berdasarkan hasil fisik dan model/driver yang benar.
7. **Jika kertas masih keluar panjang dan kosong:** cek dahulu **Printing Preferences / Device Settings → Paper Size** pada driver POS58L. Pilih **Roll 58 mm / 57 mm, Continuous** atau opsi yang mengikuti panjang konten bila tersedia. Hindari **A4, Letter** maupun ukuran **58 mm × tinggi halaman tetap yang panjang**. Periksa opsi **Feed after print, Extra feed, Bottom margin, Page end / Cut position** bila tersedia dan kurangi hanya bagian umpan kosong (jangan mengubah tinggi footer struk). Cetak **DEMO** sekali lagi; bila masih panjang, dokumentasikan nama driver, pilihan paper size, dan foto hasil fisik sebelum menyetel CSS lebih jauh.

## Batasan
- Tidak menghidupkan `VITE_FEATURE_RECEIPT_58MM`, `VITE_FEATURE_RECEIPT_BACKEND_READY`, atau `VITE_FEATURE_RECEIPT_OWNER_APPROVED`. Fitur struk resmi tetap fail-closed sampai persetujuan dan uji fisik.
- Browser hanya meminta dialog cetak; tidak dapat menyetel driver POS58L secara permanen dari JavaScript.
- Tidak mengubah salinan resmi atau counter `request_receipt_print`, transaksi keuangan, refund, data tamu, template database, atau cetak bukti digital PDF/WhatsApp.
