# BATURADEN 25 HOMESTAY — CHECKPOINT UTAMA 26 NOVEMBER 2026

**Tanggal:** Kamis, 26 November 2026 (WIB)  
**Status:** checkpoint serah-terima lintas obrolan. **Bukan keputusan GO-LIVE, bukan bukti publish, dan bukan izin mengubah Cloud.**  
**Sumber prioritas:** persetujuan dan UAT Owner pada obrolan 25–26 November, PR GitHub ter-merge #167–#172, source `main`, serta checkpoint lama yang tetap berlaku sepanjang tidak digantikan keputusan lebih baru.  
**Repository:** https://github.com/sk25ciwastra-blip/pixel-perfect  
**Lovable project:** https://lovable.dev/projects/017f6e78-15f2-4d07-a38c-87cb185279bf

> **WAJIB BACA PADA OBROLAN BARU:** mulai dari [PANDUAN_MULAI_OBROLAN_BARU.md](PANDUAN_MULAI_OBROLAN_BARU.md), lalu dokumen ini. Jangan mengulang UAT yang sudah PASS. Jangan mencampur **kode MERGED**, **sinkron source Lovable**, **UAT browser**, **publish LIVE**, dan **sketsa UI**. Status masing-masing terpisah.

## 1. Posisi repository dan integrasi

- **Baseline kode aplikasi pada `main` sebelum commit dokumentasi ini:** merge [PR #172](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/172), commit `a3426fba11c3da7482311edf1df0c74c4d41e380` (26 November).
- **Lovable:** pembacaan metadata setelah PR #172 menunjukkan source Lovable pada commit yang sama; kode yang disinkronkan **tidak** membuktikan preview berhasil dibangun atau situs yang telah dipublish memakai versi baru. Saat pemeriksaan, Lovable melaporkan `needs_attention / out_of_credits`. Tidak ada publish baru yang diotorisasi dalam rangkaian perbaikan ini.
- **GitHub CI:** 16/16 workflow PASS sebelum merge untuk PR #169, #170, #171, dan #172 (PR #168 juga lulus CI). Ini bukti build/kontrak kode, **bukan** bukti seluruh alur browser dan Cloud.
- PR berikut tidak diperlakukan sebagai langkah yang masih perlu di-merge. **Semuanya MERGED**:

| PR | Lingkup yang benar-benar masuk source `main` | Bukti / batas |
| --- | --- | --- |
| [#167](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/167) | Satu pintu permintaan Reservasi dan antrean menunggu pembayaran; TRX baru setelah verifikasi resmi; kartu QRIS JPG | Implementasi; pembayaran/konversi LIVE belum dibuktikan dengan UAT baru |
| [#168](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/168) | Uji jalur `wa.me` dengan nomor dan caption | Jalur redirect sempat menghasilkan `ERR_BLOCKED_BY_RESPONSE` di Edge |
| [#169](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/169) | WhatsApp Web nomor-tujuan tanpa caption panjang dan fallback salin nomor/caption | Link minimal dibuka langsung berhasil, **tombol Lovable masih membuka WhatsApp tanpa otomatis membuka chat tujuan** |
| [#170](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/170) | Preview template ACTIVE Penawaran Reservasi, Salin Pesan/Nomor/Link Chat, JPG dilampirkan manual | **UAT Owner: template muncul & Salin Pesan berfungsi = PASS** |
| [#171](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/171) | Booking: kolom Check-in dan Check-out menggunakan track desktop tetap, sejajar | CI PASS; screenshot pemeriksaan akhir desktop belum dicatat PASS |
| [#172](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/172) | Booking: hilangkan spacer di atas status, pusatkan badge status + durasi secara vertikal | CI PASS; **UAT visual pasca-merge belum dikonfirmasi PASS** |

**Jangan membuka PR baru untuk sesuatu yang sudah masuk PR #167–#172 atau mengulang suite yang sudah PASS** tanpa temuan/regresi baru.

## 2. Aturan operasional yang berlaku (reservasi satu pintu)

Dokumen detail: [ALUR_RESERVASI_SATU_PINTU_20261125.md](ALUR_RESERVASI_SATU_PINTU_20261125.md).

1. Aksi Cepat Dashboard: **CHECK-IN, RESERVASI, EXPENSE**; bukan pintu PENAWARAN terpisah.
2. Form Booking WhatsApp dari calon tamu diterima secara **manual**. Petugas memasukkan permintaan ke form **Reservasi**: identitas, nomor WA, kamar, paket, jadwal WIB, jumlah tamu, Weekday/Weekend, harga resmi.
3. **Minimum DP final 50%**, rupiah dibulatkan ke atas; aturan historis 40% di dokumen lama **bukan keputusan terkini**. Harga berasal dari harga resmi sistem, bukan angka contoh dalam screenshot. Tamu lebih dari 2 mengikuti biaya tambahan yang disetujui Owner (tamu ke-3 +Rp50.000, ke-4 +Rp100.000).
4. Saat permintaan disimpan, antrean **Menunggu Pembayaran** (`DRAFT` / `SENT`), kamar **belum dikunci**, **belum ada nomor TRX resmi**, dan kartu JPG/QRIS + rincian harga dapat diberikan secara manual.
5. Karyawan **mengunduh JPG** dan **menyalin template WA resmi** dari Detail Reservasi, membuka chat penerima dengan WA Desktop/Web lalu **menempel teks dan melampirkan foto sendiri**. Tombol membuka WhatsApp tidak otomatis mengirim; hanya tekan **Sudah Dikirim** setelah pengiriman benar-benar dilakukan.
6. **Telah Dibayar · Verifikasi** hanya membuka proses verifikasi pembayaran yang sah; petugas memeriksa nominal, metode, kewenangan dan sesi kas. **TRX baru diterbitkan** setelah pembayaran terverifikasi/Booking resmi berhasil atomik. Jangan membuat pembayaran uji baru tanpa izin.
7. Kamar yang didahului Booking resmi orang lain dapat menutup permintaan menjadi gagal karena bentrok; catatan riwayat tamu dan jejak audit tetap dipertahankan. Tidak boleh ada penguncian ganda.

**Empat template WhatsApp resmi tetap:** (1) Penawaran Reservasi, (2) Konfirmasi Booking, (3) Pengingat 30 menit sebelum waktu Booking, (4) Pengingat waktu habis + toleransi 15 menit sebelum charge overtime. Keempatnya **manual**, bukan pengiriman otomatis. Jangan menambah kebijakan overtime baru atau mengubah versi ACTIVE tanpa alur Owner.

Status pemeriksaan 26 Nov: di Lovable LIVE, template `PENAWARAN_RESERVASI` **ACTIVE versi 1** terdeteksi; Owner mengonfirmasi preview teks muncul dan tombol **Salin Pesan berfungsi**. Jangan mengklaim semua peran/tiga template lain sudah UAT PASS hanya berdasarkan ini.

## 3. Matriks UAT / fakta yang tidak boleh tertukar

| Pemeriksaan | Status tepat per 26 Nov | Catatan |
| --- | --- | --- |
| JPG kartu Reservasi: unduh | **PASS laporan Owner** | Karyawan mengunduh file; jangan klaim terkirim ke WhatsApp otomatis |
| Template WA Reservasi: tampil dan Salin Pesan | **PASS laporan Owner** | Uji nyata Detail Reservasi; tidak perlu diulang tanpa regresi |
| WhatsApp dari tombol Lovable langsung ke nomor | **BELUM PASS / kendala diketahui** | WhatsApp Desktop bisa terbuka tetapi tidak otomatis masuk chat tujuan; gunakan Salin Nomor, Salin Pesan dan lampiran manual. Link minimal dibuka terpisah pernah berhasil |
| QRIS di JPG dipindai memakai kamera HP + merchant resmi | **BELUM TERCATAT PASS** | Pemeriksaan kode/aset tidak sama dengan uji scan HP; jangan melakukan pembayaran |
| Konversi permintaan Reservasi menjadi Booking berbayar resmi di browser | **BELUM UAT baru** | Tidak buat TRX/pembayaran demi uji ini tanpa persetujuan |
| Booking kolom waktu/kolom status PR #171–#172 | **PASS CI / sinkron source, UAT visual akhir tertunda** | Lihat tanggal/kolom kamar 09, 10, 06 tanpa mengubah data |
| Finance Closing positif/negatif, Refund kecil, cancellation UAT terdahulu | **PASS historis menurut [NO9_WORK_UAT_FINANCE_20261123.md](NO9_WORK_UAT_FINANCE_20261123.md)** | Tidak diulang di checkpoint ini; status global UAT bukan otomatis 100% |
| Desain Daftar Transaksi / form Reservasi / Global Result Dialog terbaru | **SKETSA / BELUM IMPLEMENTASI** | Gambar dalam obrolan menjadi referensi visual; tidak sama dengan source Lovable |

**Release gate:** belum ada keputusan GO-LIVE baru. Data DEMO, cash session, Closing, refunds, audit, backup, rollback dan akses tetap mengikuti keputusan Owner dan dokumen terdahulu. Bukti backup terbaru/integritas historis tidak otomatis membuktikan restore penuh; lihat [POIN4_WHATSAPP_RELEASE_GATE_20261125.md](POIN4_WHATSAPP_RELEASE_GATE_20261125.md) dan addendumnya.

## 4. Spesifikasi visual terakhir — Daftar Transaksi (DESAIN, bukan source)

Owner meminta **sidebar dan header asli tetap**; revisi hanya isi halaman **Daftar Transaksi**. Referensi terakhir berupa sketsa iteratif 26 Nov (bukan implementasi). **Jangan mengubah logika finance, akses, query, atau pembayaran ketika mengerjakan desain.**

- Konsep **black–gold–warm white**, gaya luxury yang sama dengan aplikasi. Panel filter bulan, tahun, pencarian serta ringkasan bulan memakai **warm cream** dengan aksen emas, selaras dengan tabel di bawah. **Garis kotak merah hanya penanda revisi** pada screenshot, bukan elemen UI.
- Daftar per tanggal `created_at` WIB tetap ada; tabel cream ber-header gradient emas, baris rapat/rapi tanpa kartu hitam untuk tipe atau nomor kamar. Gunakan teks biasa untuk **Tipe Kamar** dan **No. Kamar**.
- **Susunan kolom visual terbaru, persis:** **No. → Tipe Kamar → No. Kamar → Nama Tamu → ID Transaksi → Check-in → Check-out → Nominal → Pembayaran → Status**.
- Kolom **Nama Tamu hanya nama tamu**, jangan gabungkan kode tambahan/suffix identitas atau nomor TRX. ID transaksi dipisah dan mempertahankan format resmi `BTRDTRX-…`. Nominal sesuai sumber keuangan, jangan memakai data/angka contoh dari sketsa sebagai fakta.
- Kolom **Pembayaran** menggambarkan **metode yang benar-benar tercatat**: Cash, QRIS, Transfer, atau gabungan seperti Cash + QRIS bila data/policy server mendukung. Jangan menyimpulkan metode dari gambar contoh atau mengaktifkan multi-method yang belum resmi.
- **Status di paling kanan** (contoh data uji dapat tampil SELESAI/DIBATALKAN; label aktual mengikuti data/status resmi). **Kolom dan ikon Aksi/WA/Print dihilangkan dari sketsa tabel.** *Sebelum mengimplementasikan*, audit dan pastikan tindakan yang sudah berizin (termasuk hapus demo, WhatsApp, print/detail) tidak hilang secara fungsional atau melemahkan hak akses; laporkan bila perlu keputusan Owner untuk lokasi baru tombol. Jangan menghapus handler/otorisasi secara diam-diam.
- Pagination dan angka transaksi harus berdasarkan data asli serta filter yang berlaku. Responsivitas tabel perlu diperiksa pada desktop dan mobile, tanpa mengubah sidebar/header.
- **Status:** keputusan arah visual/rancangan terbaru. **Belum ada PR implementasi dan belum ada UAT di browser** untuk tabel baru. Jangan menyebut desain ini sudah terlihat di Lovable LIVE.

## 5. Spesifikasi visual terakhir — Form Reservasi (DESAIN, bukan source)

- Gaya **persis keluarga Form Check-in + Form Pengeluaran**: font sans-serif, teks label dan heading, proporsi panel, input dan tombol konsisten; **tidak memakai font serif untuk judul**.
- Header hitam: label atas **OPERASIONAL / PERMINTAAN RESERVASI**; judul besar **RESERVASI**; indikator **Reservasi menunggu pembayaran**. Ikon tutup form biasa tetap boleh ada; larangan tombol X pada bagian 6 hanya untuk *ActionResultDialog*.
- Isi dua kolom warm white: **Identitas Tamu** (Nomor WhatsApp, Nama Tamu, Alamat, Jumlah Tamu) dan **Rincian Menginap** (Tipe Kamar, Nomor Kamar, Tanggal Check-in, Jam Check-in, Paket Menginap, Tarif serta Weekday/Weekend). Pertahankan form validasi dan pencarian tamu.
- Ringkasan horizontal: **Harga Kamar, Total Tagihan, Minimum DP (50%)**, berikut penyesuaian tamu tambahan bila berlaku. Tidak ada nominal yang di-hardcode.
- Pesan kebijakan: **menunggu verifikasi pembayaran, kamar belum terkunci, TRX belum diterbitkan**. Setelah simpan: lihat JPG + QRIS resmi, salin template WA, kirim manual.
- Footer konsisten: **Batal** dan **Simpan Reservasi & Lihat Kartu**. Tidak mengubah alur transaksi/server yang sudah dibuat di PR #167/#170.
- **Status:** sketsa revisi terakhir di obrolan 26 Nov; **belum dipindahkan ke source**. Source `formulir-pemesanan.tsx` masih memakai judul bagian `BATURADEN 25 HOMESTAY / PERMINTAAN RESERVASI` untuk kondisi reservasi, sehingga instruksi header baru memang belum diterapkan.

## 6. Komponen standar popup (DESAIN/USULAN — belum implementasi)

Nama lintas tim: **B25 — Global Action Result Dialog**; nama komponen kode yang direkomendasikan: **`ActionResultDialog`**.

- Satu komponen reusable **Success** dan **Error** untuk hasil tindakan yang sudah tereksekusi, dengan **teks berbeda sesuai aksi**: tambah rekening, ubah harga, tambah/edit karyawan, ubah password, simpan pengaturan, ubah data tamu, dan aksi lain yang relevan.
- Desain sesuai dua contoh sketsa Owner: **sukses hijau + warm cream/gold; gagal merah + warm cream/gold**, posisi pusat/overlay, konsisten dengan tema aplikasi. **Tidak ada tombol X di sudut atas**; ada tombol **Tutup** di bawah.
- Judul/kalimat hasil spesifik, bukan teks generik yang tidak menyebut aksi. Kesalahan harus jelas tetapi tidak menampilkan rincian teknis/PII.
- Hanya tampilkan berhasil setelah server/handler mengonfirmasi sukses. Error ditampilkan bila gagal. Hindari popup ganda. **Coba Lagi** hanya bila operasi aman/idempoten, tidak berisiko transaksi ganda.
- **Pengecualian wajib:** popup berhasil **Check-in** dan popup berhasil **Reservasi/Booking** yang sudah mempunyai alur bukti/struk. Dialog konfirmasi **sebelum** hapus, refund, pembatalan dan tindakan sensitif **bukan** ActionResultDialog dan tetap dilindungi.
- **Status:** konsep dan desain telah dibahas; **BELUM ADA implementasi global, PR, atau UAT**. Jangan memasang massal tanpa memetakan seluruh handler, role dan feedback agar tidak merusak alur operasional.

## 6A. ADDENDUM OWNER — 12 revisi desain Lovable aktif (26 November 2026)

**Sumber:** permintaan Owner dan koreksi lanjutan pada 26 November 2026. **Status 12 item aktif: BACKLOG DESAIN / BELUM DIKERJAKAN DALAM ADDENDUM INI.** Item asli `UI-26-01` (popup dan tombol Aksi Cepat Penawaran) **DICABUT ATAS KOREKSI OWNER** dan tidak lagi menjadi pekerjaan. ID lama tidak dipakai ulang agar riwayat konsisten. Urutan di bawah mengikuti urutan permintaan aktif Owner, **bukan prioritas teknis atau persetujuan publish**.

| ID | Revisi desain yang akan dikerjakan di Lovable | Batas pekerjaan / catatan agar tidak salah alur | Status |
| --- | --- | --- | --- |
| UI-26-02 | **Popup berhasil atau gagal di semua fitur** | Gunakan acuan **B25 Global Action Result Dialog / `ActionResultDialog`** yang dibahas pada §6: dua varian Success dan Error, teks dinamis per aksi, **tanpa tombol X di atas**, tombol Tutup di bawah. **Kecualikan popup berhasil Check-in dan Reservasi/Booking**; jangan mengganti konfirmasi sebelum aksi destruktif. | BELUM REVISI |
| UI-26-03 | **Rapikan susunan histori Booking** | Rapikan komposisi/posisi visual Riwayat Booking; **jangan mengulang** perbaikan kode kolom Check-in/Check-out PR #171 dan pusat status PR #172 tanpa temuan baru. Pertahankan pengelompokan, data, status, dan fungsi Booking. | BELUM REVISI |
| UI-26-04 | **Rapikan grafik pada Dashboard** | Revisi tampilan/penataan grafik, bukan rumus, data pendapatan, atau sumber hitungan; pertahankan widget operasional yang tidak sedang direvisi. | BELUM REVISI |
| UI-26-05 | **Ubah warna tabel pada fitur Transaksi** | Ikuti tema **black–gold–warm white** dan arah desain tabel Transaksi yang sudah tercatat di §4. Sidebar/header tetap, data dan status transaksi tetap mengikuti backend. | BELUM REVISI |
| UI-26-06 | **Hilangkan agenda pada Dashboard status kamar dan tampilkan kamar sampai bawah panel** | Ubah komposisi visual panel Dashboard sehingga daftar/status kamar memakai ruang vertikal yang sebelumnya dipakai agenda. Jangan menghapus data atau merusak operasi/tombol kamar; periksa dampak responsif. | BELUM REVISI |
| UI-26-07 | **Tampilan Pengaturan semua fungsi** | Perapian visual area Pengaturan dan seluruh subfungsinya, bertahap per layar. Jangan mengubah hak Owner/staf, pricing, rekening, penyimpanan, atau logika perubahan nilai. | BELUM REVISI |
| UI-26-08 | **Tampilan Bantu Sesi Aktif** | Revisi tampilan fitur Bantu Sesi Aktif. Pertahankan aturan Owner/Supervisor, sesi kas aktif, identitas operator, dan audit yang sudah disetujui. | BELUM REVISI |
| UI-26-09 | **Popup Logout** | Revisi visual dialog/logout; pertahankan fungsi keluar akun dan perilaku sesi keamanan yang sudah berjalan. | BELUM REVISI |
| UI-26-10 | **Kartu Reservasi** | Revisi **desain visual** kartu Reservasi; fitur pembuatan/unduh JPG dan template WA yang sudah PASS **tetap PASS**, QRIS harus resmi, bukan dibuat ulang, dan foto tetap dilampirkan manual. | BELUM REVISI |
| UI-26-11 | **Popup ketika ingin menghapus** | Revisi **dialog konfirmasi sebelum penghapusan**, **bukan** popup hasil Success/Error. Tetap wajib mematuhi izin, pengecekan identitas/ID, proteksi transaksi & data historis, dan audit. | BELUM REVISI |
| UI-26-12 | **Popup Check-out Dashboard** | Revisi UI popup Check-out yang dipanggil dari Dashboard; jangan melemahkan pemeriksaan pembayaran/settlement, izin role, transisi Housekeeping, audit, atau fungsi server. | BELUM REVISI |
| UI-26-13 | **Form Reservasi** | Ikuti §5: font/gaya **sama seperti form Check-in & Pengeluaran**, header **OPERASIONAL / PERMINTAAN RESERVASI**, dua panel identitas/rincian, ringkasan DP minimum 50%, footer **Simpan Reservasi & Lihat Kartu**. Alur tetap Reservasi menunggu pembayaran, belum TRX/kamar terkunci. | BELUM REVISI |

**Aturan pengerjaan:**
1. Ini adalah **daftar 12 tugas desain aktif di Lovable**, **bukan** persetujuan untuk mengubah backend, SQL Cloud, uang, data UAT, akses, atau publish. Tidak ada dari 12 item aktif dinyatakan PASS, MERGED, atau selesai hanya karena tercatat di sini.
2. Kerjakan satu item per iterasi, gunakan screenshot dan persetujuan visual Owner yang benar, lalu tandai status secara faktual: **BELUM REVISI → SKETSA / OWNER REVIEW → IMPLEMENTASI → UAT VISUAL PASS**. Bukti sinkron GitHub ≠ publish ≠ UAT.
3. Item yang sudah memiliki rancangan (§4–§6) **tidak dianggap implementasi**. Contoh: tabel Transaksi, Form Reservasi, dan `ActionResultDialog`.
4. Setelah item dikerjakan di Lovable, simpan **file/PR/commit, lingkup perubahan, hasil tes dan UAT, status publish** ke checkpoint ini agar obrolan selanjutnya tidak memulai ulang. Jangan otomatis memindahkan status item lain.
5. Fitur yang berhubungan dengan finance, refund, logout, penghapusan, Check-out dan Reservasi **tidak boleh berubah perilaku** hanya karena revisi tampilan.

---

### Koreksi UI-26-06 — Panel kamar ketika daftar berisi (26 November 2026)

**Owner masih melaporkan area yang disebut "Agenda" pada panel Status Kamar setelah PR #186.** Foto terbaru yang tersedia dalam percakapan adalah kartu Target Omzet, bukan screenshot baru Status Kamar; **belum dapat dipastikan ada widget Agenda terpisah yang benar-benar dirender.** Pemeriksaan source menunjukkan **tidak ada label/komponen Agenda dalam `src/`**. Jangan menebak nama komponen atau menghapus pengingat operasional.

Temuan source terverifikasi: PR #186 hanya memperpanjang **empty state**. Jalur **daftar berisi** masih memakai `max-h-[400px]` pada pembungkus tabel di `src/routes/index.tsx`, sehingga tidak mengisi ruang panel setinggi kartu di sebelahnya. Koreksi UI saat ini:
- `db-room-status-table` menjadi `flex-1` di panel yang sudah `flex-col`, menghapus cap kaku 400px dan tetap menjaga scroll untuk daftar panjang.
- Batas panjang viewport dipakai agar baris kamar banyak tidak memanjangkan halaman berlebihan; footer enam status tetap di bawah.
- Teks empty state PR #186, indikator, hitung status, pengingat booking/overtime, tombol WhatsApp/Check-out serta data transaksi **tidak disentuh**.
- Source/CI hanya dapat membuktikan kontrak layout; **tidak membuktikan widget Agenda benar-benar hilang dari build Owner.** Jika label atau elemen Agenda masih ada setelah versi UI terbaru dimuat, minta screenshot **yang memperlihatkan panel Status Kamar lengkap** agar bisa mengidentifikasi sumbernya. Jangan menutup UI-26-06 sebagai UAT visual PASS sampai bukti ada.

**Status:** koreksi kode/tabel dalam PR review, tidak ada publish Lovable, SQL Cloud, atau mutasi keuangan.

---

### Tambahan UI-26-06 — Dashboard Status Kamar (26 November 2026)

Berdasarkan screenshot Owner: saat daftar kamar terisi/booking kosong, kotak empty state terlalu pendek sementara ruang bawah panel masih luas. Owner menghendaki kotak memanjang hingga mendekati enam indikator bawah, dengan teks yang sesuai dan tanpa Agenda.

- Pemeriksaan **source GitHub main** menemukan **tidak ada lagi komponen/teks Agenda dalam src/**; jangan membuat penghapusan palsu atau memodifikasi fungsi lain.
- Pekerjaan layout dalam cabang review: `src/routes/index.tsx` + `src/components/dashboard-panel.css` memperbesar empty state menjadi `flex-1` dengan tinggi minimum responsif, dan memusatkan ikon, judul, deskripsi sebagai satu blok. Footer enam indikator serta popup overtime, tombol WhatsApp/Check-out dan status real-time **tidak diubah**.
- Naskah saat semua status kosong: **"Belum ada kamar yang perlu dipantau saat ini"** dengan keterangan enam status real-time. Bila ada kamar `dirty/cleaning` atau `needs_action` namun tidak ada stay/booking, pesan berubah menjadi **"Tidak ada kamar terisi atau booking hari ini"** agar tidak salah mengatakan tidak ada kamar untuk dipantau.
- Tes kontrak offline baru melindungi empty-state, indikator, link, dan handlers. **Belum UAT visual/publish**; status UI-26-06 belum dianggap selesai sepenuhnya sampai screenshot versi benar terverifikasi. Penghapusan Agenda tidak perlu dilakukan ulang karena tidak ada di source.
- Tidak ada perubahan SQL Cloud, transaksi, tarif, room operational rules, akses role, atau publish Lovable.

---

### Catatan audit Pengaturan → Template WhatsApp (26 November 2026)

- Review **READ-ONLY** pada LIVE membuktikan empat template resmi mempunyai versi `ACTIVE v1`: Penawaran Reservasi, Konfirmasi Booking, Pengingat Booking 30 Menit, dan Pengingat Waktu Habis. Keempatnya **tidak dihapus** karena jalur Reservasi, PDF konfirmasi dan pengingat manual memakainya.
- Jenis kompatibilitas lama `KONFIRMASI_PEMBAYARAN` **tidak punya versi ACTIVE LIVE** tetapi masih direferensikan dari pendamping PDF historis. Tetap tersembunyi dari empat pilihan resmi dan **belum dihapus** dari schema/validator sampai ketergantungan lama dievaluasi. Tidak ada migrasi data atau perubahan teks template.
- Perbaikan terbatas pada **[PR #176](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/176)**: informasi status aktif/versi, keterangan penggunaan manual, indikator memuat/error, hitung karakter, keamanan klik tab terpilih, dan umpan balik simpan ketika reload gagal; tes kontrak baru. **Jangan menganggap PR di-merge atau UAT PASS hanya berdasarkan catatan ini**; cek status PR dan source `main` terbaru.
- Item desain besar **UI-26-07 Pengaturan semua fungsi** tetap **BELUM SELESAI** sampai seluruh bagian direview; perbaikan subhalaman Template tidak otomatis menutup seluruh item.

---

### Koreksi Owner — pilihan Template WhatsApp (26 November 2026)

**Daftar template yang diminta Owner kini berbeda dari empat jenis yang tampil pada source hasil PR #176.** Revisi redaksi sudah ditulis dalam [Draf Empat Template WhatsApp](DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md), dengan empat pilihan yang diinginkan:
1. **Konfirmasi Reservasi** (ringkasan permintaan **sebelum pembayaran**, tanpa nomor TRX; bukan Booking resmi).
2. **Pengingat Booking** (30 menit sebelum Check-in).
3. **Pengingat Waktu Habis** (saat batas Check-out; toleransi 15 menit).
4. **Pemberitahuan Overtime** (setelah masa toleransi; minta tamu menghubungi admin untuk konfirmasi overtime Rp50.000/jam atau perpanjangan).

**Jangan menganggap implementasi selesai:** PR #176 yang sudah MERGED hanya menyempurnakan pilihan lama dan **belum mengganti label Penawaran Reservasi menjadi Konfirmasi Reservasi** maupun menyediakan jenis keempat Overtime. Versi ACTIVE LIVE tidak diubah pada revisi redaksi ini. Template pra-pembayaran `PENAWARAN_RESERVASI` harus tetap dipakai Detail Reservasi; jangan hapus versi/servisnya. Jenis `KONFIRMASI_BOOKING` tetap berbeda untuk Booking resmi sesudah pembayaran, sedangkan `KONFIRMASI_PEMBAYARAN` masih memiliki pembaca historis. Jenis backend Overtime **belum ada** dan membutuhkan implementasi serta release gate terpisah.

**Status:** KEPUTUSAN KATEGORI OWNER TERCATAT; **TEKS BARU DRAF / BELUM ACTIVE / BELUM UAT**. Pengiriman tetap manual. Biaya Rp50.000/jam adalah isi pesan yang diminta Owner, **bukan perubahan otomatis pada tarif/charge keuangan**. Prioritas saat memperbaiki UI-26-07 adalah menghapus pilihan lama dari menu secara aman, menyiapkan opsi keempat hanya saat jalur benar-benar berfungsi, dan mempertahankan alur sebelum pembayaran yang sudah PASS.

---

### Koreksi Owner — Konfirmasi Reservasi sebelum pembayaran (26 November 2026)

**Keputusan Owner yang benar:** istilah **Konfirmasi Reservasi** pada empat pilihan Pengaturan adalah pesan *konfirmasi rincian permintaan reservasi* **SEBELUM pembayaran**, bukan Konfirmasi Booking berbayar. Format seperti penawaran lama: nama tamu, kamar, paket, jadwal Check-in/Check-out, harga kamar, biaya tambahan, total tagihan, **DP minimum 50% atau bayar lunas**, dan status **MENUNGGU PEMBAYARAN**. **Belum menerima uang, tidak boleh menampilkan TRX, dan kamar belum terkunci.** Pesan harus secara jelas mengatakan ini **bukan bukti Booking resmi**.

- [Teks koreksi Template 1](DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md#1-konfirmasi-reservasi--draf-revisi-owner-26-november-2026) disusun sesuai permintaan Owner. **DRAF / BELUM ACTIVE / BELUM DIIMPLEMENTASI.**
- **Pemetaan kode yang sesuai:** kind `PENAWARAN_RESERVASI` (nama internal kompatibilitas lama) tetap digunakan untuk rincian pra-pembayaran. Dalam Pengaturan, labelnya yang diubah menjadi **Konfirmasi Reservasi** ketika diimplementasikan. Token harga/DP sudah disediakan kind ini; jangan memakai `KONFIRMASI_BOOKING`, `DP_DITERIMA`, atau nominal pembayaran yang belum ada.
- `KONFIRMASI_BOOKING` tetap berguna untuk Booking resmi *setelah* pembayaran terverifikasi, tetapi **bukan** Template 1 pra-pembayaran yang dimaksud Owner. Jangan hapus fungsi/riwayatnya tanpa audit terpisah.
- Tiga template lainnya tidak diubah dalam koreksi ini. Tidak ada perubahan versi ACTIVE LIVE, SQL, pembayaran, atau publish; pembuatan notifikasi overtime tetap pekerjaan terpisah.
- **Catatan koreksi:** penafsiran sebelumnya yang menyebut pembayaran telah diterima atau Booking resmi terbit pada Template 1 adalah **SALAH dan DIBATALKAN oleh Owner**. Jangan mengulangi kekeliruan tersebut di obrolan baru.

---

### Pekerjaan implementasi empat Template WhatsApp — 26 November 2026

**Status historis ketika PR #179 disiapkan:** kode semula di branch / PR belum di-merge. **PEMBARUAN 26 NOV: PR #179 TELAH MERGED ke `main` (commit `be3eedd6f1437d65399e36bfca03731dba6685ac`), source Lovable tersinkron; 16/16 CI PASS.** **UAT browser / publish versi baru / aktivasi template baru belum PASS.** SQL overtime belum dijalankan dan template versi ACTIVE lama tetap terjaga.

- **Permintaan Owner:** tepat empat pilihan dalam **Pengaturan → Template WhatsApp**: (1) Konfirmasi Reservasi *sebelum pembayaran*, (2) Pengingat Booking 30 menit sebelum Check-in, (3) Pengingat Waktu Habis pada batas Check-out dengan toleransi 15 menit, (4) Pemberitahuan Overtime setelah batas toleransi, mengarahkan tamu ke admin untuk konfirmasi Rp50.000/jam atau perpanjangan. Pengiriman tetap **manual**.
- **Jenis internal kompatibel:** pilihan Konfirmasi Reservasi tetap memakai `PENAWARAN_RESERVASI`, **tidak** memakai `KONFIRMASI_BOOKING`. Jenis Konfirmasi Booking dan Konfirmasi Pembayaran historis tetap disimpan dalam kode/database, tetapi tidak tampil sebagai pilihan utama di Pengaturan.
- **Draf teks Konfirmasi Reservasi yang benar** disiapkan sebagai pilihan **Gunakan Draf Revisi (Belum Disimpan)**. Tidak mengubah isi ACTIVE v1 secara diam-diam. Belum ada TRX, belum pembayaran diterima, kamar belum terkunci. Lihat [DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md](DRAF_4_TEMPLATE_WHATSAPP_OWNER_20261126.md).
- **Pemberitahuan Overtime** adalah jenis baru `PEMBERITAHUAN_OVERTIME`. Hanya pratinjau dan **MENUNGGU BACKEND** pada Cloud yang belum mendukung; penyimpanan dinonaktifkan jika RPC tidak menerima jenis tersebut. Pengingat di Dashboard hanya ditampilkan jika RPC membaca versi **ACTIVE** yang berizin. Fungsinya *pemberitahuan manual*, bukan kalkulasi otomatis atau mutasi finance.
- **SQL PENDING** `supabase/pending/20261126_whatsapp_overtime_notice_kind.sql` dibuat untuk migrasi additive jenis dan RPC yang diperlukan, tetapi **TIDAK DIEKSEKUSI KE CLOUD**. Membutuhkan audit baseline/role, rollback, dan izin Owner terpisah. Tidak ada data dihapus atau di-seed.
- **QA gate berikutnya:** TypeScript/build, tes kind/placeholder, role + batas waktu 15 menit, perizinan Owner vs Receptionist/HK/Training, dan status LIVE setelah Lovable publish. PR merge/publish/aktivasi Cloud adalah keputusan terpisah.
- **Jangan menutup UI-26-07** (Pengaturan semua fungsi) hanya karena subhalaman Template telah diperbarui.

---

### Audit READ-ONLY setelah PR #179 MERGED — 26 November 2026

**Bukti langsung:** GitHub merge `be3eedd6f1437d65399e36bfca03731dba6685ac` berada pada source Lovable; project Lovable berstatus `needs_attention / out_of_credits`. Pemeriksaan web pada URL preview Pengaturan Template gagal diakses, sehingga **UAT VISUAL BELUM TERBUKTI** dan flag `is_published=true` **tidak** berarti commit baru dipublish.

| Pemeriksaan | Status faktual |
| --- | --- |
| Source empat tab di `src/routes/pengaturan-template-whatsapp.tsx` | **PASS verifikasi kode**: Konfirmasi Reservasi (jenis internal `PENAWARAN_RESERVASI`), Pengingat Booking, Pengingat Waktu Habis, Pemberitahuan Overtime |
| GitHub PR #179 | **MERGED, 16/16 CI PASS**; bukan hasil UAT visual |
| GitHub `main` → source Lovable | **SYNC PASS** pada `be3eedd`; build/publish versi terbaru belum terverifikasi |
| Versi LIVE `ACTIVE` | Empat jenis lama `PENAWARAN_RESERVASI`, `KONFIRMASI_BOOKING`, `PENGINGAT_BOOKING_30_MENIT`, `PENGINGAT_WAKTU_HABIS` masing-masing **v1** |
| Overtime kind di constraint database LIVE | **BELUM ADA** (`PEMBERITAHUAN_OVERTIME` ditolak oleh constraint lama); Cloud SQL belum diubah |
| Overtime RPC | Fungsi read/save reminder masih whitelist **dua** jenis lama; opsi Overtime di UI sengaja **MENUNGGU BACKEND**, tidak dapat simpan atau kirim |
| Draf Konfirmasi Reservasi baru | Disediakan dalam kode tetapi **belum ACTIVE**. Owner harus meninjau dan memilih **Gunakan Draf Revisi (Belum Disimpan)** sebelum menyimpan versi melalui RPC resmi |
| Browser Owner/Receptionist | **BELUM UAT**: tidak ada akses login interaktif dari pemeriksaan ini; jangan klaim sudah tampil di LIVE |
| Biaya/pembayaran/publish | **TIDAK DIUBAH**; Rp50.000/jam tetap hanya naskah pemberitahuan yang akan dikonfirmasi admin |

**Gate tindakan berikutnya:** akses browser Owner untuk UAT *tanpa membuat transaksi*, atau tinjau kesiapan migrasi Overtime **read-only**, rollback, dan kontrol hak akses. **Jangan jalankan SQL pending atau aktifkan template Overtime tanpa izin Owner terpisah.** Template Konfirmasi Reservasi tidak boleh menyatakan pembayaran diterima/Booking resmi.

---

### Audit lanjutan SQL Cloud dan rollback Overtime — 26 November 2026

**Bukti read-only LIVE:** `whatsapp_template_versions` dan `whatsapp_template_audit` RLS aktif; `anon` tak dapat SELECT; `authenticated` tak memiliki INSERT/UPDATE langsung; RPC menyimpan pengingat hanya Owner dengan riwayat audit, pembaca menegakkan Receptionist aktif/non-Training. Keempat jenis ACTIVE v1 terpelihara. Jenis `PEMBERITAHUAN_OVERTIME` belum ada pada constraint LIVE maupun whitelist RPC.

- **File pending yang ada:** `supabase/pending/20261126_whatsapp_overtime_notice_kind.sql`, **BELUM APPLY**.
- **Tambahan pekerjaan persiapan:** file rollback konservatif `supabase/pending/20261126_whatsapp_overtime_notice_rollback.sql` dan pengujian Postgres 17 sintetis untuk role, migrasi dan rollback. **Rollback menolak jika ada versi/audit Overtime**; tidak pernah menghapus sejarah untuk memaksanya. Lihat [Gate Overtime WhatsApp](POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md).
- **Status pengujian:** **PASS PostgreSQL 17 sintetis**, GitHub Actions run `45724403589`, job `139590467572`; log membuktikan migrasi, pembatasan role, rollback aman saat ada histori, dan rollback berhasil saat belum ada histori. Audit metadata dan tes sintetis **bukan UAT peran LIVE** atau bukti restore backup Cloud. PR pengaman ini tetap perlu diperiksa status merge-nya.
- **Gate:** Owner belum memberi persetujuan untuk menjalankan SQL Cloud, mengganti versi ACTIVE, atau publish. `NO-GO CLOUD` tetap berlaku sampai pengujian dan strategi pemulihan nyata tervalidasi.

---

### **GATE BACKUP TERBARU — NO-GO SQL OVERTIME (26 November 2026)**

**Audit READ-ONLY baru** membandingkan **backup asli ZIP privat 25 Nov** dengan inventaris tabel LIVE terkini. Backup utuh/checksum cocok tetapi hanya berisi **45 tabel `public`**, sementara LIVE saat ini mempunyai **51 tabel**. Enam tabel **tidak ada di backup**: `b25_homestay_profile`, `b25_homestay_profile_audit`, `reservation_offers`, `reservation_offer_events`, `whatsapp_template_versions`, `whatsapp_template_audit`. Nama 45 tabel lama tetap cocok; **belum ada bukti kecocokan isi/ACL/restore**.

Supabase **Staging** terhubung saat audit hanya mempunyai **33 tabel**, lebih sedikit **18 tabel dari LIVE**; **JANGAN** gunakan sebagai tempat uji restore backup LIVE atau mengira skema setara. Bucket backup LIVE yang dapat diinventarisasi hanya menunjukkan ekspor terakhir bertanggal **25 Nov**. PostgreSQL 18/pg_restore belum tersedia di runtime ChatGPT. Runner Windows privat PG18 yang tersedia di Library dipatok ke backup 25 Nov sehingga **tidak boleh dipakai mentah untuk backup baru**.

**Keputusan:** **NO-GO APPLY Cloud SQL Overtime** hingga tersedia **backup LIVE baru** yang mencakup 51 tabel, bukti `pg_restore --list` dan restore dalam PostgreSQL lokal **terisolasi**, pemeriksaan parity RLS/ACL/Auth/Storage, lalu izin Owner khusus SQL. Tes sintetis PR #181 **tetap PASS**, jangan diulang; tidak menggantikan gate LIVE ini. **Tidak ada backup dikirim ke GitHub/CI, dan tidak ada database LIVE maupun Staging yang diubah.** Detail di [Release Gate Overtime](POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md#addendum-read-only--backup-25-november-belum-mencakup-skema-live-26-november).

---

### Persiapan runner restore privat untuk backup LIVE terbaru — 26 November 2026

**Bukti terbaru dari READ-ONLY:** 51 tabel publik LIVE, 123 fungsi, 51 tabel RLS, 63 kebijakan, 134 indeks, 55 trigger, 95 foreign key. Metadata saja tersimpan di [snapshot katalog](B25_LIVE_CATALOG_SNAPSHOT_20261126.json), **bukan** data tamu atau dump. Backup 25 November berisi 45 tabel; enam tambahan belum dicakup. Tidak ada ekspor LIVE baru sesudah 25 Nov yang dapat diakses melalui connector.

- **File alat baru dalam branch/PR review:** `scripts/b25_restore_private_windows_pg18.py`, dapat menerima nama ZIP/cek SHA baru; hanya restore ke cluster Windows PostgreSQL 18 sementara `127.0.0.1` dan dapat memeriksa TOC/nama tabel dahulu.
- **Panduan tindakan privat:** [PANDUAN_RESTORE_PRIVAT_PG18_BACKUP_TERBARU_20261126.md](PANDUAN_RESTORE_PRIVAT_PG18_BACKUP_TERBARU_20261126.md), menjelaskan `inspect` sebelum `restore`, hash ZIP independen, pembatasan no-ACL/no-owner, dan larangan memakai Staging/LIVE.
- **Tes kontrak runner:** **9/9 PASS** dari log GitHub Actions [run #45753838684](https://github.com/sk25ciwastra-blip/pixel-perfect/actions/runs/45753838684), termasuk manifest LIVE metadata 51 tabel dan enam tabel baru, parsing TOC, ZIP, checksum, pencegahan path traversal, dan sanitasi environment koneksi. **Tidak ada dump privat yang diproses dalam CI. Ini BUKAN full restore LIVE**; arsip baru tetap harus dipulihkan secara lokal oleh pemegang akses.
- **Release gate masih:** **NO-GO SQL CLOUD OVERTIME**, backup segar mencakup seluruh skema terkini + uji restore terisolasi + audit role/ACL/Auth/Storage + persetujuan Owner Cloud khusus. Jangan mengulang tes Postgres sintetis PR #181 yang sudah PASS.

---

### UI Dashboard Target Omzet — 3 tingkatan pencapaian (Owner, 26 November 2026)

**Keputusan Owner:** tombol `Atur target` membuka **popup kecil**, bukan form melebar dalam kartu. Isi terdiri dari **(1) Realisasi** omzet dari sistem (baca saja), **(2) Standard Operasional** target minimum bulanan, **(3) Target Bonus** target omzet bulanan yang lebih tinggi. Angka Rp40.000.000 dan Rp70.000.000 adalah **contoh batas** saat diskusi, **bukan target yang otomatis disetel**.

- **Merah:** realisasi di bawah Standard; **Hijau:** mencapai Standard tetapi belum Bonus; **Biru:** mencapai atau melewati Bonus. Warna **satu kesatuan**, bukan gradien tiga warna; kemajuan cincin dihitung terhadap Bonus dan dibatasi 100% secara visual.
- Dua input target hanya disimpan bila rupiah bulat positif dan **Bonus > Standard**; realisasi tidak bisa diedit dari popup. Dialog memiliki Batal, Simpan Target, pemberitahuan validasi/gagal simpan, dan tidak melakukan pembayaran bonus otomatis.
- **Batasan persistence saat ini:** fitur target lama sudah memakai `localStorage` **per browser**, belum tersinkron ke akun/LIVE Cloud. Versi baru mempertahankan sifat lokal itu; satu nilai target historis **dipertahankan sebagai referensi untuk ditinjau**, tidak dianggap kedua batas disetujui sampai Owner menyimpan dua target baru. Target yang sudah disetujui disimpan dalam key browser baru, sedangkan key lama **tidak dihapus**.
- **Sumber realisasi tidak diubah:** tetap dihitung dari baris pembayaran bulan berjalan seperti sebelum revisi UI. Tidak ada perubahan schema, finance calculation, tarif, bonus karyawan, RLS, atau publish.
- **Status:** perubahan kode dan tes dalam PR review khusus; **belum UAT visual**, belum dinyatakan sudah tampil di LIVE, dan **tidak ada angka default Rp40 juta/Rp70 juta**.

---

## 7. Pekerjaan berikutnya (tanpa mengulang PASS)

1. **Checkpoint utama dan panduan obrolan sudah masuk `main` melalui PR #173; lanjutkan pemeliharaan addendum §6A (12 revisi desain Lovable aktif; item UI-26-01 dicabut Owner) dan jangan menyebutnya sudah selesai sebelum ada bukti implementasi/UAT.**, jadikan satu pintu pembukaan obrolan baru; ubah status hanya berdasarkan bukti yang ada.
2. Tahap berikutnya fokus **desain** yang diminta Owner: mulai form Reservasi atau Daftar Transaksi berdasarkan pilihan pekerjaan saat sesi baru; **pilih satu layar per iterasi**, jaga handler/perizinan.
3. Jika implementasi desain dimulai, buat branch/PR khusus, review diff terfokus, test TypeScript/build/kontrak baru, lalu minta approval untuk **merge**; publish Lovable dan perubahan Cloud tetap meminta otorisasi terpisah.
4. UAT desain baru harus dilakukan di browser Owner/Receptionist pada versi yang benar; jangan menyebut CI atau sinkronisasi source sebagai PASS visual.
5. QRIS scan dengan HP, tombol WhatsApp langsung ke nomor, dan konversi Reservasi resmi adalah **gate terpisah**. Jika tombol WA tetap membuka Desktop tanpa chat tujuan, gunakan alur manual yang sudah terbukti, jangan kembali ke percobaan URL panjang.
6. Tidak ada pembersihan data UAT, SQL migration, reset, perubahan feature flag, pembayaran baru, atau publish tanpa izin Owner yang spesifik.

## 8. Hierarki dokumen dan batas pembacaan

- [Panduan obrolan baru](PANDUAN_MULAI_OBROLAN_BARU.md) → **dokumen ini** → [Alur Reservasi Satu Pintu](ALUR_RESERVASI_SATU_PINTU_20261125.md) → [Aturan Bisnis](02_ATURAN_BISNIS.md) → [Status Fitur](03_STATUS_FITUR.md) → [Riwayat Perubahan](04_RIWAYAT_PERUBAHAN.md) → dokumen UAT/gate khusus sesuai modul.
- Informasi lama dalam Buku Induk/Status Fitur/Riwayat yang diberi tanggal Oktober/12 Nov adalah **riwayat**, bukan pembatal status baru 26 Nov. Revisi lebih baru wajib ditulis sebagai addendum yang jelas, bukan diam-diam menghapus sejarah.
- **Acuan final adalah perubahan yang benar-benar terbukti:** keputusan Owner ≠ PR MERGED ≠ Lovable source sync ≠ build preview ≠ publish LIVE ≠ UAT nyata.

**Checkpoint selesai hanya setelah file ini dan panduan ada di GitHub `main`.** Jangan mengeklaimnya selesai ketika masih sebatas branch atau PR draft.

---

### Addendum UAT Status Kamar dan UI-26-02 — 26 November 2026 (Owner)

**UI-26-06 (Dashboard → Status Kamar):** Owner mengirim screenshot pukul 13:44 WIB yang memperlihatkan empty-state memanjang sampai footer, tanpa elemen Agenda, dengan enam indikator status terlihat dan panel Transaksi Terbaru tetap rapi. **PASS UAT visual hanya untuk kondisi daftar kosong.** PR #186 memperbaiki empty-state; [PR #190](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/190), merge `bc9e086f1c745d1702533c9d782b0135423402c0`, melanjutkan pengisian tinggi untuk daftar *berisi*. **Belum UAT visual ketika ada kamar terisi/Booking;** jangan membuat pembayaran atau transaksi baru untuk simulasi.

**UI-26-02 (popup Berhasil/Gagal):** Owner menyetujui merge tahap pertama pada obrolan 26 November. [PR #191](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/191) telah **MERGED** ke `main` pada commit `23d700b2afea9d78c4056d4811c6c35ca900d8fb`. Komponen reusable `src/components/action-result-dialog.tsx` dengan hasil hijau/merah, tema warm cream-gold, tombol **Tutup** tanpa X, terintegrasi **hanya** dengan aksi tambah/ubah/aktif/nonaktif pada Pengaturan → Rekening Owner. RPC, otorisasi Owner, bank account data, dan backend tidak diubah. Guard hanya melaporkan sukses sesudah penulisan RPC dan pembacaan ulang daftar berhasil; hasil meragukan tidak dinyatakan sukses.

**Bukti pengujian:** workflow GitHub Actions `B25 UI26-02 Action Result Dialog Review` dan `B25 Owner Settings Separate Finance and Payments` pada head PR #191 selesai **SUCCESS**, mencakup tes source, build, dan TypeScript. Ini **BUKAN UAT visual**.

**Lovable:** source setelah merge terverifikasi tersinkron ke `23d700b`, tetapi proyek masih `needs_attention / out_of_credits`. Status `is_published=true` tidak membuktikan kode baru sudah tersedia di LIVE; **tidak ada deploy/publish oleh pekerjaan ini**. **UI-26-02 status PARTIAL — code merged / UAT visual belum PASS; penerapan ke fitur lain tetap bertahap.** Popup hasil Check-in/Booking/Reservasi dan konfirmasi hapus/refund tidak diubah.

**Gate tetap berlaku:** NO-GO SQL Cloud Overtime karena backup/restore, tidak ada perubahan tarif, transaksi, data rekening LIVE, feature flags, role, atau aktivasi template tanpa persetujuan spesifik. 


---

### Addendum UI-26-02 tahap 2 — Profil Homestay, PR #192 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** pada percakapan Owner menyetujui secara eksplisit merge [PR #192](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/192) ke GitHub `main`. Merge **berhasil** (squash) dengan commit `a30c8311c33d386cb06cf5ed3fdf515727202d68`. Lingkup hanya integrasi `ActionResultDialog` pada `src/routes/pengaturan-profil-homestay.tsx`, kontrak uji `scripts/ui-26-02-profile-result.test.cjs`, dan update workflow `.github/workflows/b25-ui26-action-result-review.yml`. Komponen popup reusable dari PR #191 **tidak diubah**.

- **Pesan berhasil:** sesudah `b25_save_homestay_profile` berhasil dan `b25_read_homestay_profile` mengembalikan profil terbaru. Hasil yang belum pasti tidak dilaporkan sebagai sukses; tidak menyarankan pengulangan penulisan sembarangan.
- **Fungsi/role:** Owner saja; validasi nama, alamat, nomor, nama RPC dan pembacaan profil tetap. Toast sukses dan notice inline duplikat pada Profil Homestay diganti dengan satu dialog hasil.
- **Bukti kode/CI:** head PR `bc1e9ab075c0a094565c4cd28ee3027a2f8195b9` memiliki **16/16 workflow SUCCESS**, termasuk UI26-02 source guards, whole-app build/TypeScript dan regressi profil.
- **Lovable source:** tersinkron ke commit merge `a30c831` saat pemeriksaan. Namun status tetap `needs_attention / out_of_credits`; *source sync* bukan bukti preview/publish. Tidak dilakukan deploy/publish.
- **UAT visual & status:** **BELUM UAT visual** Profil Homestay dan Rekening Owner menggunakan versi baru. UI-26-02 **PARTIAL (dua halaman telah MERGED)**, bukan seluruh aplikasi. UAT berikutnya lakukan di preview yang benar tanpa mengganti data profil/rekening LIVE untuk tes. Konfirmasi sebelum hapus/refund, serta popup Check-in/Booking/Reservasi tetap tidak tersentuh.
- **Batas mutasi:** tidak ada SQL Cloud, keuangan, tarif, data profil asli, ataupun migrasi/feature flags. Gate backup/restore dan keputusan NO-GO SQL Overtime tetap.

**Tindak lanjut:** setelah preview dapat dibangun, verifikasi modal kedua halaman (sukses/gagal/close/role) secara aman; kemudian pilih satu subfitur Pengaturan lain untuk penerapan bertahap setelah meninjau handler, tanpa mengulang tes PASS.


---

### Addendum UAT Visual Popup Rekening Owner — 26 Nov 2026 14:06 WIB

Owner mengirim bukti screenshot **Pengaturan → Rekening Owner** dengan popup **“Rekening berhasil ditambahkan”**. **PASS visual hanya untuk varian hasil sukses tambah rekening**: panel terpusat warna warm cream-gold, overlay gelap, ikon sukses hijau, judul dan teks sesuai tindakan, tombol **Tutup** di bawah, tanpa tombol X. Bukti dicatat pada komentar UAT [PR #191](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/191).

**Belum diverifikasi dari screenshot:** hasil gagal, tindakan ubah/aktifkan/nonaktifkan rekening, tombol Tutup dapat digunakan, persistensi data sesudah reload, izin peran, versi commit build yang dilihat Owner, serta popup Profil Homestay PR #192. Jangan menyebut seluruh UI-26-02 telah UAT PASS hanya berdasarkan satu screenshot ini; status tetap **PARTIAL (kode dua halaman merged; visual sukses tambah rekening PASS)**. Tidak ada data rekening/PII disalin, tidak ada mutasi Cloud, transaksi, tarif, atau publish dalam pembaruan checkpoint.


---

### Addendum UI-26-02 tahap 3 — Manajemen Kamar, PR #193 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner secara eksplisit menyetujui merge PR #193 dalam percakapan 26 November 2026. [PR #193](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/193) **MERGED** ke GitHub `main`, squash commit `d75614d19fcd95389acd943fcbf665df4e487b84`.

**Lingkup kode:** `src/routes/pengaturan-manajemen-kamar.tsx` menggunakan komponen `ActionResultDialog` yang sudah dibuat di PR #191 untuk umpan balik hasil **Tambah Kamar, Ubah Kamar, Aktifkan, dan Nonaktifkan**, beserta penolakan validasi/pengaman. `scripts/ui-26-02-room-management-result.test.cjs` dan workflow `.github/workflows/b25-ui26-action-result-review.yml` diperbarui. Tidak ada perubahan nama/query write ke tabel rooms; aturan Owner, nomor/lantai, tipe kamar saat edit, dan pengaman kamar `occupied`, `check_in` atau `booking` aktif tetap dipertahankan. Pesan sukses hanya setelah write diakui dan daftar kamar berhasil di-refresh; kondisi tidak pasti meminta pemeriksaan dahulu.

**Bukti CI:** 17/17 GitHub Actions pada head PR `47c222cf598687c2a4959820d808239dc6a59085` berstatus **SUCCESS**, termasuk source contract UI26-02 (tahap 1–3), whole-app build, TypeScript, review manajemen kamar, dan pengaman paket. **Ini PASS kode/CI, bukan UAT browser.**

**Lovable:** sesudah merge, source terverifikasi sinkron pada `d75614d`, namun proyek masih `needs_attention / out_of_credits`. `is_published=true` bukan bukti versi merge telah dipublikasikan. Tidak ada publish/deploy dari pekerjaan ini.

**Status keseluruhan UI-26-02:** **PARTIAL**, implementasi kode di `main` untuk tiga subhalaman (Rekening Owner, Profil Homestay, Manajemen Kamar). **PASS UAT visual hanya popup sukses Tambah Rekening dari screenshot Owner sebelumnya.** UAT varian gagal, interaksi lain, Profil Homestay dan Manajemen Kamar masih belum dibuktikan. Jangan buat/edit/aktifkan/nonaktifkan kamar nyata, transaksi, atau mengubah pengaturan keuangan demi UAT tanpa persetujuan khusus.

**Batas:** Tidak ada perubahan SQL Cloud, finance, tarif, transaksi, rekening/profil/kamar LIVE, feature flags, role, atau publish. Gate NO-GO SQL Overtime/backup-restore tetap berlaku.

**Pekerjaan berikutnya:** cek popup tiga halaman pada preview/build yang benar saat tersedia; lanjut satu subfitur Pengaturan lain secara bertahap setelah audit handler dan guard, tanpa mengulang PASS.


---

### Addendum UI-26-02 tahap 4 — Minimum DP & Komisi, PR #194 MERGED (26 November 2026 WIB)

**Keputusan Owner:** Owner secara eksplisit menyetujui merge PR #194 pada obrolan 26 November 2026. [PR #194](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/194) berhasil **MERGED** (squash) ke `main`, commit `421a6d898f1ad800e5478c6a0d0770393db6476d`.

**Scope:** `src/routes/pengaturan-keuangan.tsx` menggunakan komponen `ActionResultDialog` dari PR #191 untuk tampilan hasil Simpan Konfigurasi **Minimum DP & Komisi**. `scripts/ui-26-02-finance-settings-result.test.cjs` menambah guard kontrak; `.github/workflows/b25-ui26-action-result-review.yml` diperluas. Dua RPC lama tetap `set_finance_settings` disusul `set_finance_commission_config`, tanpa mengubah nilainya, algoritme, urutan, hak akses Owner, komisi, atau tarif.

**Khusus hasil tidak atomik:** jika Minimum DP tersimpan namun Komisi gagal, tampilkan pesan jelas **“Konfigurasi tersimpan sebagian”**, bukan sukses penuh. Jika satu/both pembacaan ulang gagal, popup tidak mengklaim hasil sudah terverifikasi; Owner diminta memeriksa kembali sebelum mengulangi. Sukses hanya jika dua write tanpa error dan refresh kedua sumber tanpa error. Tidak ada retry otomatis, toast ganda, atau pesan backend mentah/PII.

**CI:** pada head `8914f533d5c6b395f177bf07af0de03457689376`, **17/17 workflow SUCCESS**, termasuk source contract UI26-02 tahap 1–4, whole-app build, TypeScript, dan review Owner Settings/finance. Ini **PASS kode/CI**, bukan UAT visual.

**Lovable:** source terverifikasi tersinkron pada `421a6d8` setelah merge, namun status proyek `needs_attention / out_of_credits`. Status `is_published=true` **bukan** bukti versi ini telah dipublish; tidak dilakukan publish/deploy.

**Status UI-26-02:** **PARTIAL** (kode sudah merged di empat halaman: Rekening Owner, Profil Homestay, Manajemen Kamar, Minimum DP & Komisi). Bukti PASS visual sebelumnya hanya untuk **popup sukses Tambah Rekening**; varian error, popup halaman lain, dan kemampuan tombol Tutup pada versi baru belum UAT. Tidak mengubah SQL Cloud, tarif, data minimum DP, komisi LIVE, pembayaran, transaksi, hak akses, ataupun menyalakan fitur baru. Gate backup/restore Overtime tetap **NO-GO**.

**Tindak lanjut:** UAT popup pada build yang tepat secara aman tanpa memodifikasi konfigurasi finance LIVE untuk pengujian; lanjut modul Pengaturan lain secara bertahap dengan audit handler terlebih dahulu.


---

### Addendum UAT Visual Minimum DP & Komisi — 26 Nov 2026 14:34 WIB

Owner mengirim screenshot hasil **Pengaturan → Minimum DP & Komisi** dengan pesan **“Minimum DP dan komisi berhasil disimpan”** (popup hijau). **PASS visual varian sukses**: panel cream-gold terpusat dengan overlay gelap, ikon centang hijau, judul dan deskripsi sesuai fungsi, tombol **Tutup** di bawah, tanpa tombol X. Bukti UAT juga tercatat pada komentar [PR #194](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/194).

**Batas bukti:** screenshot tidak membuktikan persistensi nilai pada reload, kondisi parsial DP berhasil/Komisi gagal, pesan error, tombol Tutup diklik, atau versi build/publish. Jangan mengubah pengaturan keuangan LIVE untuk mensimulasikan kegagalan. **UI-26-02 tetap PARTIAL**: kode empat halaman sudah MERGED; yang UAT visual PASS adalah popup sukses Tambah Rekening dan popup sukses Minimum DP & Komisi. Tidak ada perubahan SQL, finance, transaksi, data LIVE atau publish dalam pencatatan ini.

**Selanjutnya:** audit lalu perluas dialog ke satu halaman Pengaturan lain, menjaga aturan backend/empat template WA resmi dan tanpa aktivasi migrasi Overtime.


---

### Addendum UI-26-02 tahap 5 — Template WhatsApp, PR #195 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner menyetujui secara eksplisit merge [PR #195](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/195) pada percakapan 26 November 2026. PR **MERGED** ke GitHub `main` memakai squash commit `6d5ca78161dfe6942261ad3fbde51e6ec45a1613`.

**Lingkup perubahan kode:** `src/routes/pengaturan-template-whatsapp.tsx` memakai `ActionResultDialog` resmi untuk umpan balik penyimpanan Template WhatsApp; kontrak `scripts/ui-26-02-whatsapp-template-result.test.cjs` dan workflow `B25 UI26-02 Action Result Dialog Review` ditambahkan cakupannya. Toast berhasil/gagal lama di halaman tersebut diganti dengan dialog terpusat; komponen popup reusable dari PR #191 tidak berubah.

**Aturan tetap:** Empat tab resmi `Konfirmasi Reservasi`, `Pengingat Booking`, `Pengingat Waktu Habis`, `Pemberitahuan Overtime` tidak berubah. Kategori `PEMBERITAHUAN_OVERTIME` tetap **MENUNGGU BACKEND** bila capability RPC menolak. Tidak ada perubahan teks template, versi ACTIVE, validator, RPC, audit, aturan status reservasi sebelum pembayaran, pengiriman WhatsApp otomatis, ataupun charge overtime. Hasil **sukses** baru setelah RPC save diakui **dan** daftar versi berhasil dimuat ulang. Bila readback gagal atau hasil belum pasti, popup tidak mengklaim versi sudah terverifikasi dan meminta Owner memeriksa status sebelum mencoba ulang.

**Bukti CI:** head PR `eb4e12e3acbe60bca9c9487a83843cb05f72bbfc` memiliki **17/17 workflow SUCCESS**, termasuk `B25 UI26-02 Action Result Dialog Review` (kontrak tahap 1–5, build, TypeScript) dan `B25 WhatsApp Template Core Focused Gate`. **PASS kode/CI bukan UAT visual.**

**Lovable:** source tersinkron pada commit merge `6d5ca78`, tetapi proyek masih `needs_attention / out_of_credits`. `is_published=true` tidak membuktikan versi baru sudah tersedia pada situs LIVE. **Tidak ada publish/deploy oleh pekerjaan ini.**

**Status UI-26-02:** **PARTIAL** (implementasi kode di `main` untuk lima subfitur: Rekening Owner, Profil Homestay, Manajemen Kamar, Minimum DP & Komisi, Template WhatsApp). Bukti PASS visual yang telah disampaikan Owner hanyalah popup sukses **Tambah Rekening** dan popup sukses **Minimum DP & Komisi**; varian gagal/hasil parsial dan popup tiga subfitur lain belum UAT visual. Tidak ada perubahan SQL Cloud, data template atau pengaturan LIVE, finance, transaksi, tarif, hak akses, atau publish.

**Gate berikutnya:** Verifikasi popup lima subfitur pada build yang dapat dibuktikan tanpa memutasi template/finance/kamar LIVE hanya demi UAT. Pertahankan NO-GO migrasi Overtime hingga approval dan bukti backup/restore cukup.


---

### Addendum UI-26-02 tahap 6 — Pengumuman Owner, PR #196 MERGED (26 November 2026 WIB)

**Keputusan Owner:** Owner menyetujui secara eksplisit merge [PR #196](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/196) di percakapan pada 26 November 2026. Merge **berhasil** dengan squash commit `1955bb7075d7bc9280be64626a9600c6af0b8461`.

**Lingkup:** Pengumuman Owner `src/components/papan-informasi.tsx` menggunakan `ActionResultDialog` untuk **Tambah/Ubah/Hapus Pengumuman**. Hasil sukses mensyaratkan write ID dari Supabase lalu refresh yang membuktikan ID dan teks tersimpan, atau ID sudah hilang sesudah delete. Jika refresh gagal, stale, atau perubahan belum dapat diperiksa, popup secara eksplisit meminta verifikasi dan tidak mengklaim sukses. **Konfirmasi `window.confirm('Hapus pengumuman ini?')` sebelum DELETE tetap ada.** Tidak diubah aturan edit Owner, akses baca staf, batas karakter, atau rotasi.

**Inventaris:** dokumen baru `DOKUMEN_PROYEK/UI26_02_INVENTARIS_POPUP_20261126.md` membedakan hasil aksi, dialog konfirmasi sebelum tindakan, dan struk/receipt transaksi. Popup Booking, Check-in, refund, closing, Housekeeping, popup kamar terisi dan toast penyalinan WhatsApp **tidak diganti secara massal**. Tes kontrak `scripts/ui-26-02-announcement-result.test.cjs` dan workflow `B25 UI26-02 Action Result Dialog Review` telah diperluas.

**Bukti kode/CI:** pada head PR `dea918e3433b7e1ab8274b7cfb4d315f93b0670c`, seluruh **16/16 GitHub Actions SUCCESS** (termasuk tes UI26-02 tahap 1–6, whole-app build dan TypeScript). Ini **PASS kode/CI**, bukan bukti popup pengumuman sudah diuji di browser.

**Lovable:** source tersinkron dengan commit merge `1955bb7`, tetapi proyek masih `needs_attention / out_of_credits`. `is_published=true` tidak membuktikan versi terbaru sudah terpublikasi. **Tidak ada publish/deploy** dalam pekerjaan ini.

**Status UI-26-02: PARTIAL** — enam modul kode MERGED (Rekening Owner, Profil Homestay, Manajemen Kamar, Minimum DP & Komisi, Template WhatsApp, Kelola Pengumuman). Bukti UAT visual Owner **hanya** varian sukses Tambah Rekening dan varian sukses Minimum DP & Komisi. Varian gagal, hasil tidak pasti, popup pengumuman dan modul lain belum terverifikasi secara visual.

**Batas mutasi:** Tidak ada SQL Cloud, data Pengumuman nyata, pembayaran, transaksi, tarif, konfigurasi keuangan, Template ACTIVE, atau aktivasi Overtime. Gate backup/restore tetap **NO-GO**.

**Lanjutan:** setelah preview/build yang benar dapat diuji, lakukan UAT visual dan klik tombol Tutup tanpa memutasi data LIVE semata untuk pengujian. Jangan mengulang bukti PASS yang sudah ada.


---

### Addendum UI-26-02 tahap 7 — Browser Sintetis, PR #197 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner menyetujui merge PR #197 secara eksplisit dalam percakapan. [PR #197](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/197) telah **MERGED** (squash) ke GitHub `main` pada commit `910af9266031483227f1a39282858afc2d66506a`.

**Apa yang ditambahkan:** fasilitas UAT browser **sintetis** untuk komponen produksi `ActionResultDialog`. Halaman HTML QA, harness React dengan hasil dummy, server Vite lokal, skrip Chromium, workflow GitHub Actions, dan dokumentasi gate, seluruhnya **tanpa mengubah komponen popup operasional atau enam halaman aplikasi**. Pengujian tidak memakai autentikasi, SDK Cloud, pembayaran, transaksi, ataupun data nyata.

**Bukti pengujian:** head PR `19074713d8e5a52f8443c2d74636ad121b444c17` memiliki **15/15 workflow SUCCESS**, termasuk workflow `B25 UI26-02 Synthetic Browser UAT` run `45779087499`, job `139769866409`. Log Chromium menegaskan **PASS desktop 1280×800** dan **PASS mobile 375×812** untuk pembukaan dialog sukses/gagal, judul dan deskripsi, ikon hijau/merah, warm cream, satu tombol **Tutup**, penutupan lewat klik Tutup/Escape, dan batas lebar viewport. Browser memblokir permintaan nonlokal. Screenshot sintetis disimpan dalam artifact GitHub Actions `b25-ui26-synthetic-browser-evidence` ID `15097108049` (retensi tujuh hari).

**Makna PASS:** bukti **interaksi komponen di browser sintetis**, bukan UAT integrasi keenam halaman ataupun penyimpanan data pada akun Owner. Kasus gagal/parsial di RPC, persistensi sesudah reload, status publikasi dan identitas build LIVE **belum terverifikasi**. Jangan membuat transaksi, mengubah komisi/DP, menghapus pengumuman, atau mengaktifkan template hanya untuk menguji popup.

**Lovable:** source project tersinkron ke commit merge `910af92`, tetapi status proyek masih `needs_attention / out_of_credits`; `is_published=true` tidak berarti versi ini dipublikasikan. **Tidak dilakukan deploy/publish atau perubahan SQL Cloud**. Gate Overtime tetap NO-GO.

**Status UI-26-02:** **PARTIAL** — enam modul popup code MERGED + komponen browser sintetis PASS, sementara UAT LIVE tetap belum lengkap. Bukti screenshot Owner sebelumnya hanya PASS visual sukses Tambah Rekening dan sukses Minimum DP & Komisi. Tidak mengulang checkpoint PASS tersebut.


---

### Addendum UI-26-02 tahap 8 — Minimum DP & Komisi, PR #198 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner menyetujui secara eksplisit merge [PR #198](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/198). PR telah **MERGED** ke GitHub `main` menggunakan squash commit `fce136a5aed1a68f0264f7e8fc2d82b67510c716`.

**Lingkup:** logika umpan balik penyimpanan keuangan non-atomik dipisahkan ke fungsi `resolveFinanceSettingsOutcome` di `src/lib/finance-settings-outcome.ts` agar dapat diuji dengan callback lokal. Rute Owner `src/routes/pengaturan-keuangan.tsx` tetap memakai dua RPC asli `set_finance_settings` lalu `set_finance_commission_config` pada urutan lama, batas validasi, opsi komisi, pembatasan Owner dan satu dialog resmi. Tidak ada perubahan SQL Cloud, rumus, tarif, nilai Minimum DP/komisi, ataupun fungsi pembayaran.

**Bukti QA:** head PR `fffe9af80df10e7e46c0cc35ac3c26341d0017c9` **17/17 GitHub Actions SUCCESS**, termasuk build dan TypeScript. Tes `scripts/ui-26-02-finance-outcome-runtime.test.ts` menjalankan **8/8 skenario sintetis PASS** dengan stub: dua write & reread sukses, input DP tidak valid, RPC pertama gagal, DP diterima/Komisi gagal, hasil parsial+reread gagal, dua write diterima+reread gagal, exception tidak pasti, dan tidak ada retry otomatis. Kontrak source tetap memeriksa urutan kedua RPC serta guard. **Simulasi bukan bukti hasil RPC LIVE** dan tidak perlu membuat transaksi atau mengubah setting keuangan asli untuk UAT.

**Status Lovable:** source tersinkron pada commit merge `fce136a`; proyek masih `needs_attention / out_of_credits`. Nilai `is_published=true` tidak membuktikan bahwa versi tersebut sudah terpublikasi. **Tidak ada publish/deploy** dalam pekerjaan ini.

**Status keseluruhan UI-26-02:** **PARTIAL** — kode popup enam modul sudah merged, Chromium popup sintetis desktop/mobile PASS (PR #197), dan delapan jalur feedback keuangan tersimulasi PASS (PR #198). UAT integrasi di enam modul, persistensi setelah reload, penanganan gagal parsial secara nyata serta identitas build LIVE tetap belum dibuktikan. Bukti screenshot Owner yang sudah PASS visual untuk **sukses Tambah Rekening** dan **sukses Minimum DP & Komisi** tidak diulang.

**Gate tetap:** tidak ada mutasi SQL Cloud, dana/transaksi, nilai keuangan LIVE, kamar, Booking, Pengumuman asli atau Template ACTIVE; aktivasi Overtime tetap NO-GO sampai bukti backup/restore dan persetujuan khusus.


---

### Addendum UI-26-02 tahap 9 — Persistensi Minimum DP & Komisi, PR #199 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner menyetujui merge [PR #199](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/199) secara eksplisit (“ok gasss”). PR **MERGED** ke GitHub `main` melalui squash commit `d78d24bd13e95635176fadf47a1f5673ee7e66ed`.

**Temuan:** hasil sukses RPC dan refresh saja belum membuktikan nilai Minimum DP serta Komisi yang terbaca identik dengan konfigurasi yang diminta Owner. PR #199 menambahkan verifikasi baca ulang nilai sebelum popup hasil sukses penuh.

**Lingkup perubahan:** `src/lib/finance-settings-readback.ts` berisi pembanding pure mode dan nominal Minimum DP serta konfigurasi Komisi mode OFF/PERCENTAGE/PER_ROOM. `src/lib/finance-settings-outcome.ts` meminta `verifyPersisted` yang cocok setelah dua write diakui dan refresh berhasil sebelum menampilkan success. `src/routes/pengaturan-keuangan.tsx` melakukan query SELECT read-only untuk membandingkan nilai terakhir yang terbaca dengan snapshot formulir saat Simpan. Jika berbeda atau tidak terverifikasi, popup meminta pemeriksaan, bukan mengklaim sukses. **RPC penulisan `set_finance_settings` lalu `set_finance_commission_config`, role Owner, validasi, angka, dan aturan tarif/komisi tidak diubah**. Tidak ada retry otomatis.

**Bukti CI:** head PR `8fcb563641c61b5134d339676f79dbebd849a05f` memiliki **17/17 workflow SUCCESS** tanpa failure/pending, termasuk build dan TypeScript, **10/10 simulasi runtime** logika hasil serta **12/12 simulasi pembanding** nilai persisten. Bukti ini bersifat **pengujian sintetis**, bukan UAT penyimpanan database LIVE.

**Lovable:** source project terverifikasi sinkron dengan merge `d78d24b`, namun status masih `needs_attention / out_of_credits`. `is_published=true` tidak membuktikan commit terbaru tersedia di aplikasi publik. **Tidak ada publish/deploy oleh pekerjaan ini.**

**Status UI-26-02 tetap PARTIAL:** enam modul popup berada di `main`; uji komponen Chromium sintetis dan logika finance PASS. Bukti screenshot Owner yang sudah PASS visual hanya sukses Tambah Rekening serta sukses Minimum DP & Komisi. UAT integrasi ke LIVE, validasi data setelah reload dengan sumber nyata, versi publish, dan seluruh jalur gagal/parsial belum diselesaikan. Jangan mengulang PASS, membuat transaksi, memodifikasi DP/Komisi real, template, pengumuman atau SQL Cloud hanya untuk uji. Gate Overtime masih NO-GO.


---

### Addendum UI-26-02 tahap 10 — Profil Homestay PR #200 MERGED (26 November 2026 WIB)

**Keputusan Owner:** Owner secara eksplisit menyetujui merge PR #200 dalam percakapan (“ok boleh”). [PR #200](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/200) telah **MERGED** ke `main` dengan squash commit `d9c584f833a96920774228ef8abab853893b2e6b`.

**Tujuan dan lingkup:** memperkuat popup hasil **Pengaturan → Profil Homestay**. Sebelumnya respons `b25_save_homestay_profile` dan `b25_read_homestay_profile` berhasil sudah cukup untuk memunculkan popup sukses meskipun isinya belum dibandingkan. Kini helper pure `src/lib/homestay-profile-readback.ts` membandingkan **business_name, address, phone, whatsapp** dengan nilai yang dikirim Owner. Bila pembacaan ulang berhasil tetapi nilai berbeda, formulir mengikuti data terakhir yang dibaca, sementara popup **Periksa kembali perubahan profil** muncul; sukses hanya bila keempat nilai cocok. Tidak mencetak kontak/data sensitif di log.

**Backend & akses:** satu write RPC `b25_save_homestay_profile` serta dua pemanggilan read RPC `b25_read_homestay_profile` (saat load dan sesudah save) tetap; hanya Owner di luar Training dapat menyimpan. Validasi form, batas input, komponen ActionResultDialog, fungsi lain, SQL Cloud, dan data profil LIVE tidak diubah. Tidak ada retry otomatis.

**Bukti CI:** head PR `39e831296c2956698f57dcd61e7e334576457f87` menyelesaikan **16/16 GitHub Actions SUCCESS** tanpa failure/pending, termasuk **12 source guards Profil Homestay, 10/10 tes perbandingan readback sintetis, full-app build dan TypeScript**. Kegagalan awal regex tes di branch sudah diperbaiki sebelum CI akhir PASS. Bukti ini bukan UAT persistensi profil LIVE.

**Lovable:** source telah tersinkron ke commit `d9c584f`, tetapi proyek masih `needs_attention / out_of_credits`. `is_published=true` tidak membuktikan build baru sudah dipublikasikan. **Tidak ada publish/deploy**.

**Status UI-26-02:** **PARTIAL**, enam modul popup kode MERGED; Chromium sintetis dan kontrak/readback untuk keuangan + profil PASS. Bukti visual Owner sebelumnya hanya popup sukses Tambah Rekening dan Minimum DP & Komisi. UAT integrasi halaman Profil Homestay serta hasil readback dengan data nyata, jalur gagal, identitas build/publish LIVE tetap belum terverifikasi. Jangan mengulang tes PASS, mengubah data asli, membuat transaksi/Booking, atau menyalakan Overtime untuk sekadar UAT.

**Langkah selanjutnya:** audit guard readback pada `Pengaturan → Rekening Owner` untuk tambah/ubah/aktif/nonaktif menggunakan data sintetis, tanpa mengubah rekening nyata. Merge/deploy perubahan lanjutan harus melalui gate tersendiri.


---

### Addendum UI-26-02 tahap 11 — Rekening Owner PR #201 MERGED (26 November 2026 WIB)

**Persetujuan Owner:** Owner menyetujui secara eksplisit merge [PR #201](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/201) dalam percakapan (“boleh”). PR **MERGED** (squash) ke GitHub `main` dengan commit `bac5f497acaabf32ccc016fa0c1c5ba8b20052b3`.

**Tujuan/lingkup:** pengamanan popup sukses **Pengaturan → Rekening Owner** untuk Tambah/Ubah/Aktifkan/Nonaktifkan. Sebelumnya RPC `upsert_finance_bank_account` yang sukses dan `banks.refresh()` saja dianggap cukup tanpa membandingkan nilai yang tersimpan. Definisi fungsi dalam `supabase/migrations/20261015000000_finance_foundation.sql` mengembalikan UUID. Sekarang halaman `src/routes/pengaturan-rekening-owner.tsx` melakukan SELECT read-only `finance_bank_accounts` berdasarkan ID balikan RPC, lalu helper pure `src/lib/owner-bank-readback.ts` memastikan **id, bank_name, account_name, account_number, logo_key, active** cocok dengan tindakan Owner. Jika ID, status atau data tidak cocok / tak terbaca, popup **tidak mengklaim sukses**; pengguna diminta memeriksa sebelum mengulangi. Form tidak direset sebelum hasil terverifikasi; tidak ada retry otomatis maupun detail rekening dalam pesan popup.

**Aturan tetap:** satu nama RPC lama dipanggil di masing-masing jalur save/toggle; Owner-only di luar Training, validasi nomor rekening 5–30 digit, nama bank/pemilik, dan kontrol busy tidak diubah. Tidak ada SQL/migrasi, perbaikan komisi, transaksi, pembayaran, perubahan rekening sungguhan ataupun publish.

**Bukti CI:** head PR `5b48fcb2580ed69e7ca8c7a2451a79328b1a569e` memiliki **17/17 GitHub Actions SUCCESS**, termasuk **15 source guards popup**, **14/14 kasus verifikasi rekening sintetis**, full-app build dan TypeScript. Bukti ini **PASS source/simulasi**, bukan verifikasi mutasi rekening pada LIVE.

**Lovable:** source sinkron pada merge commit `bac5f49` saat diperiksa; proyek tetap `needs_attention / out_of_credits`. `is_published=true` tidak berarti commit terbaru sudah dipublikasikan. **Tidak ada deploy/publish** selama pekerjaan ini.

**Status UI-26-02 tetap PARTIAL:** kode popup enam modul MERGED; komponen Chromium sintetis, finance readback dan profil, dan Rekening Owner readback sintetis PASS. UAT visual Owner sebelumnya hanya sukses Tambah Rekening dan sukses Minimum DP & Komisi, bukan bukti seluruh jalur gagal/mismatch, persistensi LIVE, atau versi aplikasi published. Jangan mengubah rekening, profil, keuangan, kamar, booking, pengumuman, template, SQL Cloud, atau transaksi hanya untuk UAT.

**Pekerjaan berikutnya:** pilih modul selanjutnya untuk audit hasil baca ulang dan guard yang benar-benar belum PASS, tanpa mengulang tes sukses yang telah dicatat. Status Gate Overtime SQL tetap NO-GO.


---

### Addendum LIVE UAT NO9 — Reset Empat Tamu Demo dan Dua Closing FINAL (26 November 2026)

**Persetujuan Owner:** Owner meminta menghapus keempat tamu demo **beserta transaksi/riwayatnya**, lalu memberi persetujuan eksplisit untuk mereset **dua sesi kas FINAL 23 November 2026**, termasuk closing/setoran/pengeluaran, **dengan syarat semua isi terbukti simulasi**. Operasi dilakukan pada database Lovable Cloud **LIVE Baturaden 25 Homestay**, **bukan** proyek Supabase Staging yang berbeda.

**Target tamu berdasarkan nama + empat digit WA (identitas lengkap tidak ditulis ulang di dokumen):**
- Lato (0310): sebelumnya terhapus permanen dari tabel operasional bersama dua penawaran (DRAFT/SENT) dan event penawaran terkait; tanpa transaksi.
- UAT NO9 BOOKING 20261123 (9001): transaksi `BTRDTRX-000032` check_out.
- UAT NO9 CANCEL 20261123 (9003): transaksi `BTRDTRX-000034` cancelled.
- UAT NO9 WALKIN 20261123 (9002): transaksi `BTRDTRX-000033` check_out.

**Preflight nyata:** ketiga transaksi punya total **5 pembayaran Rp188.000**, **1 refund Rp1.000** sumber `OWNER_FUNDS`, catatan tamu, ID idempotency, booking event dan riwayat HK (2 jobs, 4 history, 2 checklist). Kedua sesi kas `FINAL` tanggal 2026-11-23 berisi persis kelima pembayaran itu (tanpa pembayaran transaksi lain), dua pengeluaran kategori `DEMO WORK` masing-masing Rp10.000 dengan catatan simulasi/tanpa uang nyata, satu setoran Rp10.000 bertanda `UAT NO9 SIMULASI`, tiga alokasi closing, serta dua audit hitung fisik yang alasan closing-nya juga eksplisit simulasi tanpa uang nyata. **Koreksi:** angka Rp238.000 yang sempat dikatakan dalam percakapan adalah salah penjumlahan; data pembayaran terverifikasi **Rp188.000**.

**Pengaman dan backup:** sebelum menghapus transaksi/closing, dibuat backup pemulihan **37 row / 17 tabel yang berisi data** di tabel privat `b25_maintenance_private.demo_reset_backup_20261126` (tidak ada akses schema untuk `anon` atau `authenticated`, RLS tabel aktif). Ini backup privat untuk pemulihan, **bukan data operasional aplikasi**; jangan menghapus tanpa keputusan pemeliharaan tersendiri. Semua pemilihan baris dibatasi UUID target, dihitung dan diperiksa sebelum pemrosesan.

**Eksekusi reset LIVE:** Satu blok SQL atomik berisi pemeriksaan identitas UAT, jumlah pembayaran, pengeluaran, setoran, refund, closing dan dependencies; penghapusan hanya baris target dalam 25 tabel relasi yang diperiksa (termasuk tabel tanpa baris). Trigger pembatas mutasi pembayaran transaksi tertutup, audit closing append-only, dan sesi kas FINAL **dinonaktifkan hanya di dalam transaksi reset**, kemudian **diaktifkan kembali sebelum commit**. Bila salah satu pengaman/jumlah tidak cocok, seluruh transaksi rollback; percobaan yang gagal sebelumnya sudah rollback tanpa penghapusan parsial. **Tidak ada perubahan permanen pada definisi trigger, fungsi, RLS atau aturan bisnis aplikasi.** Penghapusan tidak menyentuh status/daftar kamar, harga, komisi, rekening Owner, maupun data tamu lain.

**Bukti setelah reset dari query LIVE:** **0/4 profil tamu target tersisa; 0/3 transaksi target; 0 pembayaran/refund target; 0/2 sesi kas FINAL target; 0 setoran, pengeluaran, audit closing, alokasi sesi, guest notes, idempotency, booking events serta riwayat HK target.** Ketiga trigger khusus terverifikasi `tgenabled='O'` (aktif). Backup privat tetap **37 row / 17 tabel**, akses `anon` dan `authenticated` ke schema = false. Total database operasional sesudah reset: **9 tamu lainnya, 0 transaksi, 0 pembayaran, 0 sesi kas**. Angka ini bukan jaminan seluruh data lain adalah data asli; hanya empat tamu yang disebut Owner yang diproses.

**Status:** **DONE — data demo yang diminta telah dibersihkan dan diverifikasi di tabel operasional LIVE**. Ini reset data UAT, bukan pengujian popup UI-26-02 dan **bukan** izin publish Lovable/merge PR/aktivasi SQL Overtime. Owner dapat menyegarkan halaman Daftar Tamu dan mulai menginput tamu asli. Sesi kas operasional baru perlu dibuka sesuai prosedur ketika mulai menerima pembayaran. Backup privat perlu keputusan retensi/penghapusan terpisah setelah verifikasi operasional.


---

### Addendum Daftar Tamu — Kolom Alamat & Format Input PR #202 MERGED (26 November 2026 WIB)

**Instruksi Owner:** Owner meminta ChatGPT langsung memperbaiki kode pada GitHub dari dua screenshot Daftar Tamu dan Popup Tambah Tamu, bukan hanya memberi instruksi ke Codex/Lovable. [PR #202](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/202) **MERGED** (squash) ke `main`, commit `36ce46ed660624719c4cb79189f9f49311afa05a`.

**Lingkup implementasi** (kode saja):
- Tabel `src/routes/tamu.tsx` berisi **7 kolom**: No. | Nama Tamu | **Alamat** | WhatsApp | Kunjungan | Status | Aksi. Alamat adalah data `guests.address` existing, fallback `—`; teks panjang ditruncate dengan tooltip. Lebar kolom dan CSS penekanan angka Kunjungan diperbaiki pada `src/components/tamu.css`.
- Popup **Tambah/Edit Tamu**: nama otomatis uppercase saat mengetik, blur, dan disimpan. Alamat diberi kapital awal kata pada blur dan saat disimpan; spasi berulang dirapikan, RT/RW tetap uppercase.
- Input WA otomatis membersihkan spasi, tanda hubung, kurung, dan titik saat mengetik/paste/blur/save. `+62 856-5980-8499`, `+62 856 5980 8499` menjadi `+6285659808499`; `0856 5980 8499` menjadi `085659808499`; awalan `08` tidak diam-diam dikonversi ke `+62`. Input `628...` tanpa plus juga diterima dan dirapikan menjadi `+628...`.
- Pemeriksaan duplikat didasarkan pada nomor kanonik agar dua format `+62` dan `08` dipahami sebagai nomor yang sama. Validasi format dan digit berjalan sebelum insert/update. Jalur tambah catatan saja **tetap hanya mengubah catatan**, tidak mengubah identitas. Tidak ada pembaruan massal tamu lama maupun perubahan normalisasi WhatsApp global.
- Helper baru `src/lib/guest-entry-format.ts`, test runtime `scripts/guest-entry-format.test.ts`, test source UI `scripts/guest-entry-ui-contract.test.cjs`, workflow `B25 Guest Entry Format and Address Column Review`.

**Bukti kode:** 16/16 workflow GitHub Actions SUCCESS di head PR `719c9a4ea33bb3d851da2b1c24092e9a4f7f8fde`, termasuk tes input sintetis, struktur UI, full-app build dan TypeScript. **PASS CI bukan bukti UAT visual**.

**Lovable:** metadata source project sudah tersinkron pada commit merge `36ce46e`, tetapi proyek masih `needs_attention / out_of_credits`. `is_published=true` **tidak membuktikan** bahwa perubahan terbaru sudah tampil di aplikasi yang dipublikasikan. Tidak dilakukan publish/deploy dan tidak ada perubahan data tamu LIVE, SQL Cloud, kamar, transaksi, harga, pembayaran, atau Overtime oleh perbaikan ini.

**UAT berikutnya:** setelah tersedia build yang benar, Owner dapat melihat kolom Alamat dan mengetes format input Tambah/Edit dengan data tamu **asli ketika memang akan disimpan**, tanpa membuat atau menghapus record demo semata demi UAT. Pertahankan status UAT visual **BELUM PASS** sampai ada bukti.


---

### Addendum Tabel Tamu Rata Tengah & 14 Nama Kapital — PR #203 (26 November 2026)

**Permintaan Owner:** merapikan layar Daftar Tamu dari screenshot: seluruh isi tabel harus **rata tengah**, font **Alamat** setebal Nama Tamu, dan seluruh nama tamu saat ini yang belum kapital harus diubah menjadi **HURUF KAPITAL SEMUA** di data yang tersimpan, bukan sekadar CSS.

**Kode (GitHub):** [PR #203](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/203) **MERGED** ke `main` (squash commit `030b701bdf16866914cdb593d49f35acc21d4688`). `src/routes/tamu.tsx` menghapus `text-left` dari sel Nama/Alamat dan memusatkan teks; `src/components/tamu.css` menetapkan sel center horizontal/vertical dan font Nama/Alamat sama (`15px`, `700`). Tetap tujuh kolom No. / Nama / Alamat / WhatsApp / Kunjungan / Status / Aksi; tidak mengubah halaman selain tabel tamu, fungsi input pada PR #202, data/history pembayaran, atau schema.

**Bukti CI:** final PR head `0efffa34d3e2021232b3465f87a5874aff62f88b`, **16/16 workflow SUCCESS** termasuk contract UAT source (perataan tabel 8/8, format Tambah/Edit), full-app build dan TypeScript. Source/CI PASS **bukan bukti bahwa versi frontend baru sudah published**.

**Tindakan data LIVE (diberi izin Owner langsung):** terhubung ke database Lovable LIVE Baturaden 25 Homestay, membaca 14 row `public.guests`; **13 nama lama** belum uppercase, satu nama `BISMA` sudah kapital. Update dibatasi **UUID tamu dan nama sebelumnya yang tepat**, disertai verifikasi expected count (13) dan transaction rollback jika mismatch. Hanya kolom `full_name` yang berubah; `address`, `phone`, `notes`, ID, riwayat, dan atribut tamu lain tidak diubah. Final SELECT: **14/14 nama uppercase, 0 non-uppercase**. Backup pemulihan privat `b25_maintenance_private.guest_name_case_backup_20261126` berisi 13 old/new name+id, tanpa akses schema untuk `anon` atau `authenticated` (RLS aktif). Hapus backup hanya berdasarkan keputusan retensi terpisah. Database action sudah berlaku langsung, tidak tergantung deploy frontend.

**Lovable source/publish:** seusai merge, proyek masih `needs_attention/out_of_credits`; saat pengecekan awal source belum menunjukkan merge commit #203, dan `is_published=true` bukan bukti build baru tayang. **Tidak ada publish/deploy**. Setelah sinkronisasi source dan kemampuan publish pulih, diperlukan UAT visual tabel pada versi yang benar. Jangan menyatakan CI PASS sebagai UAT LIVE.


---

### Addendum Daftar Tamu — Tipografi Seimbang PR #204 MERGED (26 Nov 2026)

**Arahan Owner:** dari screenshot terkini Owner menyetujui perubahan kecil tipografi Daftar Tamu. ChatGPT diminta mengimplementasikan langsung di GitHub tanpa meminta Owner menyalin kode. **[PR #204](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/204) MERGED** ke `main`, squash commit `a9b1cbf414502cf12f7f7cedf5f4dd3940fc99b9`.

**Hasil frontend:** hanya hierarki tipografi utama pada `src/routes/tamu.tsx` dan `src/components/tamu.css`: **Nama Tamu 15px/600**, **Alamat 14px/500**, **WhatsApp 14px/500**, **Kunjungan 15px/600**, **header tabel 13px/600**. Semua isi tetap centered secara horizontal/vertikal, dengan tujuh kolom, ukuran tabel, jarak antarbaris, warna hitam–emas–warm white, dan tombol aksi tetap. Normalisasi nama/alamat/WhatsApp pada Tambah/Edit dari PR #202 serta uppercase data LIVE dari checkpoint sebelumnya tidak diulang dan tidak diubah.

**QA:** tes kontrak `scripts/guest-table-center-alignment.test.cjs` dan `scripts/guest-entry-ui-contract.test.cjs` disesuaikan dengan hierarki visual baru. Workflow khusus `B25 Guest Entry Format and Address Column Review` **PASS** pada head `280f4e1d8633cc9f413681007415d02309ec1ef1`, termasuk tes formatter, full-app build dan TypeScript. Saat keputusan merge tercatat **15/16 workflow GitHub SUCCESS, 0 failed**, dengan **1 workflow unrelated `B25 No7 housekeeping RPC least privilege` masih in_progress di setup `apt-get update -qq`**; **jangan klaim 16/16** sampai selesai. Owner tidak diminta mengulang tes yang sudah PASS.

**Lovable:** source project tersinkron ke merge commit `a9b1cbf` tetapi proyek tetap `needs_attention / out_of_credits`. `is_published=true` bukan bukti revisi baru telah diterapkan ke versi situs yang dipublikasikan; **tidak dilakukan publish**. Dibutuhkan bukti UAT visual versi yang benar untuk menutup gate tampilan. **Tidak ada perubahan SQL Cloud, data tamu LIVE, sesi kas, transaksi, tarif, harga, atau Hak Akses** akibat PR ini.


---

### Addendum Kapitalisasi Otomatis Semua Form — PR #205 MERGED (26 November 2026)

**Permintaan Owner:** setelah melihat kolom Alamat popup Tambah Tamu belum menggunakan huruf kapital pada saat karakter pertama diketik, Owner meminta **semua kolom teks bebas di semua fitur otomatis menggunakan huruf kapital pada awal pengetikan**, bukan hanya setelah keluar field. Permintaan diminta ChatGPT implementasikan langsung di kode GitHub.

**Implementasi:** [PR #205](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/205) **MERGED** ke `main` dengan squash commit `5e386ff813f0cd7234f82226f7423dd3d8b9b8ec`. Listener native `input` pada `document` dipasang di `src/routes/__root.tsx` dan didefinisikan pada `src/lib/live-auto-capitalization.ts`. Listener berjalan sebelum onChange React controlled form, menggunakan native prototype value setter dan memelihara selection/caret sehingga nilai React state tetap benar. Untuk kolom teks bebas: huruf pertama otomatis kapital pada tiap input/paste; untuk kolom berlabel Alamat/Address/Street: kapital awal setiap kata tanpa menghilangkan spasi saat user mengetik. Kolom Alamat di `src/routes/tamu.tsx` juga menggunakan helper langsung pada `onChange`, mempertahankan formatter pada blur/Simpan yang telah ada.

**Pengecualian fungsional:** password, email, tel/WhatsApp, angka/numerik, tanggal/waktu, URL, search/filter, referensi dan kode, template WA, field readonly/disabled, dan field dengan atribut eksplisit `data-auto-capitalize="off"` **tidak** diubah. Nama Tamu masih di-uppercase semua oleh aturan spesifik sebelumnya. Tidak ada perubahan input teknis atau DB, termasuk kontak/akun, token, transaksi dan keuangan.

**Bukti testing:** head `c2c7e834d31c019056bf39b734badf5160f76f08` mencapai **17/17 workflow GitHub Actions SUCCESS** (0 failed/pending). Workflow khusus `B25 Live Auto Capitalization — Forms Review` lulus: (a) 12/12 tes formatter pure, 7 source guard dan regresi guest entry, (b) build seluruh aplikasi dan TypeScript, (c) **Chromium desktop 1280×800 dan mobile 375×812 nyata PASS** pada React-controlled inputs untuk pengetikan karakter pertama, paste alamat multi kata, catatan, update state React, caret tengah, dan field teknis tidak berubah. Browser QA hanya simulasi localhost tanpa Cloud/SQL; bukti log screenshot sebagai artifact GitHub Actions, bukan UAT LIVE.

**Lovable:** sesaat sesudah merge, metadata source project masih menunjuk commit checkpoint sebelumnya `72d9306` dan status `needs_attention / out_of_credits`; source sync mungkin terlambat. Status `is_published=true` tidak membuktikan aplikasi publik sudah memakai commit baru. Tidak ada publish Lovable dari pekerjaan ini. **UAT visual LIVE tetap PENDING** sampai commit yang benar tersedia/dipublikasikan dan Owner membuktikan perilaku. Tidak ada data tamu asli atau operasional yang diubah.


---

### Addendum Detail Tamu PR #206 — audit masih HOLD SQL Cloud (26 November 2026)

**Permintaan Owner (berdasarkan screenshot):** Detail Tamu harus memiliki tombol **Perbarui** dan histori perubahan profil (alamat, nomor WhatsApp, nama, dan petugas/waktu), serta seluruh informasi di detail mesti berdasarkan data nyata dan tindakan yang berfungsi.

**Implementasi kode disiapkan:** [PR #206](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/206) status **DRAFT / BELUM MERGED** pada head `30c42041314fb65e226f1fccd611317c57744799`. Kode UI menambah Perbarui, tab Riwayat Perubahan dengan old/new/aktor/WIB, category notes Umum/Preferensi/Perhatian/Lainnya, alamat & WA/email nyata, WhatsApp action, status kunjungan dari data Booking/Check-in/Checkout, total transaksi sebagai jumlah, preferensi berdasarkan kunjungan, Booking yang sudah selesai tetap dalam riwayat, dan Check-out hanya dari waktu aktual. Desain premium cream–gold dipertahankan.

**Bukti QA:** **19/19 GitHub Actions SUCCESS** (0 failed/pending), termasuk build/TypeScript, tes source+pure UI, regresi Guest Entry/Live Auto Capital, dan migrasi/triggers/RLS/RPC dites menggunakan PostgreSQL 16 **ephemeral lokal GitHub**; tidak ada data tamu LIVE yang dimodifikasi. Pengaman edit optimistik membandingkan `updated_at`; edit profil tidak dilakukan bila histori belum siap.

**SQL baru yang belum diterapkan:** `supabase/migrations/20261126190000_guest_profile_history_notes.sql` membuat kolom email opsional `guests.email`, tabel `guest_profile_history` dengan kebijakan SELECT/RLS mengikuti izin tamu dan penulisan hanya oleh trigger, serta `guest_notes.note_type` dan RPC `b25_add_guest_categorized_note` terotorisasi. Histori mulai merekam **perubahan yang terjadi setelah migrasi**, bukan riwayat masa lalu yang nilainya tidak diketahui. Query read-only LOVABLE LIVE membuktikan seluruh komponen skema baru **belum ada** saat checkpoint ini.

**KEPUTUSAN GATE:** sesuai aturan Owner lama, **jangan apply SQL Cloud atau merge/publish perubahan yang bergantung pada skema sebelum izin SQL khusus dan preflight/backup**. Tombol Perbarui sengaja disabled ketika histori gagal dimuat. Lovable masih `needs_attention/out_of_credits`, source proyek masih commit lama `08dac72`, dan fakta `is_published=true` bukan bukti kode PR ini tayang. UAT visual + integrasi LIVE tetap **BELUM PASS**.

**Langkah berikut:** minta izin Owner untuk aktivasi **migrasi SQL khusus histori dan kategori catatan Tamu**; setelah persetujuan, pastikan preflight/backup dan rollback, apply terbatas, verifikasi guard/RLS, baru merge PR #206 dan lanjut publish/UAT saat Lovable dapat dipakai. Tidak mengubah transaksi, sesi kas, DP, komisi, tarif, atau Overtime.


---

### Addendum Aktivasi SQL Detail Tamu — PR #206 MERGED (26 November 2026, persetujuan Owner)

**Izin Owner**: `ok lanjut` setelah ditanya khusus untuk migrasi SQL Histori Perubahan, Email Opsional, dan Kategori Catatan pada Detail Tamu. Aktivasi dilakukan langsung lewat koneksi Lovable SQL Cloud untuk project `Pixel Perfect Homestay Hub` (Baturaden 25 Homestay), **bukan** dengan mengubah transaksi tamu/keuangan.

**Preflight dan backup:** data baseline ternyata **47 profil tamu**, **0 catatan tamu** saat eksekusi, serta 0 pembayaran/0 transaksi pada query preflight saat itu (jumlah ini snapshot saat pemeriksaan, bukan klaim operasional universal). Skema baru belum ada; RLS/roles dan trigger sebelumnya ditinjau. Backup privat `b25_maintenance_private.guest_profile_pre_migration_20261126` (47 rows) dan `b25_maintenance_private.guest_notes_pre_migration_20261126` (0 rows) dibuat dalam transaksi `REPEATABLE READ`, masing-masing RLS aktif, `anon`/`authenticated` tidak memiliki akses. Verifikasi **47/47**, **0 data mismatch** pada kolom tamu existing; salinan dan data asli tidak diubah selama pemeriksaan.

**Migrasi SQL Cloud LIVE berhasil:** dari `supabase/migrations/20261126190000_guest_profile_history_notes.sql` dengan FK histori diperketat `ON DELETE RESTRICT`. Aktif: nullable `guests.email`, `guest_notes.note_type` default `umum`, tabel `guest_profile_history` RLS read-authorized/append-only dari browser, trigger otomatis old/new/aktor/WIB pada perubahan profil, dan RPC `b25_add_guest_categorized_note` dengan otorisasi frontdesk. Query verifikasi pasca-migrasi: **47 tamu, 0 nilai lama berubah, 0 audit sintetis, 0 catatan bertambah**; RLS history true, `anon` SELECT=false, `authenticated` SELECT=true, INSERT/UPDATE/DELETE=false, internal function schema tanpa akses `authenticated`, RPC hanya `authenticated` (dengan `can_frontdesk` dalam fungsi). `pg_notify('pgrst','reload schema')` telah diminta. Backup tetap disimpan. File `supabase/rollback/20261126190000_guest_profile_history_notes_rollback.sql` tersedia dengan guard untuk MENOLAK rollback jika ada audit, email, atau catatan berkategori yang harus dipertahankan. **JANGAN hapus backup atau jalankan rollback tanpa izin baru.**

**Kode:** [PR #206](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/206) **MERGED** (squash `08cf3b20ae734ef99c2cc2ca80af6fcc703ae0e7`) sesudah **19/19 workflow GitHub Actions PASS, 0 gagal/pending** pada PR head `d2c7e03a408912504d3978239c28284766a5e098`. Source Lovable telah terkonfirmasi sinkron ke commit merge `08cf3b2`.

**Publikasi:** permintaan `deploy_project` telah diajukan pada Lovable, hasil awal `status=pending`, deployment ID `8da26278-ee2e-4aa1-94d5-3cf89515dbfa`, intended URL `https://pixel-perfect-homestay-hub.lovable.app`. Status `is_published=true` sudah tercatat SEBELUM permintaan ini; **TIDAK membuktikan build baru selesai atau tampil ke Owner**. Lovable editor masih `needs_attention/out_of_credits`, dan tidak tersedia aksi untuk memeriksa status deployment ID. Tidak ada UAT browser LIVE yang terkonfirmasi. JANGAN klaim tombol Perbarui sudah lolos UAT LIVE sampai versi publish benar terverifikasi dengan role Owner/Receptionist menggunakan perubahan data yang memang dibutuhkan (bukan record finansial demo).

**Batas histori:** perubahan nama/alamat/WA/email akan tercatat **mulai sejak trigger audit aktif**. Tidak mengarang audit lama dari data yang sebelumnya tidak direkam. Modul Booking/Checkout/Refund/Pembayaran/Komisi/Closing tidak diubah pada aktivasi ini.


---

### Addendum 27 Nov 2026 — Perbaikan Tab Riwayat Detail Tamu PR #207

**Arah Owner:** setelah screenshot UAT LIVE perubahan alamat YUDI (WA akhir 3120) membuktikan histori `Bandung → Jl. Tengah` lengkap dengan waktu/petugas, Owner mengatakan pengujian tersebut **berhasil** dan meminta **langsung lanjut ke pekerjaan berikutnya**, tanpa mengulang UAT yang sudah PASS.

**Temuan dan perbaikan berikutnya:** [PR #207](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/207) **MERGED** ke `main` dengan squash commit `476b561d70546a7afb0b9b89f35904bd331b4063`. Dalam `src/routes/tamu.tsx` fallback lama pada tab **Riwayat Kunjungan** salah menulis "Belum ada riwayat transaksi"; kini tiap tab Kunjungan/Transaksi/Booking memiliki pesan kosong, loading, dan error yang benar. Kolom tanggal dan waktu pada tiga tab kini menggunakan semantik yang berbeda:
- **Kunjungan:** judul `Tgl Kunjungan`, waktu **aktual** check-in/checkout; bila tidak ada waktu aktual, tampil `—` dan tidak memakai timestamp penciptaan transaksi untuk menyamar sebagai kunjungan.
- **Transaksi:** judul `Tgl Transaksi` dari `created_at`; check-in/checkout hanya timestamp aktual.
- **Booking:** judul `Jadwal Check-in` dari `scheduled_check_in`; jam rencana CI/CO dari `scheduled_check_in`/`scheduled_check_out`. Ini berlaku juga jika Booking telah berubah status menjadi Check-in atau Selesai.
- Kondisi sedang memuat data kini menampilkan teks `Memuat riwayat ...` sesuai tab dan tidak menampilkan baris tersisa saat loading/error.

**QA:** `src/lib/guest-history-view.ts` helper pure, `scripts/guest-history-view.test.ts` skenario sintetis, source contract history dan GitHub Actions khusus Guest Detail diperluas. Commit PR head `4d2a125867ef24be4e900cccb3148851dfb2baf4` mencapai **18/18 workflow GitHub Actions SUCCESS**, 0 gagal/pending, termasuk source-pure, PostgreSQL disposable, build dan TypeScript, dan regresi fitur lain. **Tidak ada SQL/migrasi Cloud, INSERT/UPDATE/DELETE LIVE, tindakan finansial, atau data demo baru**.

**Lovable:** kode source telah terkonfirmasi sinkron pada commit merge `476b561`. Editor masih `needs_attention / out_of_credits` dan `is_published=true` tidak membuktikan rilis `#207` sudah di-deploy ke situs LIVE; UAT visual terbaru masih perlu diverifikasi ketika versi terpublikasi yang benar tersedia. **UAT pembaruan alamat dan audit YUDI tetap PASS; jangan diulang.**

**Pekerjaan berikut setelah #207:** UAT fungsi **Tambah Catatan** (Umum/Preferensi/Perhatian) dengan catatan operasional nyata bila ada; kemudian UAT perubahan nomor WA/email yang memang dibutuhkan, dan periksa akses role/riwayat transaksi pada data riil. Jangan menciptakan catatan fiktif atau transaksi hanya untuk pengujian.


---

### Addendum 27 Nov 2026 — UAT Tambah Catatan & PR #208

**Instruksi Owner:** Owner menyatakan UAT perubahan alamat+histiromi sudah berhasil, setelah PR #207 meminta `lanjut` untuk pekerjaan berikut: **UAT Tambah Catatan** kategori Umum/Preferensi/Perhatian/Lainnya, tidak mengulang tes yang PASS dan tanpa membuat catatan demo.

**Temuan dan perbaikan source:** [PR #208](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/208) **MERGED** dengan squash commit `93d6b9606741179eab731dd747d7f58452d96dc2`. Memperbaiki `src/routes/tamu.tsx` agar:
- tombol `Simpan Catatan` **disabled** saat nilai kosong/hanya spasi, riwayat masih loading, read error, atau penyimpanan sedang berjalan;
- kondisi read-error dibedakan dari kondisi benar-benar tidak ada catatan pada popup dan tab Detail Tamu;
- pesan gagal menyimpan catatan berbeda dari pesan gagal edit profil (tidak mengklaim sukses jika RPC error);
- setelah `b25_add_guest_categorized_note` benar-benar sukses, popup ditutup dan Detail Tamu menampilkan konfirmasi terkait tamu tersebut, kembali ke tab Catatan, memuat ulang riwayat; bila refresh gagal sesudah INSERT sukses, UI tidak mengundang INSERT duplikat;
- keempat kategori, atribusi aktor server-side, batas 500 karakter, form validasi, role guard, warna cream–emas, dan fungsi lain tetap. Style konfirmasi halus ada pada `src/components/detail-tamu.css`.

**Bukti database LIVE read-only (27 November 2026):** saat verifikasi `public.guest_notes` memiliki **0 baris** (belum ada catatan riil); kolom `note_type` tersedia, default `umum`, RLS aktif. RPC `b25_add_guest_categorized_note` hanya EXECUTE oleh `authenticated`, bukan `anon`; fungsi memeriksa `can_frontdesk(auth.uid())` dan menyimpan author/timestamp server-side. Seluruh pemeriksaan dilakukan dengan SELECT, **tanpa INSERT/UPDATE/DELETE catatan ataupun perubahan tamu/keuangan LIVE**.

**QA:** file `scripts/guest-note-readiness-contract.test.cjs` menambah 11 source checks dan diintegrasikan ke workflow Guest Detail. Head PR `4cb02ffcf734c16f70cea6a6ff932c4b41f10ecb` mencapai **18/18 GitHub Actions workflow SUCCESS**, 0 gagal/pending, termasuk sumber/formatter, PostgreSQL 16 sintetis untuk RPC/RLS, build, TypeScript, dan regresi modul lain. Kode Lovable tersinkron ke merge commit `93d6b96`. Proyek Lovable masih `needs_attention/out_of_credits`; `is_published=true` tidak membuktikan **versi #208** sudah deployed.

**Status gate:** **PASS kode + SQL/policy read-only + PostgreSQL sintetis**. **UAT LIVE tombol Simpan Catatan menggunakan catatan operasional riil belum PASS** karena tidak ada catatan riil yang boleh dibuat tanpa kebutuhan. Saat petugas/Owner benar-benar perlu mencatat preferensi/perhatian, lakukan satu catatan sah melalui UI dan verifikasi read-only: satu row baru dengan tipe benar, `author_id/role/name`, `created_at`, tab Catatan dan ringkasan Preferensi/Perhatian; tidak perlu mengulang UAT perubahan alamat. Jangan membuat catatan demo maupun transaksi baru hanya untuk UAT.

**Prioritas berikutnya:** lanjut UAT fungsi Catatan pada data riil saat ada penggunaan; lalu audit perubahan WhatsApp/Email, hak akses role, dan tab histori transaksi hanya berdasarkan data benar.


---

### Addendum 27 Nov 2026 — UAT WhatsApp & Email PR #209

**Instruksi Owner:** sesudah PR #208 Tambah Catatan MERGED dan UAT perubahan alamat YUDI (3120) PASS, Owner memerintahkan `ok lanjut` ke **UAT perubahan WhatsApp dan email serta audit**, tidak mengulang tes alamat dan tidak membuat perubahan fiktif pada kontak tamu asli.

**Temuan kode dan koreksi:** form Perbarui lama selalu melakukan `UPDATE` ke seluruh kolom `full_name/address/phone/email`, bahkan saat petugas hanya mengedit salah satu. Pemformatan field saat popup dibuka berpotensi menulis ulang casing alamat atau representasi prefix nomor lama tanpa diminta, sehingga menimbulkan histori perubahan sampingan. [PR #209](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/209) **MERGED** pada squash commit `3f0b1a0cf1976e06a70c214bcfb9fcfd22d251af`. Helper `src/lib/guest-profile-edit.ts` dan form `src/routes/tamu.tsx` sekarang menandai field yang benar-benar diketik/diubah (nama, alamat, WhatsApp, email). Saat simpan update, database hanya menerima **kolom yang disentuh dan nilainya benar-benar berbeda**. Jika tidak ada perubahan berarti, tidak melakukan SQL UPDATE; bila petugas mengubah nomor menjadi format lain secara sengaja, perubahan tetap dapat dicatat; tanpa edit, format tersimpan dipertahankan. `INSERT` tamu baru, validasi WA +62/08, email opsional dan pengecualian kapitalisasi untuk email tetap seperti keputusan Owner. Optimistic lock `updated_at`, pembatasan akses/histori audit dan trigger lama tidak diubah. Petunjuk editor kini menyebut nomor WA **dan email** ikut dalam Riwayat Perubahan.

**QA GitHub:** PR head `08acbcf1a932ed81578a50df6e2d0710c33cafb5`, **18/18 GitHub Actions workflows SUCCESS, 0 gagal/pending**. Meliputi `scripts/guest-contact-profile-edit.test.ts` (13 skenario sintetis: hanya email diubah, hanya WA diubah, gabungan, hapus email, no-op, prefix WhatsApp dan invalid), `scripts/guest-contact-audit.test.sql` (PostgreSQL 16 disposable: trigger mencatat before/after, aktor/waktu, null email, no-op, tanpa audit tidak relevan), source contract/perubahan onChange, serta build+TypeScript dan regresi seluruh modul. Source guard global auto-capitalization versi lama diperbarui agar sesuai handler yang juga menandai field sebagai diedit; browser synthetic dan seluruh CI terakhir **PASS**.

**Bukti LIVE read-only:** database terkonfirmasi memiliki unique index canonical WA `guests_offer_canonical_wa_idx` yang mencegah nomor ganda beda format, trigger `b25_guest_profile_history_on_update` dan RLS. Saat cek terakhir: **108 profil tamu**, **0 profil ber-email**, **0 histori edit WA**, **0 histori edit email** dan **0 catatan**. Semua query untuk UAT ini **SELECT saja**, tanpa menyentuh tamu asli, SQL Cloud, transaksi, Booking, komisi atau DP. Kode terbaru Lovable sumber terkonfirmasi sinkron di commit `3f0b1a0`; editor tetap `needs_attention/out_of_credits`. Status `is_published=true` tidak membuktikan frontend #209 sudah terdeploy. Tidak ada publish dalam pekerjaan ini.

**Gate UAT:** **PASS** build, source guards, data-safety/logika pengubahan hanya field dimaksud dan trigger audit pada PostgreSQL sintetis. **BELUM PASS** UAT LIVE perubahan WhatsApp/email melalui antarmuka karena belum ada kebutuhan perubahan kontak asli yang diberikan; dilarang membuat nomor/email demo pada tamu asli. Saat ada perubahan kontak riil, lakukan satu edit dari akun Owner/Receptionist dan verifikasi dengan SELECT bahwa profil tertulis tepat, audit old/new/aktor/WIB sesuai, field lain tidak berubah, dan tidak ada duplikasi nomor. UAT edit alamat YUDI tetap PASS dan tidak boleh diulang.

**Next checkpoint:** lanjut review role akses Detail Tamu / tab histori tanpa menambah data uji asli, atau UAT kontak saat ada pembaruan nyata. Tidak ada aktivasi skema baru yang diperlukan untuk PR #209.


---

### Addendum 27 Nov 2026 — Audit Hak Akses Detail Tamu PR #210

**Arahan Owner:** sesudah PR #209 UAT WhatsApp/Email (18/18 CI PASS dan belum membuat edit kontak LIVE), Owner memerintahkan `ok lanjut` untuk pekerjaan berikutnya: **audit hak akses Detail Tamu Owner, Receptionist, Supervisor, Inspector, Housekeeping dan Investor**, tanpa mengulang tes yang sudah PASS.

**Audit kebijakan Cloud LIVE (SELECT katalog saja):** `guests`, `guest_notes`, `guest_profile_history`, `transactions` memakai RLS. Kebijakan SELECT `guests` mengizinkan `can_frontdesk(auth.uid())` (Owner, Receptionist, Supervisor sesuai konteks pembatasan Training) dan Inspector; akun Housekeeping/Investor tidak diberi akses `/tamu` oleh `src/routes/__root.tsx` atau sidebar. Policy tulis `guests_write` membutuhkan `can_frontdesk(auth.uid())`, bukan Inspector. SELECT notes/histori mengikuti row guest; RPC catatan memvalidasi `can_frontdesk` secara server-side. **UI bukan pengganti otorisasi database.**

**Celah UI ditemukan dan ditutup:** Inspector yang hanya berwenang membaca bisa membuka `DetailTransaksi` dari Riwayat Tamu melalui mode `full`; di dalamnya tombol Bukti Digital dan Cetak Struk terlihat. [PR #210](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/210) **MERGED** ke main, squash commit `430eee506faa378aff6b0ac6ab714494da624480`, memperkenalkan `src/lib/guest-detail-access.ts` (izin `canView/canWrite/canContact/transactionMode` berdasarkan posisi dan login). Form Detail Tamu mengamankan `edit` serta `save` dengan `access.canWrite` secara eksplisit, dan nested detail menggunakan `access.transactionMode`. `src/components/detail-transaksi.tsx` menambahkan mode `read-only` dan secara **otomatis memaksa Inspector tetap read-only di semua caller**, termasuk bila prop mode tidak diset; kontak WhatsApp disabled, Bukti Digital, Cetak Struk, Tes Printer, dan kontrol hapus/arsip disembunyikan. Detail riwayat dan tombol Tutup tetap dapat digunakan. Owner/Receptionist/Supervisor tetap akses operasional dan mode Housekeeping tidak berubah.

**QA:** `scripts/guest-detail-role-access.test.ts` memiliki **14** tes matriks posisi (termasuk sign-out), `scripts/guest-detail-role-ui-contract.test.cjs` memiliki **10** source guards akses UI. Regresi lama untuk Catatan dan Guest Entry diperbarui agar menguji izin tulis eksplisit yang benar, bukan lagi variabel `readOnly` versi sebelumnya. Head PR `c3c3e9c5cd2d5bfeed13941cbc1758b86beaefb1` mencapai **18/18 GitHub Actions SUCCESS**, 0 failed/pending, termasuk PostgreSQL 16 disposable, build, TypeScript, dan regresi modul lain.

**Kondisi LIVE:** sama sekali tidak ada INSERT/UPDATE/DELETE tamu, notes, histori, transaksi, pembayaran, karyawan, atau DDL SQL Cloud untuk audit ini. Kode sumber Lovable terkonfirmasi sudah tersinkron pada commit `430eee5`, namun `needs_attention / out_of_credits`; `is_published=true` tidak membuktikan kode baru sudah terdeploy. **UAT interaksi di browser dengan login masing-masing peran BELUM PASS**, jangan mengklaim berhasil tanpa bukti. UAT alamat dan histori YUDI terdahulu tetap PASS dan tidak diulang.

**Tahap selanjutnya:** saat versi Lovable terpublikasi, periksa akses Owner/Receptionist/Supervisor/Inspector menggunakan akun mereka yang tersedia; verifikasi Inspector hanya baca, tombol kontak/Bukti Digital/cetak tidak muncul dan Housekeeping/Investor tidak dapat mengakses /tamu lewat URL langsung. Jangan membuat akun demo, transaksi, atau catatan palsu tanpa kebutuhan operasional.


---

### Addendum 27 Nov 2026 — Temuan Keamanan Kalender PR #211

**Konteks:** Owner menunjukkan Lovable Security Findings: `Whoever signs up can read every record in operational_calendar`. Audit SELECT pada Lovable Cloud LIVE menemukan RLS pada `public.operational_calendar` aktif tetapi policy `"Authenticated users can read operational calendar"` berisi `FOR SELECT TO authenticated USING (true)`; `anon` juga masih memiliki privilege SELECT, sementara RPC `get_operational_day_mode(date)` dapat dieksekusi `PUBLIC/anon`. **Owner menyatakan `setuju` untuk memperbaiki satu temuan tersebut langsung di database, dengan pengamanan terlebih dahulu.**

**Backup sebelum SQL:** snapshot privat `b25_maintenance_private.operational_calendar_backup_20261127` dibuat untuk **51/51 baris**, seluruh isi identik dengan sumber, dan `b25_maintenance_private.operational_calendar_policy_backup_20261127` menyimpan kebijakan serta hibah izin awal. RLS backup aktif; `anon` dan `authenticated` tidak memiliki akses ke skema privat. **JANGAN hapus kedua backup tanpa izin Owner.**

**Migrasi SQL LIVE:** sumber exact `supabase/migrations/20261127143000_operational_calendar_staff_rls.sql` diaplikasikan secara atomik melalui Lovable Cloud. Policy luas `USING(true)` diganti **`FOR SELECT TO authenticated USING (auth.uid() IS NOT NULL AND public.can_frontdesk(auth.uid()))`**; langsung SELECT untuk `PUBLIC/anon` dicabut; EXECUTE `get_operational_day_mode(date)` untuk `PUBLIC/anon` dicabut; akses `authenticated` untuk SELECT/RPC tetap melalui RLS. Kelas petugas yang memenuhi `can_frontdesk`: Owner, Receptionist dan Supervisor sesuai pengamanan Training yang berlaku; Inspector/nonstaff **tidak** termasuk. Fungsi penentu Weekday/Weekend sendiri **tidak diubah**.

**Verifikasi Cloud LIVE PASCA MIGRASI:** hanya ada **1 policy SELECT** dengan `can_frontdesk`; anon SELECT=false; anon RPC EXECUTE=false. Simulasi sesi `authenticated` baru tanpa staf dan juga UUID nonstaff dengan `SET LOCAL ROLE` menunjukkan **0 baris**; simulasi sesi nyata satu karyawan berwenang (semua perubahan klaim sementara dalam transaksi `ROLLBACK`) menunjukkan **51 baris**. Penghitungan RPC tetap sama: Jumat 27 Nov 2026 weekend, Senin 30 Nov weekday, 25 Des libur nasional weekend, 24 Des cuti bersama weekday. Data kalender LIVE tetap **51/51 identik dengan snapshot**; paket, tarif, override Owner, Booking, transaksi, pembayaran dan data tamu tidak dimodifikasi.

**GitHub:** [PR #211](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/211) **MERGED** ke `main`, squash `cafd419745ef8c44cf1d9bbc0a4783e70d4d5f8f`. `15/15 GitHub Actions SUCCESS`, 0 failed/pending pada head `d1b912d65136c889a4ce0a5fe85502324fd603da`, termasuk workflow keamanan PostgreSQL 16 disposable yang menguji akun baru tidak berwenang, Owner/Receptionist/Supervisor, libur nasional, cuti bersama dan Owner override tanpa koneksi Cloud. Rollback darurat `supabase/rollback/20261127143000_operational_calendar_staff_rls_rollback.sql` **tidak dieksekusi** dan **membuka kembali temuan keamanan bila dijalankan**; butuh izin Owner khusus jika suatu saat diperlukan.

**Lovable:** source sudah sinkron ke merge `cafd419`. Editor tetap `needs_attention/out_of_credits`, tetapi **SQL RLS LIVE sudah aktif tanpa perlu publish frontend**. Tidak tersedia tindakan langsung dari konektor untuk memicu Lovable Security Findings scan; Owner dapat klik `Jalankan pemeriksaan` untuk menyegarkan UI temuan. **Jangan mengklaim status warning di Lovable hilang sebelum scan ulang**, meskipun query keamanan langsung ke database telah PASS. Tidak mengulang pekerjaan UAT Detail Tamu yang sebelumnya PASS.


---

### Konfirmasi Owner — Lovable Security Finding Hilang (27 Nov 2026)

Owner melaporkan setelah menekan pemindaian ulang Lovable: peringatan `Whoever signs up can read every record in operational_calendar` **sudah hilang dari halaman Findings**. Ini adalah **laporan keberhasilan scan UI dari Owner** (bukan hasil akses langsung model ke UI Lovable), melengkapi bukti verifikasi LIVE RLS serta 15/15 GitHub CI PASS pada PR #211. **Security finding ini CLOSED sebagai pekerjaan; jangan ulang atau buka SQL kalender tanpa temuan baru.** Prioritas setelah ini: UAT akses role Detail Tamu/Detail Transaksi pada browser aplikasi yang terpublikasi (PR #210); issue #188 UAT visual Target Omzet tiga tahap masih open; penyimpanan catatan tamu riil dan edit WhatsApp/email menunggu kebutuhan operasional asli, bukan data demo.


## 29 Desember 2026 — Smart WhatsApp (review branch, belum LIVE)
- Baseline main 1edd1a726 (#556): Owner telah menguji PWA WA di Dashboard, Tamu, Detail Transaksi; jendela PWA yang sama memuat ulang sebelum masuk chat. Pertahankan ekstensi v1.0.0.
- Keputusan Owner: Booking setelah cetak + unduh PDF kemudian Selesai, kuning toleransi, merah overtime >15 menit, checkout sukses ucapan terima kasih. Tamu/detail hanya nomor. Semua pesan berupa draf, kirim dan lampirkan PDF manual. Tidak ada perubahan finance/charge/checkout RPC.
- Perubahan ada di branch feat/smart-whatsapp-operational-20261229. Draft PR, belum merge/publish. SQL REVIEW ONLY: supabase/pending/20261229_smart_whatsapp_templates_REVIEW_ONLY.sql; menggantikan rencana 20261126 yang belum aktif (jangan terapkan keduanya). Uji role dan preflight LIVE terpisah; izin Owner spesifik diperlukan untuk apply. Jangan seed/overwrite template ACTIVE. Setelah aktivasi, Owner pilih empat draf Smart WhatsApp pada Pengaturan dan simpan versi resmi. Pertahankan prepayment Reservasi.
- Gate: CI build/tsc dan isolated SQL role tests, review source LIVE, lalu Owner approve backend, publish, UAT PC PWA. Print prepared berarti permintaan disiapkan, bukan konfirmasi fisik cetak. Tidak perlu reinstall PWA. Supervisor tidak mendapat template reminder tanpa hak backend resmi; nomor biasa fallback.

### PR #557 — follow-up CI (29 Desember)
- Initial head 6547e9c: 13 success / 43 failed; focused WA and build gates reached TypeScript and all sampled failures show TS2375 in optional receipt callback (exactOptionalPropertyTypes). Correct by omitting undefined callback prop. Added isolated PostgreSQL 17 workflow: baseline history parity, Owner new tokens/version/audit, staff/Training/anon denial and concurrent writes; await CI. No Cloud apply or publish.

- Follow-up head c58c313: B25 Smart WhatsApp PostgreSQL Gate PASS (including concurrent version writes), Poin4 Manual WhatsApp Reminders PASS and Dashboard Omzet Prepublish Build Gate PASS. Reconcile legacy assertions for new WA click path, five selector options, and isolate new WhatsApp dependency in POS58 mocked print test. LIVE READ ONLY 29 Dec verified the original five-kind constraint, four RPC bodies exactly match repository fixture, RLS on and anon execute denied/authenticated execute granted. Pin three modified function sources to exact audited MD5; require re-audit if drift. No writes, publish, or active-template seeding. Re-run CI on final head. Before Cloud activation review recovery plan incl. backup; never delete template versions/audit or revert constraints after new tokens are saved; use forward fix if needed.


### 29 Desember 2026 — status tahap 1 dan tahap 2
- Smart WhatsApp tahap 1: PR #557 merged ba0f50932fbb7fb93677deba52c6352ee0a13465, 58/58 CI PASS. Aktivasi backend dilaksanakan dengan izin Owner; lima versi template dan enam audit lama tidak berubah. Owner menutup pekerjaan secara administratif dan memilih UAT sambil operasional. Jangan menganggap UAT atau penyimpanan empat template ACTIVE telah diverifikasi; periksa kembali hanya jika ada masalah. Pesan tetap draf, tidak dikirim otomatis.
- Tahap 2: tombol cetak transaksi pada setiap row Status Kamar melalui ReceiptAction resmi (retry/salinan tetap), nomor kamar besar menggantikan kolom Check-in pada struk master WALK_IN non-charge, dan rapikan nama Detail Tamu serta hilangkan akhiran 4D dari nama pada Aktivitas Terbaru. Tidak ada mutasi data tamu, payment, SQL, atau Cloud. Booking, F&B, Tindakan Menginap dan PDF A5 tidak diubah. Layout resmi GDI perlu pembaruan kedua skrip Pendamping POS58 pada PC, pertahankan konfigurasi dan pinned keys, sesudah CI dan uji preview; jangan menyatakan cetak fisik PASS sebelum uji fisik. Publish oleh Owner.


## 29 Desember 2026 — Master Struk Homestay V1.0 (Owner APPROVED)
- Owner menyetujui seluruh 13 pratinjau native GDI pada draft #559, head 3c6622cd5ac3e3c5144a0d5ca14bba1b427a362f, Windows run 52425440350: 13/13 render PASS. Logo 264 dot identik, 352 dot/203 DPI, 2/24 dot blank raster, garis putus-putus 2 dot, penutup utuh 3 dot; judul kotak, ID miring, angka kamar/jam/total besar. Panjang fisik perkiraan 13,9–17,7 cm bergantung isi; hardware belum diuji.
- Implementasi scoped ke dua skrip Pendamping POS58; token @MASTER-V1 hanya untuk snapshot Homestay terverifikasi. F&B, renderer lama, PDF A5, browser legacy, signer, Cloud, harga, transaksi, akses dan jurnal tidak diubah. Histori yang tidak lengkap memakai renderer legacy daripada mengarang alokasi per metode; pembayaran tindakan parsial tanpa saldo event terverifikasi ditandai DITERIMA, bukan LUNAS. Salinan tetap berlabel SALINAN. Seluruh data contoh sintetis, tidak membuat transaksi LIVE.
- Branch feat/master-struk-homestay-v1: gate Windows image-only membandingkan 13 PNG dengan hash desain yang disetujui, memeriksa refund, partial charge, legacy dan F&B parity, serta installer shortcut di temp. Paket update hanya dihasilkan setelah gate PASS. Instalasi PC tetap oleh Owner setelah antrean kosong, backup otomatis dan UAT fisik nyata. Tidak membutuhkan aktivasi/publish Lovable karena format payload resmi tidak diubah. Status PR/CI aktual lihat head PR, belum menyatakan MERGED atau UAT fisik PASS.

- **PR #560 MERGED** (squash 12fb814dada64441473ccacca3d29d831ba7df85, tested head 501d97bd3039336f2d4582e726c79fb3fd783a70): 22/22 workflow SUCCESS, including GDI integration (52426969057), 13/13 exact approved PNG hashes, historical fallback, refund, partial-charge, F&B companion regression and installer shortcut self-test. Update artifact 18105586601 (SHA256 7fbb8c5f03b1077d1f83a4867d79d55f290fa1f4f97ee043015fa7d7e2022805), all file checksums verified. No Lovable activation or Publish required for this local script update; sync not checked because no app code touched. Owner next: extract package outside D:\scripts, wait empty printer queue, close tray, run UPDATE-POS58-Master-V1.cmd; installer backs up scripts and preserves paired keys and journals. Confirm physical F&B and Homestay struk in normal operation; physical UAT NOT YET PASS. Draft #559 is historical design evidence only, do not merge it.


### 29 Desember 2026 — Master Struk Homestay V1 FINAL LOCK (persetujuan Owner)
- Owner memasang paket #560 dan menguji cetak Walk-In serta Tambah Tamu; menerima layout final dan sisa kertas bawah fisik 13 mm / 17 mm, setelah target 10 mm dinilai tidak aman dikejar. Diagnostik GDI read-only 09.04 WIB memverifikasi SHA renderer, 203 dpi, margin driver bawah 0 mm, bitmap padding 24 dot (~3 mm), dan halaman 128.00/117.87 mm diterima tanpa clipping. Pengaturan driver yang ditunjukkan Owner tidak menyediakan kontrol feed akhir; penyebab selisih fisik belum dipastikan. Jangan ubah padding/driver atau mengulang pengujian margin kecuali Owner meminta karena masalah baru.
- **FINAL LOCK:** Master Struk Homestay V1.0 #560, pertahankan logo, ukuran font, garis, dimensi, mapping signed snapshot, layout dan seluruh guard cetak. F&B tetap terpisah; tidak ada pembaruan printer/driver atau aktivasi backend untuk keputusan ini. Bukti fisik dua jenis struk dan persetujuan Owner sudah ada; jangan klaim seluruh 13 skenario telah diuji secara fisik.

### 29 Desember 2026 — QR permanen kamar, tombol QR dan Unduh
- Owner meminta tombol QR di sebelah pilihan kamar, tombol Unduh QR pada hasil, dan penghapusan peringatan preview. QR permanen harus selalu mengarah ke https://app.baturaden25.com/pesan-dapur?room=... menggunakan ID kamar dari konteks staff yang tersedia, bukan origin editor. Download SVG dan salin tautan menggunakan URL yang sama; pilihan baru menghapus hasil lama sampai tombol QR ditekan. Tidak mengubah backend, QR UUID, check-in guard, QRIS, printer ataupun transaksi. Uji scan browser/HP setelah Owner publish tetap diperlukan, gunakan data kamar LIVE yang benar; jangan gunakan ID dari data contoh.

### 30 Desember 2026 — F&B Tahap 4.1, struktur operasional
- Owner menyetujui Dashboard menggantikan Ringkasan, memakai pola Tim & Akses dan tab memenuhi lebar konten; kartu pembuka Dapur Baturaden yang redundan dihapus. Header Kerangka tetap.
- Tab dengan akses operasional yang sama: Dashboard, Pesanan, Dapur, Daftar Menu, Pengeluaran, Laporan, Pengaturan. QR kamar/umum tetap tersedia untuk staff berwenang pada Pengaturan; pengaturan QRIS, penerimaan pesanan, ETA dan rekening tetap Owner-only. Housekeeping dan trainee tanpa izin operasional tetap hanya katalog. Tidak menambah peran dapur.
- Dashboard ringkas hari WIB (refresh berkala 15 detik), tabel pesanan aktif dari RPC yang sudah ada, tahap menunggu pembayaran/diterima/disiapkan/siap diantar, durasi sejak dibuat, status pembayaran terpisah, Detail/Aksi menggunakan handler pesanan lama. Dapur fokus item dan progres tanpa nominal; penyelesaian/tagihan melalui Dashboard/Pesanan. Tab Pesanan masih mempertahankan alur sebelumnya hingga penyempurnaan tahap 4.2.
- Pengeluaran dan laporan harian dipisahkan dari pengaturan rekening; grafik pendapatan bulanan dan diagram pengeluaran merupakan tahap laporan berikutnya (belum dibuat). Tidak mengubah SQL, role, data, status, pembayaran, struk, atau QR permanen; QR Umum sebelumnya telah dinyatakan berhasil oleh Owner.
- Status: implementasi source diajukan melalui PR, tunggu CI; tidak ada izin publish atau UAT pada transaksi LIVE. Uji visual desktop/mobile dan alur transaksi harus dilakukan pada preview/operasional setelah izin Owner. Berikutnya tahap 4.2 Pesanan, lalu 4.3 Dapur, 4.4 Menu, 4.5 Pengeluaran, 4.6 Laporan (grafik), 4.7 Pengaturan, 4.8 integrasi.

### 30 Desember 2026 — F&B 4.1 finalisasi progres (persetujuan Owner)
- PR #566 merged `bce7c410ec9d85dcbec99719eaae928c3ab6723f` (25/25 CI, sinkron Lovable); tidak menyatakan publish atau UAT.
- Progres visual empat tahapan: Pesanan Masuk (WAITING_PAYMENT dan RECEIVED), Sedang Disiapkan (PREPARING), Siap Diantar (READY), Selesai (COMPLETE). Ikon bulat dengan garis utuh, label di bawah; cancelled terpisah. Tidak mengubah enum atau transisi server. Pembayaran QRIS dan umum tetap mengikuti validasi; CASH kamar sesuai alur COD sebelumnya. Penyelesaian wajib konfirmasi penyerahan dan CASH diterima, atau pembayaran tercatat; tidak mencatat pembayaran ganda.
- Dashboard Aktivitas Pesanan hanya aktivitas hari WIB, pesanan aktif dahulu; timer terminal berhenti berdasarkan event resmi, tab Pesanan menyimpan antrean/riwayat lintas tanggal. Panel status filter tabel; Lihat Semua membawa filter ke Pesanan. Context backend tetap memiliki batas 100 riwayat terminal.
- Halaman pelanggan memakai aset 4 pose Little Chef berbasis poster QR milik Owner, status dari RPC milik sesi yang sama dengan polling 15 detik sebelumnya. Tidak mengubah akses QR, penyimpanan, transaksi, cetak, role, atau SQL.
- Status: implementasi source menunggu CI dan preview visual; tidak ada izin publish atau mutasi LIVE.

### 30 Desember 2026 — F&B final polish tabel dan detail
- PR #567 merged 94cb063d9da05bc8c209ce597443165508985a75 (25/25 CI, source Lovable sinkron); Owner memberikan revisi dari screenshot.
- Progres tiga ikon (Masuk, Disiapkan, Siap Diantar), garis solid hijau cerah dan centang setelah tahap dilewati; selesai tetap tahap operasional/karakter keempat dan status tersendiri, bukan ikon keempat. Panel filter 4 status tetap. Tabel Dashboard dan daftar Pesanan/Riwayat enam kolom: ID Pesanan, Nama/Sumber, Progres, Metode Pembayaran, Total, Status. Hapus Waktu Masuk, Durasi, Aksi dari tabel; tanggal heading tanpa WIB, waktu di detail tetap WIB.
- Klik ID membuka modal Detail Pesanan sesuai pola Homestay, tombol progres dan pembayaran yang sudah ada pindah ke detail; cetak, bukti dan riwayat tidak dihapus.
- ID resmi dari snapshot tiket/receipt melalui RPC read-only yang sudah ada, bukan UUID atau dibuat di client. Backend 0051 baru menetapkan service_number saat RECEIVED; pesanan sebelum diterima atau dibatalkan tanpa nomor menampilkan Belum bernomor (tetap bisa dibuka). Tidak mengubah sequence, transaksi, SQL, role, printer, payment.
- Status source: menunggu CI dan uji visual. Tidak ada izin publish LIVE.


### 30 Desember 2026 — F&B 4.1 polish visual lanjutan
- Progres tiga tahap: ikon aktif dan centang hijau terang, garis solid berjeda dari lingkaran, tahap belum tercapai abu; label tetap. Tabel memakai nama depan saja tanpa mengubah data/detail, metode normal tanpa label Lunas, nominal tebal. Pembayaran belum terverifikasi tetap diberi tanda Belum dibayar. Status cap CSS SELESAI hijau, PROSES amber, DIBATALKAN merah; Lihat Semua teks dan panah tanpa bingkai.
- Tombol Muat ulang administrasi dihapus; polling read-only tetap berjalan pada Dashboard/Pesanan/Dapur/Katalog, ditambahkan ke laporan/pengeluaran/rekening/QR settings; input pengaturan tidak ditimpa polling. Tetap pertahankan tindakan pemulihan cetak/transaksi dan konfirmasi pembayaran. Tidak mengubah backend, role, data, QR, printer, atau status/saldo.
- Source menunggu CI dan preview visual; tidak ada izin publish LIVE.


### 30 Desember 2026 — F&B 4.1 Aksi Cepat dan detail polish
- Owner meminta Lihat Semua rapat ke tabel, lingkaran progres transparan mengikuti dasar tabel dengan garis/ikon hijau, label ketiga tahap hitam. CSS guest dark tidak dipaksa hitam. Pertahankan cap status, garis solid terpisah, nama depan, ID modal dan nominal tebal.
- Tambah panel Aksi Cepat di atas ringkasan Dashboard F&B (akses stock yang sudah ada). Order Baru memakai modal FnbOrders yang sama dengan Dashboard Homestay, tanpa duplikasi RPC; peristiwa orderChanged menyegarkan tabel/ringkasan. Catat Pengeluaran menuju formulir tab existing, tidak menambah mutation path. Tombol order dekat Status Pesanan tidak tampil ganda di Dashboard F&B. Tidak mengubah backend atau izin, pembayaran/struk/QR tetap.
- Status source menunggu CI dan preview; tidak ada izin publish LIVE.


### 30 Desember 2026 — perluasan tarif Edisi Khusus Tahun Baru
- Keputusan Owner: periode 31 Desember 2026 pukul 00.00 WIB sampai 1 Januari 2027 pukul 23.59 WIB (akhir eksklusif 2 Januari 00.00); tarif delapan paket/tipe tidak berubah, berlaku juga Extend menurut batas Check-out lama. Tarif Overtime Rp70.000/jam berjalan bila masa toleransi 15 menit berakhir dalam periode khusus, tetap Rp50.000/jam di luar periode; tarif satu episode tetap sampai selesai. Tamu tambahan, paket mingguan, aturan bayar, histori dan saldo tidak diubah.
- Source: helper year-end, quote/commit Extend & Overtime resmi (termasuk jalur kompatibilitas), draft Smart WA, label popup, PDF/struk browser memakai jam dan nominal yang tercatat. GDI resmi sudah memakai event_amount/hours_billed; jangan ubah layout/pendamping POS58 FINAL LOCK. Template ACTIVE tidak diubah; bila belum aktif, jalur WA tetap membuka nomor tanpa template.
- SQL review-only supabase/pending/20261230_year_end_extended_overtime_REVIEW_ONLY.sql mengunci tujuh fingerprint fungsi LIVE, jumlah substitusi, metadata/ACL dan hash sesudah patch; tidak melakukan DML. CI fixture sintetis berisi fungsi saja, bukan data live. Harus diperiksa, backup/restore kesiapan, izin aktivasi Cloud spesifik, baru publish/validasi dengan transaksi riil. Tarif belum aktif sampai tahap tersebut. Jangan rollback harga secara diam-diam setelah transaksi baru tercatat.

### 30 Desember 2026 — tarif khusus 0052 ACTIVE; jam operasional edisi khusus
- PR #571 MERGED `6f215bd42777af6a490333aa430236eddc5900af`; 33/33 CI PASS. Migrasi 0052 ACTIVE di LIVE dan source Lovable ready `92f66b9f96d05090c2e389fe0bdb9c1f38223c36`; rollback fungsi terjaga diuji di fixture, backup rutin mendahului Booking terbaru, tidak melakukan full restore. Transaksi lama yang diminta Owner dilindungi, harga/pembayaran/check-in normal tetap; tidak membuat transaksi uji LIVE. Publish dan UAT nyata belum dikonfirmasi.
- Keputusan Owner berikutnya: P2/P4/P6 tersedia 24 jam pada 31 Desember 00.00 WIB sampai 1 Januari 23.59 WIB, durasi penuh boleh melewati tengah malam; P12/P24 sudah fleksibel. Pagi, Malam, Harian tetap jam lama, Mingguan tidak diubah. Mulai 2 Januari 00.00 WIB kembali ke aturan reguler otomatis. Extend memakai deadline lama sebagai awal tambahan, sama dengan penentuan tarif khusus 0052. Booking yang durasi penuh disepakati dan melewati akhir periode dapat check-in terlambat setelah cutoff sebelum checkout yang disepakati, tanpa menambah waktu atau mengubah harga lama. Kamar aktif, konflik, kesiapan, pembayaran, dan batas checkout tetap.
- Audit LIVE read-only katalog dan enam fingerprint fungsi; source frontend preview slot + SQL PENDING `supabase/pending/20261230_year_end_24h_hours_REVIEW_ONLY.sql`; tidak ada DML, update jam permanen, perubahan harga/role/printer/F&B atau Publish. CI/merge cek PR; aktivasi hanya setelah izin khusus Owner dan pemeriksaan backup/rollback. Jangan menganggap LIVE berubah hanya karena frontend merged.
