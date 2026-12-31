# PANDUAN RESMI MEMULAI OBROLAN BARU — BATURADEN 25 HOMESTAY

**Diperbarui:** 26 November 2026 (WIB)  
**Dokumen utama:** [CHECKPOINT_UTAMA_20261126.md](CHECKPOINT_UTAMA_20261126.md)  
**GitHub:** https://github.com/sk25ciwastra-blip/pixel-perfect

## Baca berurutan

1. **[Checkpoint Utama 26 Nov](CHECKPOINT_UTAMA_20261126.md)** — sumber checkpoint terkini untuk keputusan, PR, UAT dan desain yang belum masuk kode.
2. [Alur Reservasi Satu Pintu 25 Nov](ALUR_RESERVASI_SATU_PINTU_20261125.md) — status permintaan, kartu QRIS, DP dan konversi menjadi Booking resmi.
3. [Buku Induk](01_BUKU_INDUK.md), [Aturan Bisnis](02_ATURAN_BISNIS.md), [Status Fitur](03_STATUS_FITUR.md), [Riwayat Perubahan](04_RIWAYAT_PERUBAHAN.md) — baca untuk detail dan sejarah; jangan salah menganggap paragraf bertanggal Oktober sebagai status mutakhir.
4. Dokumen spesifik modul hanya bila sedang mengerjakannya, misalnya [Poin 4 Template WA](POIN4_WHATSAPP_RELEASE_GATE_20261125.md), [No9 UAT Finance](NO9_WORK_UAT_FINANCE_20261123.md), [Transisi DEMO→LIVE](CHECKPOINT_TRANSISI_DEMO_LIVE_20261122.md).
5. **Lakukan pemeriksaan GitHub `main` terbaru sebelum bekerja.** Bila ada PR/commit lebih baru daripada checkpoint, bandingkan source dan keputusan terlebih dahulu; buat addendum, bukan menebak.

## Pesan pembuka siap tempel ke ChatGPT/Work/Codex

> Kita melanjutkan proyek **Baturaden 25 Homestay**. Sebelum bekerja, buka GitHub repo `sk25ciwastra-blip/pixel-perfect` dan baca `DOKUMEN_PROYEK/PANDUAN_MULAI_OBROLAN_BARU.md` serta `DOKUMEN_PROYEK/CHECKPOINT_UTAMA_20261126.md` dari branch `main`. Baca dokumen modul yang relevan saja. Periksa apakah ada commit/PR lebih baru. **Jangan mengulang pekerjaan atau UAT yang sudah PASS.** Bedakan keputusan desain, kode MERGED, sinkron Lovable, hasil publish, dan UAT nyata. Jangan mengubah Cloud SQL, transaksi, data UAT, hak akses, feature flag, atau publish tanpa persetujuan spesifik. Codex untuk fungsi/PR, Lovable untuk desain/UI, dan ChatGPT untuk audit, koordinasi serta eksekusi langsung sesuai akses. Laporkan **posisi terakhir dan satu pekerjaan berikutnya**; jangan membuat rencana baru yang bertentangan dengan checkpoint.

## Handoff ringkas yang wajib dijaga

- Source GitHub/Lovable terverifikasi terakhir pada merge **PR #172**, SHA `a3426fb`, tetapi Lovable sebelumnya melaporkan `out_of_credits`; **jangan asumsikan versi published/preview sudah berfungsi hanya karena source sinkron**.
- **PR #167–#172 MERGED**. Template WA Reservasi + Salin Pesan dan unduh JPG memiliki UAT Owner **PASS**. WhatsApp direct chat dari tombol Lovable **belum PASS**; gunakan cara manual. Scan QRIS HP dan konversi pembayaran resmi **belum PASS UAT baru**.
- **Gate SQL Overtime WhatsApp:** baca [POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md](POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md) sebelum perubahan Cloud. Jenis Overtime belum ada di LIVE; preflight metadata/RLS READ-ONLY sudah dilakukan. Rollback konservatif dan tes PostgreSQL 17 sintetis tersedia pada PR release gate; **tes sintetis PASS** pada run `45724403589` (migrasi/role/dua skenario rollback). **Tetap belum ada uji LIVE atau bukti restore Cloud.** Jangan pernah apply SQL/publish hanya dari persetujuan merge kode; izin Owner harus terpisah.
- **Koreksi kategori Pengaturan → Template WhatsApp (26 Nov):** empat pilihan UI yang diminta Owner: **Konfirmasi Reservasi, Pengingat Booking, Pengingat Waktu Habis, Pemberitahuan Overtime**. **WAJIB: Konfirmasi Reservasi = rincian permintaan SEBELUM pembayaran, masih MENUNGGU PEMBAYARAN, belum TRX, belum Booking, kamar belum dikunci.** Jenis teknis yang digunakan adalah `PENAWARAN_RESERVASI` (label UI baru), **BUKAN** `KONFIRMASI_BOOKING` sesudah pembayaran. Draf benar ada di [DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md](DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md). **PR #179 MERGED**, commit `be3eedd6f1437d65399e36bfca03731dba6685ac`, 16/16 CI PASS dan source Lovable tersinkron. **Ini bukan bukti versi publish/UAT browser**: Lovable `out_of_credits`, preview tidak dapat diakses oleh pemeriksa. Template ACTIVE lama tetap tidak berubah hingga Owner menyimpan versi baru; SQL penambahan kind Overtime hanya **PENDING**, tidak di-apply tanpa persetujuan terpisah. Tarif Rp50.000/jam adalah teks pemberitahuan, bukan perubahan hitungan biaya.
- **Daftar Transaksi tabel cream-gold, form Reservasi font Check-in/Pengeluaran, dan `ActionResultDialog`** masih **rancangan visual**, belum ada implementasi kode atau validasi LIVE. Jangan membongkar fitur lama hanya untuk mengikuti screenshot sketsa.
- **Addendum §6A di Checkpoint Utama: 12 revisi desain Lovable aktif dari Owner (UI-26-02 s.d. UI-26-13), semuanya BELUM REVISI.** Item `UI-26-01` (popup/tombol Aksi Cepat Penawaran) **DICABUT OWNER** dan bukan pekerjaan tertunda; nomor ID tidak digunakan ulang. Pekerjaan aktif: popup Success/Error, histori Booking, grafik & agenda Dashboard, warna tabel Transaksi, Pengaturan, Bantu Sesi Aktif, Logout, Kartu Reservasi, konfirmasi penghapusan, Check-out Dashboard, dan Form Reservasi. **Baca §6A sebelum mengerjakan desain; jangan menandai selesai dari sketsa.**
- Pusatkan pekerjaan pada **satu target** setiap kali; hanya perbaiki temuan baru. Tidak ada persetujuan GO-LIVE baru.

> **GERBANG BACKUP 26 NOVEMBER — NO-GO CLOUD:** Backup privat tanggal 25 Nov sudah lolos integritas, tetapi hanya mencakup 45 dari 51 tabel LIVE saat audit; enam tabel baru termasuk `reservation_offers` dan dua tabel `whatsapp_template_*` belum ada di arsip. Supabase Staging memiliki 33 tabel (18 kurang dari LIVE), sehingga **bukan** target restore LIVE. Tes rollback sintetis PR #181 PASS, tetapi **restore penuh dari backup LIVE belum PASS**. Baca [Release Gate Overtime](POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md) dan [Checkpoint Utama](CHECKPOINT_UTAMA_20261126.md). **Wajib backup LIVE baru + restore isolasi + izin Owner khusus sebelum SQL Overtime; jangan mengulang tes sintetis yang sudah PASS.**

> **Runner backup baru (26 Nov):** [Panduan Restore Privat PostgreSQL 18](PANDUAN_RESTORE_PRIVAT_PG18_BACKUP_TERBARU_20261126.md) dan [Snapshot 51 Tabel LIVE](B25_LIVE_CATALOG_SNAPSHOT_20261126.json) disiapkan untuk arsip **setelah** 25 Nov. Runner hanya menarget cluster PostgreSQL 18 baru di Windows `127.0.0.1`. Belum ada backup baru/restore penuh PASS. **Jangan upload arsip privat ke GitHub/CI**; SQL Overtime tetap NO-GO. Periksa status PR alat dan hasil CI sebelum menganggap siap pakai.

## Protokol anti-berputar-putar setelah setiap pekerjaan

Setelah **setiap** keputusan Owner atau PR yang di-merge:

1. Perbarui checkpoint bertanggal terbaru atau addendum pada dokumen ini sebelum mengakhiri pekerjaan. Jangan menyatakan sudah tersimpan sebelum commit ditemukan di **GitHub `main`**.
2. Catat **keputusan**, **lokasi file**, **PR dan commit**, **hasil CI**, **status sinkron Lovable**, **status publish**, **UAT browser PASS/FAIL/BLOCKED**, dan **pekerjaan berikutnya** sebagai kolom/status terpisah.
3. Tulis perubahan visual baru sebagai **DESAIN / BELUM IMPLEMENTASI** sampai source benar-benar berubah. Tulis kode berubah sebagai **MERGED / UAT BELUM** sampai Owner memeriksa browser.
4. Tidak mengulang UAT historis yang sudah PASS kecuali regresi spesifik; jangan membuat pembayaran/refund/closing baru untuk membuktikan layout.
5. Bila changelog historis konflik dengan checkpoint terbaru, buat **addendum tanggal baru yang mengacu sumber**, jangan menghapus keputusan lama atau menebak migrasi telah dijalankan.
6. **Jangan unggah backup database, data pribadi tamu, informasi rekening privat, token atau kredensial ke GitHub checkpoint.**
7. Apabila checkpoint sudah lebih tua daripada PR terkini, **perbarui dokumen dahulu** sebelum lanjut kode/desain berikutnya.

**Kalimat penting:** Obrolan ChatGPT boleh berganti; status proyek di GitHub tidak boleh ikut hilang. Arsipkan obrolan lama bila perlu, jangan jadikan penghapusan chat sebagai solusi hilangnya checkpoint.


## Addendum 14 Desember 2026 — Email aplikasi
Baca [Addendum Email dan Aktivasi](ADDENDUM_EMAIL_AKTIVASI_20261214.md). Daftar tertunda resmi hanya untuk pembukaan akses/aktivasi yang memang memerlukan Lovable; jangan masukkan pekerjaan kode atau pengujian yang masih dapat dilakukan secara mandiri.


## P0 keamanan 14 Desember 2026
Baca [Addendum P0 Security](ADDENDUM_P0_SECURITY_20261214.md) dan [manifest terbaru 63 tabel](B25_LIVE_CATALOG_SNAPSHOT_20261214.json). Patch ACL review-only; jangan jalankan SQL LIVE sebelum backup/restore dan izin khusus Owner.


## Persiapan repository Private
Baca [Addendum aset email dan private repository](ADDENDUM_PRIVATE_REPO_EMAIL_ASSETS_20261214.md). Jangan ubah visibility sebelum uji URL logo publik dan penggantian HTML eksternal selesai.


## Addendum 26 Desember — Reservasi langsung
Baca [Reservasi langsung](ADDENDUM_RESERVASI_LANGSUNG_20261226.md). Owner menyetujui penghapusan alur kartu QRIS dan konfirmasi kedua untuk Reservasi baru. SQL tambahan tetap PENDING; alur baru hanya tersedia setelah pemeriksaan backend berhasil.

## Checkpoint F&B POS58 — 27 Desember 2026 (WIB)

- Backend 0047 F&B service-ticket sudah diaktifkan pada LIVE (PR #536); tidak ada migrasi baru dalam pekerjaan aktivasi ini.
- PR #542 (main 44b884c27e2de14b6f125eae346c70bd5b170ac1) adalah layout GDI final; Owner mengonfirmasi Pendamping POS58 #542 telah terpasang di PC receptionist, dan uji cetak F&B serta Homestay berhasil.
- Sakelar server `POS58_FNB_PHYSICAL_ENABLED=true` disimpan di Lovable Cloud Secrets. Panel menyatakan perubahan preview langsung, LIVE perlu Publish. Semua kunci, pairing, origin dan sakelar Homestay tetap dipertahankan.
- Perubahan ini mengaktifkan sakelar frontend publik `VITE_POS58_FNB_PHYSICAL_ENABLED=true` dengan validasi boolean ketat. Tidak mengubah format struk, harga, pembayaran, database atau executable pendamping. Status CI dan merge mengacu pada PR aktivasi.
- Setelah merge dan sinkronisasi Lovable, Owner melakukan Publish. UAT operasional LIVE belum dilakukan: amati pada transaksi riil QRIS terverifikasi dan CASH bayar saat pengantaran (jangan membuat transaksi palsu), tiket dapur saat RECEIVED, struk pembayaran saat READY, pencatatan kas saat COMPLETE untuk COD, dan regresi cetak Homestay. Cetak otomatis bergantung pada operator PC yang melakukan transisi status, browser dan pendamping aktif; jangan mengklaim bukti fisik dari unduhan saja.
- Bila ada kegagalan, pertahankan data pembayaran dan gunakan jalur retry resmi, bukan membuat pesanan baru. Untuk menghentikan cetak fisik F&B saja, nonaktifkan kedua sakelar F&B dan Publish; jangan mengubah konfigurasi POS58 Homestay.

## Addendum 27 Desember — regresi QR tamu setelah Publish #543

- PR #543 merged `a6a43ec95a3d9acae29f2ce6cf45410b177625c3`, CI 16/16 PASS, Lovable source ready SHA sama. Owner melaporkan Publish selesai. UAT pesanan fisik LIVE masih belum PASS; Owner menemukan popup pengajuan setoran pada halaman QR dan kontrol jumlah tidak terlihat/terkunci.
- Keputusan perbaikan: halaman publik `/pesan-dapur` harus terisolasi dari provider operasional (termasuk dialog setoran, opening, dan efek global staff). Bukan penghapusan notifikasi di halaman operasional. Jumlah menu tersedia memakai dua tombol panah dengan angka, keranjang lokal dapat dipilih sebelum kode akses; pengiriman/riwayat tetap memerlukan kode sesi, dengan aturan status stok, buka/tutup, batas jumlah dan pembayaran server lama. Tidak mengubah database, HTTPS QR permanen, harga, receipt ataupun pencatatan kas.
- File perubahan: `src/routes/__root.tsx`, `src/routes/pesan-dapur.tsx`, `src/components/fnb-guest.css`, helper dan tes `fnb-guest-cart`, workflow F&B guest. Status CI/merge lihat PR hotfix; publish UI dan UAT ulang QR menunggu Owner. Tidak membuat pesanan atau mengubah data Closing untuk pengujian.

## Addendum 28 Desember — katalog F&B dan QR permanen tanpa kode manual

- PR #544 merged `15d499c6fb9923a4920812afe53e902b64d0f72f`, CI 28/28 PASS, Lovable ready. Pada LIVE Owner mengonfirmasi panah bekerja; pengaturan Terima pesanan mandiri diaktifkan atas izin Owner dan uji keranjang kamar 02 0→1→2→1→0 PASS; tidak ada order/pembayaran uji. QRIS resmi belum diunggah. Cetak otomatis real order belum UAT.
- Keputusan Owner: katalog hitam elegan, kategori terpisah, ringkasan harga dan tombol lanjut checkout menonjol, QR permanen per kamar tanpa kode manual. Risiko salinan QR: QR bukan bukti kehadiran fisik. Sesi browser acak terpisah, hanya check-in aktif, batas anti-spam lama tetap berlaku, riwayat/bukti terisolasi per token; receptionist memastikan pesanan benar sebelum menerima. Tidak mengubah QR yang dicetak, perhitungan uang, printer atau Closing.
- SQL backend baru review-only `supabase/pending/20261228_fnb_room_qr_session_REVIEW_ONLY.sql` bergantung 0047. Lanjut checkout UI mempertahankan jalur kode lama hanya sampai server mendeklarasikan kemampuan QR baru; setelah aktivasi kode manual tidak diminta. Jangan menerapkan SQL LIVE tanpa izin aktivasi khusus; staging bukan LIVE. Uji sintetis CI dan merge lihat PR; publish serta UAT LIVE menunggu Owner.


## Addendum 28 Desember — popup Order Dashboard dan ringkasan Dapur

- PR #545 merged dan UI terpublikasi; backend QR permanen 0048 aktif (Issue #546 closed, commit `1f5d677e8fb02e99f82c93a5dcba61954c9cd690`). Verifikasi backup/restore belum dapat dilakukan. Owner memberi QRIS resmi Dapur; upload/simpan LIVE berhasil dan uji radio QRIS serta tombol lanjut bayar PASS tanpa membuat pesanan/pembayaran. Jangan ulang aktivasi backend.
- Keputusan Owner: Aksi Cepat ORDER membuka popup tetap di Dashboard, mengikuti template Check-in (header gelap, paper cream, aksen emas, dua pane dan footer eksplisit Batal/Tutup). Panel Dapur Baturaden rapi dengan 4 status hitungan server, tanpa data contoh. Form memakai FnbOrders yang sama, pemilihan kamar aktif, jumlah, kalkulasi, catatan, validasi, RPC dan jalur pembayaran/cetak lama. Modal tidak ditutup selama penyimpanan/pengiriman belum pasti. Setelah simpan, tampilkan hanya pesanan yang dibuat di modal; tidak mengubah alur halaman F&B normal. Summary diinvalidasi setelah perubahan terkonfirmasi.
- Perubahan kode: `src/routes/index.tsx`, `src/components/fnb-orders.tsx`, `src/components/fnb-dashboard-order.css`. Tidak ada SQL, perubahan transaksi nyata, flag, QRIS, printer, atau Publish. Status CI/merge lihat PR terkait; publish dan UAT visual LIVE masih menunggu Owner.


## Addendum 28 Desember — KPI Dashboard okupansi dan kunjungan tamu

- Owner menyetujui penggantian footer Kamar Terisi menjadi empat bingkai jumlah kamar tidak terisi: Standard, Superior A, Superior B, Deluxe; angka contoh 4/0/2/1 bukan data LIVE. Termasuk kamar kotor/persiapan/booking yang belum occupied, bukan jaminan siap disewa. Total kamar aktif dan persentase memakai sumber status kamar yang sama.
- Owner menetapkan Tamu Baru = check-in pertama tanpa riwayat menginap sebelumnya, Tamu Lama = check-in ulang dengan riwayat aktual. Profil/Booking tanpa check-in bukan kunjungan; Extend tidak menambah kunjungan. Kunjungan ulang pada hari yang sama dihitung sebagai Tamu Lama; batas hari WIB. Total Aktivitas Sewa mempertahankan formula existing check-in + Extend.
- Data kunjungan hanya membaca kolom minimal dari RLS transaksi existing, berpaginasi dan memvalidasi jumlah; jika tidak lengkap, gagal baca, atau tidak cocok dengan jumlah check-in existing tampilkan —, bukan nol palsu. Tidak ada perubahan Cloud/SQL, izin, pembayaran, printer, atau Publish. UAT visual dan validasi angka LIVE menunggu Owner setelah merge/publish. Lihat PR untuk CI dan status merge.

- Koreksi visual Owner: pusat panel Kamar Terisi selalu menampilkan cincin persentase di kiri, angka terisi/kapasitas dan caption Jumlah kamar di kanan, sebagai satu grup terpusat. Panel Aktivitas Sewa menampilkan total dan caption tepat di tengah; footer bingkai tetap di bawah. Pertahankan pada desktop dan HP. Tidak mengubah formula atau data.


## Addendum 28 Desember — panel interaktif Dashboard dan target transaksi

- Owner menetapkan target transaksi Weekday 20, Weekend 30 berdasarkan kalender operasional yang sama dengan formulir Check-in (RPC get_operational_day_mode; override Owner/holiday tetap berlaku). Pembilang = Walk-in aktual pada hari WIB + Booking dibuat pada hari WIB (tidak dihitung lagi saat actual Check-in) + setiap Extend yang tersimpan pada hari WIB. Booking batal dan arsip demo tidak dimasukkan. Penghitungan kunjungan Tamu Baru/Tamu Lama tetap terpisah, berdasarkan actual check-in; popup tabel menggunakan data tamu terotorisasi saat dibuka, bukan data contoh. Checkout aktual jika sudah selesai; jika belum, tampilkan deadline berlabel Jadwal.
- Header Dapur/Kamar/Rincian Aktivitas disamakan ikon emas, teks foreground, garis pembatas, posisi. Aksi Cepat hanya warna teks berubah, ikon dan garis asli tetap. Diagram transaksi berada di tengah; indikator season di bawah header. Persentase dapat melampaui 100%, lingkaran maksimal penuh.
- Footer Kamar Terisi kini menampilkan tipe di atas nomor kamar yang benar-benar ready dengan jadwal aktif lengkap. Tombol membuka popup read-only sampai Booking terdekat atau belum ada Booking berikutnya, tanpa menebak batas waktu. Jadwal terlambat/malformed, check-in belum selesai, maintenance, dirty/cleaning, incomplete snapshot tidak diklaim siap. Tidak mengubah validasi Check-in/Booking atau Smart Room Allocation; nol/tidak siap tidak membuka popup. Animasi tombol menghormati reduced motion.
- Tidak ada perubahan Cloud/SQL, role, tarif, kas, printer, QRIS, atau Publish. Hasil uji sintetis fungsi serta kontrak UI lihat PR. Validasi visual LIVE dan angka aktual menunggu Owner setelah Publish.

- Koreksi Owner berikutnya: kartu ketersediaan hanya tiga grup (Standard, Superior = Superior A+B, Deluxe); label emas di atas, angka jumlah kamar tersedia berwarna putih di bawah. Nol jika jadwal lengkap dan tidak tersedia; tanda — jika jadwal belum terverifikasi. Popup Superior tetap memuat setiap nomor kamar, subtipe A/B dan batas slot; aturan ready/Booking tidak berubah. Season wordmark WEEKEND (aksen merah END) atau WEEKDAY (aksen hijau DAY) berada kanan bawah header tanpa lampu. No perubahan target, data, SQL, tarif, atau Publish.

- Polesan Owner selanjutnya: kedua cincin sama ukuran (82px desktop, responsif), posisi grup okupansi tetap tengah, grup transaksi kiri, season absolut di kanan sejajar bagian atas cincin tanpa baris tambahan. Wordmark memakai font lebih terbaca, teks dan bayangan/gradien ringan; angka tamu sama warna foreground label. Tidak mengubah data, target, popup, atau logika operasional. Uji kode lihat PR; validasi visual LIVE setelah Publish.

- Polesan Owner: wordmark season diperkecil satu tingkat (15px desktop, 11px mobile, 10px layar sangat kecil); posisi, tinggi panel dan bayangan tetap. Cincin target transaksi memakai transisi merah 0%, oranye 25%, kuning 50%, hijau kekuningan 75%, hijau 100%, hijau stabilo di atas 100%. Pada nol, track merah redup dan angka merah tanpa mengisi cincin; di atas target, cincin penuh dan angka tetap aktual. Tidak mengubah cincin okupansi, target atau data; tidak ada perubahan Cloud/SQL/Publish. Uji visual LIVE menunggu Owner setelah Publish.

- Polesan Owner berikutnya: wordmark WEEKEND/WEEKDAY kembali turun satu tingkat (13px desktop, 10px mobile, 9px layar sangat kecil) dan ditempatkan di kanan header Rincian Aktivitas Hari Ini, bukan area cincin. Grup cincin + angka transaksi kembali rata tengah seperti Kamar Terisi; padding kiri dan offset vertikal mobile dihapus. Warna progres, ukuran cincin, penghitungan transaksi/season dan tindakan popup tetap. Tidak ada perubahan backend/Cloud/Publish; verifikasi visual LIVE setelah Owner Publish.

- Daftar Owner 28 Des (poin 7): judul nama Detail Tamu dan Catatan Tamu hanya nama lengkap, tanpa sufiks empat digit WhatsApp; nomor WA tetap ditampilkan pada baris khusus dan masking empat digit pada daftar tamu tetap. Font nama Detail Tamu 18px, line-height 1.25; tidak mengubah data atau akses. Poin 1–6 bukan bagian PR ini. Uji visual menunggu Publish Owner.

- Tahap 1 poin 4 (28 Des): Windows tidak lagi auto-launch protokol `whatsapp://` yang dilaporkan gagal. Popup memilih jalur resmi `wa.me/<nomor>` sebagai tombol utama Desktop (user menekan Buka aplikasi pada halaman WhatsApp), alternatif direct Web `web.whatsapp.com/send?phone=<nomor>` tetap tersedia; dua link membuka tab baru, no opener/referrer, nomor persis tervalidasi, draf kontekstual tetap dapat disalin. Opsi Desktop lama dan wa.me digabung agar tidak membingungkan. Berlaku juga pada recovery pengingat/konfirmasi resmi setelah guard lama; tidak mengubah validasi resmi, isi draf, Cloud, transaksi, atau metode mobile. Uji simulasi DOM lokal menggunakan nomor sintetis, memeriksa href, target, rel, draf, clipboard, close dan pergantian tamu tanpa mengirim permintaan; bukan bukti chat eksternal di perangkat nyata. UAT Owner setelah Publish: cek nama Detail Tamu tanpa 4D, klik ikon WA dari Dashboard dan Detail Tamu, pilih Desktop (wa.me) → Buka aplikasi → nomor tujuan persis, lalu Web dalam profil sudah login → chat tujuan persis. Jika Web hanya beranda, jalur resmi → Gunakan WhatsApp Web bila tersedia; jangan klaim PASS Web/Desktop sebelum konfirmasi nyata. Tidak ada pesan dikirim otomatis.

- Tahap 1 PWA 29 Des: Owner membuktikan ekstensi uji 0.1.0 dua kali membuka nomor tepat pada PWA yang sama, tanpa menutup/membuat jendela; Owner menyetujui reload sebelum chat. Prototipe PowerShell gagal menjaga PWA utama pada klik pertama; jangan gunakan. Source ekstensi final v1.0.0 di `scripts/whatsapp-pwa-extension/`, ID tetap `cdidifgbeihjbabhjkhgimjleclmjlcb`; hapus ekstensi uji lalu Load unpacked final pada Edge Profile 1. Domain eksternal tunggal app.baturaden25.com; host permission hanya web.whatsapp.com. Validasi origin/top-frame/nomor/draf bounded, navigasi tepat satu tab yang diverifikasi ulang, tanpa create/remove/auto-send, tanpa storage atau log data. Tombol WA Windows biasa mencoba bridge sekali (draf kontekstual biasa opsional melalui URL terenkode; tidak auto-send), fallback eksplisit PR #555 tetap; saat timeout/fokus gagal tidak membuka jalur tambahan otomatis. Konfirmasi resmi/pengingat tetap guard lama, opsi PWA manual nomor saja dan salin draf. Tidak mengubah role, Cloud/SQL, POS58, mobile, tarif atau transaksi. UAT final setelah Publish & install ekstensi final: ikon Dashboard dan Detail Tamu dua nomor berbeda, PWA sama reload, nomor tepat, draf biasa bila ada, tidak ada auto-send; verifikasi fallback ketika ekstensi nonaktif. Jangan mengklaim final 100% sebelum uji nyata.

## Addendum 30 Desember — hotfix QR Umum canonical search
- Owner melaporkan scan QR Umum menampilkan "Pesan dari kamar / Scan QR kamar". Browser LIVE mereproduksi dari URL resmi `https://app.baturaden25.com/pesan-dapur?general=1` yang kehilangan parameter; Lovable published/source sama `61ac2d8b49cfbb158153312169e4b837ea2702b9`. SELECT katalog 0051 PASS: UMUM, accepting=true, 17 menu. Tidak ada pesanan/pembayaran uji. Jangan mengubah atau mengulang SQL 0051.
- Fix frontend: `normalizeGuestQrSearch` di `src/lib/fnb-room-qr.ts`, dipakai route `src/routes/pesan-dapur.tsx`; nilai general canonical tetap angka 1 saat router validasi ulang; boolean true lama dinormalisasi ke 1. Link QR permanen dan UUID kamar tidak berubah; kombinasi dua scope valid tetap ditolak. `scripts/fnb-room-qr.test.mjs` menambah round-trip parser/serializer TanStack dan regresi kamar, scope kosong/invalid/ambigu. Tidak mengubah database, QRIS, harga, printer, transaksi atau hak akses.
- Status saat ini: branch hotfix, hasil CI/merge lihat PR. Sesudah CI PASS dan sinkron, Owner Publish (izin terpisah); uji URL asli/refresh serta QR kamar dan input nama tanpa membuat pesanan. Jangan cetak ulang poster yang memakai URL canonical. UAT pembayaran nyata tetap belum PASS.

## Addendum 31 Desember — Smart WhatsApp draf kosong (regresi Owner)
- Owner melaporkan draf Booking dan Toleransi tidak tampil di PWA walaupun nomor terbuka; meminta audit/perbaikan seluruh empat situasi. Audit read-only tabel LIVE menunjukkan KONFIRMASI_BOOKING rev 2, PENGINGAT_WAKTU_HABIS rev 2, PEMBERITAHUAN_OVERTIME rev 1, UCAPAN_TERIMA_KASIH rev 1 semuanya ACTIVE dengan redaksi Smart yang disepakati; jangan seed/ubah data template.
- Kode langsung sebelumnya sudah meneruskan draf, tetapi tombol fallback PWA hanya meneruskan nomor, link HTTPS fallback membuang draf, dan acknowledgement sukses tidak membuktikan draf disertakan. Kode perbaikan mempertahankan draf pada ketiga jalur, menyediakan salinan manual di Management setelah handoff, dan membedakan respons pendamping lama. Pendamping 1.0.1 memakai encoding percent yang sama dengan aplikasi, melaporkan draftIncluded dan mempertahankan ID/izin/tab tunggal. Acknowledgement hanya bukti URL diperintahkan, bukan bukti isi composer WA. Penyebab persis pada PWA PC belum terkonfirmasi.
- Gate sintetis Node: keempat draf benar-benar dirender lalu dikirim melalui bridge dan extension mock, fallback PWA/HTTPS dan salin manual, tanpa transaksi nyata. Batas toleransi, nomor biasa, versi lama, batas draf, tab tunggal tetap diuji. Tidak mengubah Cloud, finance, POS58, hak akses, tarif, atau design Lovable; tidak auto-send. CI/merge/publish harus dibaca dari PR aktual. Owner perlu update folder extension 1.0.1 dan Reload (bukan reinstall aplikasi WA), Publish frontend setelah CI, kemudian UAT empat situasi saat operasional tanpa mengirim pesan uji ke tamu.

- PR #577 MERGED `a4c485bfbb229c70994f4ec43071a65ec78a9b77` dengan 25/25 GitHub Actions SUCCESS termasuk Smart WhatsApp transport dan regresi fallback; source Lovable ready SHA sama. Paket extension v1.0.1 diuji isi ZIP dan disimpan ke Library Owner. Frontend belum dipublish untuk PR ini, tidak ada perubahan SQL atau data LIVE. UAT composer WA di PC menunggu Owner update extension, publish dan uji nyata; jangan mengklaim auto-template LIVE PASS sebelum hasil nyata.
