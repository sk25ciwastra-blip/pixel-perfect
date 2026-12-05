# Integrasi cetak GDI POS-58

## Baseline perangkat

Owner mengonfirmasi Job 12 lulus secara fisik pada antrean `POS-58 (1)`, port `USB002`, driver `POS-58 11.3.0.1`. Gambar asli berukuran 352 × 612 piksel pada 203 dpi dan halaman aktual 57,81 × 76,70 mm. Renderer mempertahankan 48 baris putih setelah tinta terakhir, dengan ruang sekitar 6,1 mm setelah pembulatan halaman. Jangan mengurangi ruang ini sebelum perilaku feed dan jarak mekanis dipahami.

Owner juga mengonfirmasi Job 13 lulus melalui pendamping dan Job 18 lulus dengan isi lebih panjang. Job 18 menghasilkan 352 × 696 piksel pada halaman aktual 57,81 × 87,09 mm. Seluruh isi dan footer tercetak. Konfigurasi feed 9 mm dan aturan ruang bawah dipertahankan.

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
- Klik ganda **Pendamping-POS58.cmd**. Peluncur menyalin ID terminal dan membuka pemilih paket. Owner menempel ID di formulir web setelah terminal didaftarkan, lalu memilih paket .pos58 yang diunduh. Pendamping memeriksa tanda tangan RSA-SHA256, masa berlaku 30 menit, terminal dan skema sebelum menampilkan pratinjau. Peluncur selalu memakai **Preview Only** dan menyembunyikan tombol Cetak. Paket bertanda tangan dari web tetap Preview Only bahkan jika dipanggil langsung dengan opsi cetak.
- Preview Only menolak pengiriman sebelum reservasi jurnal dan tidak memanggil PrintDocument.Print. Renderer juga menolak permintaan pengiriman saat Preview Only aktif, baik dari skrip PowerShell maupun dari titik masuk C#. Paket yang sama dapat dibuka kembali untuk pratinjau. Membuka pratinjau tidak mengonsumsi nomor cetak atau mengubah jurnal.
- Server menyusun snapshot DEMO termasuk referensi, nominal, dan nomor cetak. Formulir hanya mengirim ID terminal. Penerbit DEMO tidak memanggil RPC penerbitan struk resmi atau mengubah pembayaran. Generator lokal menolak membuat salinan dari paket web. Jurnal tetap mengikuti perlindungan Job 13.
- Peluncur menghormati Execution Policy Windows. Gunakan skrip bertanda tangan dan lokasi instalasi yang dilindungi untuk distribusi yang dikelola. Tahap DEMO tidak memasang asosiasi file atau handler URL.

## Tahap setelah persetujuan Owner

1. Job 13 telah lulus UAT fisik paket lokal. UAT browser staging belum berjalan karena Baturaden-25-Staging berstatus INACTIVE saat pemeriksaan metadata. Setelah target terisolasi siap, uji login Owner dan Receptionist, pengunduhan, penerimaan paket pada peluncur, dan PNG Preview Only. Jangan gunakan LIVE atau mengulangi Job 13.
2. Di staging, tambahkan ekspor manual paket bertanda tangan server dari snapshot dan permintaan cetak yang sudah diotorisasi. Ikat paket pada terminal terdaftar, masa berlaku pendek, dan versi skema. Verifikasi tanda tangan dengan kunci publik yang dipasang pada pendamping. Antrean, port, dan opsi GDI tetap dikendalikan dari instalasi lokal.
3. Uji penerusan status teknis dan konfirmasi fisik secara terpisah. Gunakan `print_request_id` yang sama sepanjang alur dan larang fallback otomatis ke browser bila status pengiriman lokal tidak pasti.
4. Setelah UAT staging, minta persetujuan Owner untuk pengiriman dari tombol aplikasi, pendaftaran terminal produksi, dan aktivasi struk resmi. Pertahankan metode browser sampai perpindahan produksi disetujui.

## Audit RPC struk resmi di staging

Jalankan rekonsiliasi katalog pada proyek staging yang telah diverifikasi. Ambil definisi RPC dengan pg_get_functiondef dan ACL dengan has_function_privilege untuk issue_payment_receipt, request_receipt_print, dan record_receipt_print_result. Periksa RLS, indeks unik pembayaran, dan penguncian atau batasan yang menjaga ordinal dan idempotensi. Cakupan aktor harus divalidasi di server untuk pembayaran, permintaan cetak, dan pencatatan hasilnya.

Pada fixture sintetis staging yang disetujui, uji pemanggil tanpa izin, dua permintaan bersamaan untuk pembayaran yang sama, pengulangan kunci idempotensi, permintaan salinan baru, dan upaya merekam hasil atas permintaan lain. Nomor cetak awal harus 1. Salinan pertama memakai ordinal 2 dan label SALINAN 1. Daftar pemeriksaan ini belum menjadi bukti implementasi server. Source repo hanya membuktikan kontrak pemanggilan web dan aturan label.

## Persiapan lokal jalur struk resmi

Signer server-only mempertahankan ID, ordinal, nomor transaksi, metode, nominal, status dan riwayat dari snapshot. Endpoint pratinjau memakai sesi pengguna, origin eksplisit, dan daftar pasangan aktor/terminal yang dikendalikan server. Endpoint meminta paket melalui prepare_receipt_gdi dan mencocokkan pembayaran serta aktor sebelum menandatangani hasilnya. Browser hanya memasok ID pembayaran dan kunci idempotensi. Semua flag tetap mati. Fixture sintetis saja yang diuji.

Di cabang review, tombol Cetak Struk dapat diarahkan ke pratinjau GDI secara eksplisit dengan VITE_POS58_OFFICIAL_PREVIEW_ENABLED, POS58_OFFICIAL_PREVIEW_ENABLED dan POS58_OFFICIAL_RPC_REVIEWED. Server memerlukan POS58_OFFICIAL_PREVIEW_ORIGIN, POS58_OFFICIAL_PREVIEW_BINDINGS (objek JSON dari UUID operator ke ID terminal), kunci privat pratinjau, dan pasangan aktor/terminal yang terdaftar di database. Pengaturan ini belum dipasang.

Jalankan Pendamping-POS58-Inbox.cmd dan pilih folder yang ditampilkan pada dialog browser Edge. Izin folder sesi menggunakan File System Access API. Setelah dipasangkan, satu klik menyerahkan satu atau dua paket yang ditandatangani secara independen, satu per pembayaran. Kunci disimpan per pembayaran di sessionStorage. Pendamping memvalidasi paket dan menyimpan tanda terima pratinjau per print_request_id sehingga pengulangan atau restart tidak membuka pratinjau ganda. Hasil serah terima yang tidak pasti berhenti untuk pemeriksaan. Dialog cetak browser tidak dibuka sebagai fallback. Penyerahan ini selalu Preview Only.

Fondasi pending terpisah membuat tiga tabel kosong dengan RLS, constraint pembayaran/receipt/ordinal, dan RPC kompatibel yang belum diberi akses aplikasi. Fondasi hanya menerima snapshot yang sudah diterbitkan oleh sumber otoritatif. Ia tidak membuat snapshot dari data mutable atau memuat data LIVE. Hardening berikutnya menutup akses RPC lama, mewajibkan pengikatan terminal dan menyediakan kanal bukti spooler server-only.

Klien terautentikasi tidak dapat menulis status spooler, ketidakpastian atau konfirmasi fisik. Verifier server hanya menerima observasi teknis bertanda tangan dari terminal yang terdaftar. Bukti yang dicatat mengikat ID event, terminal, permintaan, Job ID Windows, dan waktu database. Konfirmasi fisik membutuhkan Owner yang diverifikasi secara terpisah dan bukti job yang sudah tercatat pada permintaan tersebut. Penyambungan transport bukti Windows dan verifikasi Owner ke endpoint staging masih menjadi gate. UI produksi tetap nonaktif.

## Bukti instalasi dan UAT STAGING, 5 Desember 2026

- Target positif bgtztcfbkcrvcipxbfti, Baturaden-25-Staging, ACTIVE_HEALTHY. Sebelum instalasi, transaksi dan pembayaran berjumlah nol. Kolom payments.id dan payments.transaction_id adalah UUID wajib, PK payments(id) ada, can_frontdesk(uuid) dan has_role(uuid,app_role) mengembalikan boolean, dan literal owner kompatibel.
- Fondasi SHA-256 75e7c762b07bb690465bcfcf9a406bec7fa31f0a39c083f67d73e1e0b0c66a74 tercatat sebagai migrasi STAGING 20261205042934. Hardening SHA-256 0c3a8dd8fea2cf1b12cc5694f8eba83428f18ffcabcb3813d66393cd43824f38 tercatat sebagai 20261205043017. Kedua instalasi memakai transaksi dengan batas waktu lock dan statement. Rollback skema kosong diuji di PostgreSQL disposable sebelum instalasi dan tidak digunakan di STAGING.
- Pascainstalasi, tiga tabel receipt dan tiga tabel internal memiliki RLS. Tidak ada SELECT klien authenticated langsung pada keenam tabel. RPC baru memakai SECURITY DEFINER dan search_path pg_catalog, public. Anon tidak dapat menjalankan RPC receipt. Kanal bukti hanya diberikan kepada service_role. Fungsi legacy internal tidak dapat dipanggil klien.
- UAT SQL aktual memakai fixture sintetis dalam satu transaksi rollback. Owner menyiapkan Cash dan QRIS sebagai dua receipt berordinal 1. Receptionist membuat salinan Cash berordinal 2. Pengujian menolak aktor tanpa izin, penggunaan ulang lintas receipt, aktor, dan terminal, serta klaim bukti dari klien biasa. Kanal service_role mencatat job sintetis 901, menolak ID lain dan konfirmasi Receptionist, lalu menerima konfirmasi Owner untuk job yang cocok. Permintaan terpisah masuk SUBMISSION_UNCERTAIN tanpa Job ID dan tidak dapat maju otomatis ke SPOOL_SUBMITTED.
- Tiga snapshot sintetis hasil RPC STAGING ditandatangani dengan kunci sementara lokal dan masuk Pendamping Windows Preview Only. GDI menerima 57,81 × 128,00 mm untuk dua receipt asli dan 57,81 × 132,26 mm untuk salinan, semuanya 203 dpi tanpa clipping. Proses Windows baru mengabaikan ketiga replay. Tidak ada cetak fisik.
- Pascapengujian, transaksi, pembayaran, receipt, permintaan, terminal, bukti, dan akun sintetis semuanya nol. Trigger penomoran transaksi aktif kembali. Tidak ada data pelanggan atau nomor transaksi resmi yang dipakai.

Login browser Owner/Receptionist dan klik pada aplikasi terautentikasi belum diuji dalam rangkaian ini. Aktor diuji melalui role dan klaim sesi SQL di STAGING. Serah terima dua paket dari tombol diuji di harness browser, sedangkan bukti Windows di atas menggunakan snapshot yang benar-benar dikembalikan oleh RPC STAGING. Job ID dan konfirmasi fisik pada SQL adalah fixture, sehingga pengumpulan bukti dari spooler riil serta pencatatan melalui endpoint server masih belum lulus end-to-end.

Pendamping menerima paket versi B25POS58O1 melalui pemilih berkas yang sama. Format ini memakai public key tersendiri di pos58-official-preview-public-key.json. Import memeriksa tanda tangan, terminal, masa berlaku, skema dan tipe field. Paket resmi tahap ini selalu Preview Only. Ia tidak dapat dirender melalui jalur PrintOnce, diterbitkan ulang melalui generator DEMO, atau mencatat keberhasilan cetak. Pendamping menghitung label SALINAN dari ordinal yang ditandatangani. Renderer mempertahankan logo, ukuran 203 dpi, klip dan ruang footer baseline. Riwayat di atas 20 pembayaran ditolak untuk pratinjau ini. UAT resmi perlu menyepakati penanganan riwayat panjang tanpa menghilangkan data.

Untuk alur satu klik setelah UAT, tombol web akan mengirim referensi pembayaran dan kunci idempotensi ke server. Server harus menentukan terminal dari pemasangan terverifikasi, memanggil RPC yang sudah diperbaiki, dan menerbitkan paket dari snapshot otoritatif. Mulai dengan handoff berkas saat UAT. Untuk penerusan otomatis, rancang kanal terotorisasi dari origin terdaftar ke pendamping terpasang, tanpa menerima instruksi cetak arbitrer dari halaman lain. Pemilihan antrean dan parameter GDI dikendalikan instalasi Windows.

### Penerbit snapshot dan audit spooler

- Patch pending 20261206000000 menerbitkan snapshot ketika permintaan GDI pertama yang sah disiapkan. Nominal dan data pembayaran dibaca server dari ledger, termasuk riwayat metode pembayaran dan alokasi refund. ID pembayaran unik dan perubahan pada snapshot tertolak. Salinan memakai snapshot yang sama sejak penerbitan pertama. Template aktif 58 mm disimpan bersama snapshot. Preview Windows memakai layout GDI yang sudah lulus, sehingga perubahan template cetak kustom masih perlu UAT. Transaksi dengan biaya perpanjangan atau overtime tertolak sampai aturan penggabungan ledger tersebut diverifikasi.
- Penerima HTTP /api/pos58/spool-evidence memerlukan POS58_AUDIT_ENABLED, POS58_AUDIT_ORIGIN, dan POS58_AUDIT_TERMINAL_PUBLIC_KEYS. Windows dapat mengirim satu bukti bertanda tangan dengan opsi AuditOrigin. Kunci privat terminal tetap di Windows Certificate Store. Jika jawaban server tidak pasti, amplop tetap ada di jurnal bukti lokal. Pengiriman struk tidak diulang otomatis.
- Konfirmasi fisik berasal dari sesi Owner dan memerlukan event spooler terverifikasi yang masih terikat pada permintaan serta Windows Job ID yang sama. Paket Preview Only tidak menghasilkan event fisik. Aksi konfirmasi belum dihubungkan ke layar audit aplikasi, dan jalur cetak resmi tetap belum diaktifkan.
- Uji database disposable mencakup Cash dan QRIS, penerbitan ulang idempoten, salinan setelah perubahan transaksi/katalog, deposit booking, refund beralokasi, serta penolakan konfirmasi oleh Receptionist atau konfirmasi yang memakai job dari permintaan lain. Patch pending belum dipasang ke STAGING. UAT browser nyata masih memerlukan sesi Owner dan akun Receptionist STAGING yang disetujui.

### Checkpoint STAGING setelah persetujuan Owner

- **PASS** — Target Baturaden-25-Staging `bgtztcfbkcrvcipxbfti` ACTIVE_HEALTHY. Patch snapshot tercatat sebagai migrasi STAGING `20261205045520`. Definisi dan ACL lama dicadangkan. Rollback diuji di database disposable dan mempertahankan tiga snapshot fixture. ACL aktual membatasi penerbit internal ke pemilik fungsi, `prepare_receipt_gdi` ke authenticated, serta konfirmasi fisik ke service_role.
- **PASS** — Fixture rollback STAGING menghasilkan dua snapshot Cash dan QRIS. Replay identik memakai permintaan yang sama. Replay lintas pembayaran tertolak. Simulasi audit SQL menerima replay identik, menolak perubahan Job ID, dan hanya mengizinkan konfirmasi Owner setelah bukti spooler yang valid. Bukti simulasi berstatus tidak pasti tidak dapat dikonfirmasi.
- **PASS parsial** — Satu akun Receptionist sintetis berhasil autentikasi melalui API STAGING. Permintaan dari terminal yang belum dipasangkan tertolak. Dua hasil snapshot RPC STAGING ditandatangani dengan kunci ephemeral lokal dan diterima Pendamping Windows dalam mode Preview Only. Delapan tes lulus, termasuk penolakan paket salah terminal, kedaluwarsa, dimodifikasi, dan diimpor ulang.
- **BLOCKED** — Belum ada sesi browser Owner STAGING. Alur klik tombol Cetak Struk pada browser terautentikasi untuk kedua peran belum dibuktikan. Login API dan penyerahan paket dari hasil fixture SQL menguji bagian yang berbeda. Audit spooler menggunakan simulasi. Konfirmasi tersebut tidak mewakili pengamatan hasil fisik.
- **PASS cleanup** — Sesi Receptionist dicabut. Akun, identitas, role, dan baris karyawan sintetis dihapus. Jumlah residu template, transaksi, pembayaran, snapshot, permintaan, bukti audit, terminal, tamu, paket dan kamar fixture adalah nol. Migrasi skema tetap terpasang di STAGING. Antrean POS-58 (1) melalui USB002 kosong. Log operasional PrintService sedang nonaktif, sehingga antrean hanya menunjukkan keadaan saat diperiksa. Uji Preview Only menolak PrintOnce di tingkat program.

### UAT Edge Receptionist

- **PASS** — Playwright menjalankan Microsoft Edge dan login melalui formulir aplikasi lokal di `127.0.0.1:4184`. Permintaan autentikasi berhasil pada proyek `bgtztcfbkcrvcipxbfti`. Browser membuka transaksi sintetis pada halaman Transaksi dan menekan tombol Cetak Struk dalam detail. Kunci penandatangan dan pasangan terminal berlaku hanya selama UAT. Harness menggantikan dialog pemilih folder dengan folder Windows sementara. Browser menjalankan handoff aplikasi, dan Pendamping memproses berkas nyata dari inbox tersebut.
- **PASS** — Cash dan QRIS menghasilkan masing-masing satu snapshot dan satu permintaan di STAGING dengan nomor cetak 1. Klik ganda menghasilkan tepat dua permintaan awal untuk dua pembayaran. Setelah refresh, kedua ID permintaan tetap sama. Proses Pendamping Windows baru mengabaikan paket yang telah dikonsumsi. Simulasi gagal tulis menampilkan status penyerahan tidak pasti dan tidak menulis paket baru. Antrean POS58 kosong saat diperiksa.
- **PASS lokal** — Formulir konfirmasi hasil fisik tersedia di Pengaturan untuk Owner di balik `VITE_POS58_AUDIT_CONFIRMATION_ENABLED`. Formulir meminta ID permintaan, ID bukti spooler, serta pernyataan bahwa Owner memeriksa hasil fisik. Pengujian lokal mencakup klik ganda, retry dengan ID konfirmasi yang sama, dan penolakan role selain Owner oleh server. Kedua tes lulus.
- **BLOCKED** — UAT browser Owner menunggu sesi Owner STAGING. Transport audit Windows hingga pencatatan STAGING memerlukan kredensial server STAGING yang belum tersedia pada runner lokal. Validasi bukti fisik memerlukan izin cetak terpisah. Struk untuk transaksi extend/overtime tetap tertolak sampai aturan ledger disetujui.
- **PASS cleanup** — Pemeriksaan setelah pencabutan sesi dan penghapusan akun menunjukkan nol sesi, akun, identitas, role, karyawan, sesi kas, template, transaksi, pembayaran, snapshot, permintaan, terminal, bukti audit, serta entitas fixture. Flag konfirmasi Owner belum diaktifkan. Tidak ada sesi Owner yang diubah.

Sebelum pengiriman fisik resmi, buat reservasi jurnal yang tahan restart dengan print_request_id serta pasangan payment_id dan print_no. Sinkronkan hasil melalui kontrak RPC yang telah diaudit, dengan korelasi Job ID Windows. Bedakan pengiriman spooler, status tidak pasti, dan konfirmasi fisik operator. Pada kegagalan tidak pasti, blokir retry dan fallback browser otomatis. Pengujian ini tidak mengaktifkan flag, mendaftarkan terminal produksi, atau memasang komponen Windows secara permanen.
