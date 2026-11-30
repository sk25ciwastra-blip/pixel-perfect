# Baturaden 25 Homestay — Notifikasi PWA / Release Gate (30 Nov 2026)

## Keputusan Owner / jenis pemberitahuan
- Booking resmi dan Booking mulai 30 menit lagi; waktu Check-out resmi tercapai dan
  15 menit kemudian masa toleransi berakhir; tidak ada charge atau WhatsApp otomatis.
- Sewa check-in baru dan Check-out; pembayaran DP/pelunasan, Extend, dan Overtime
  **hanya setelah pembayaran tercatat**. Dua pembayaran untuk satu charge Extend/
  Overtime tidak mengirim duplikat; dua Extend berbeda tetap dua kejadian.
- Expense, Refund, Closing karyawan, alokasi Closing SETOR, DI_LACI, DIBAWA,
  setoran diajukan/terkonfirmasi, konfirmasi serah terima kas; Housekeeping DIRTY.
- Owner dan Supervisor: notifikasi keuangan lengkap. Receptionist: Booking,
  check-in/pembayaran/pengingat. Housekeeping: kamar yang perlu dibersihkan.
  Tidak mengungkapkan data keuangan Owner kepada staf lain.

## Yang sudah dapat diaktifkan tanpa SQL
- Pusat Notifikasi: satu provider di aplikasi, lonceng di header Android/desktop,
  daftar kejadian dan status baca per akun/perangkat, navigasi ke modul, izin browser.
- Saat aplikasi aktif, polling RLS read-only 20 detik, deteksi kejadian baru dan
  pemanggilan browser ServiceWorker.showNotification *setelah pengguna memberi izin*.
- Kode penyimpanan source events tidak ada; tiada mutasi transaksi maupun data keuangan.
- Jika query RLS gagal, peringatan ditampilkan; aplikasi lain tidak diblokir.

## Background Web Push — disiapkan, BELUM AKTIF
- Migration **pending**: `supabase/pending/20261130_b25_pwa_push_notifications_RELEASE_GATE.sql`
  membuat tabel subscriptions (akses sendiri), jobs/deliveries (hanya service_role),
  outbox idempoten untuk operasi yang tersimpan, pengingat WIB, claim worker dengan SKIP LOCKED.
- Edge (staged): `supabase/functions/b25-notifications/index.ts`
  memvalidasi secret Cron, mengecek role aktif & status transaksi terbaru,
  memakai VAPID dan mencatat delivery untuk setiap perangkat.
- SW di `public/sw.js` mendukung push dan klik tautan internal, tanpa cache data
  sensitif. Izin browser hanya diminta atas klik pengguna.
- Hanya token **publik** VAPID dikirim ke PWA, private key/service role/cron secret
  tidak pernah disimpan di file frontend/commit atau ditampilkan pada layar.
- Selama server belum teraktivasi, UI harus menjelaskan 'Push Server belum aktif',
  tidak boleh mengklaim notifikasi aplikasi tertutup berfungsi.

## Verifikasi skema read-only — 30 Nov 2026, sekitar 22.40 WIB
Pengaman kompatibilitas dijalankan lewat
`scripts/notifikasi-push-schema-preflight.READ_ONLY.sql` tanpa DDL,
tanpa transaksi finansial, tanpa mengubah data.

| Sumber | Hasil | Kolom tidak tersedia |
| --- | --- | --- |
| Lovable Cloud LIVE (proyek pixel-perfect-homestay-hub) | SCHEMA_COMPATIBLE_NOT_APPROVED (0 kolom hilang) | — |
| Supabase Baturaden-25-Staging (`bgtztcfbkcrvcipxbfti`) | BLOCKED_SCHEMA_DRIFT (2 kolom hilang) | `employees.deleted_at`, `transactions.demo_archived_at` |

**Keputusan:** Jangan menerapkan migrasi notifikasi di Staging yang belum
sepadan dengan LIVE. Preflight pada file SQL yang masih pending akan
langsung `RAISE EXCEPTION` sebelum menjalankan DDL jika ada kolom
wajib yang hilang. LIVE cocok secara struktur minimum tetapi **belum
mendapat persetujuan aktivasi**, belum ada bukti trigger, delivery, VAPID,
Cron, dan UAT pada perangkat nyata.

Status setoran resmi LIVE: `MENUNGGU_KONFIRMASI_OWNER`, `DITERIMA`,
`DITOLAK`, `BELUM_DITERIMA`. Notifikasi "Setoran Diterima Owner" hanya
boleh muncul untuk `DITERIMA` dengan `confirmed_at` terisi. Pengajuan,
penolakan, dan belum diterima harus dibedakan, termasuk pada log riwayat
dan Push Server.

## Langkah release Cloud (WAJIB approval Owner)
1. Selesaikan rekonsiliasi skema LIVE vs baseline: tabel transaksi, pembayaran,
   charge, expense, refund, sesi kas, alokasi, deposit, drawer handoff, HK, RLS.
   **Jangan jalankan migrasi hanya karena code sudah MERGED.**
2. Jalankan migration secara terisolasi/staging + tes trigger untuk semua sumber:
   no failed finance mutation, no duplicate payment split, tepat WIB, perubahan
   jadwal Booking, Extend setelah deadline, status checkout, user offboarding.
   Sematkan bukti SQL PASS; periksa advisors/policy/grants.
3. Dengan izin Owner eksplisit untuk Cloud, terapkan migration sekali lewat
   proses yang diaudit. Tidak ada backfill notifikasi transaksi lama.
4. Buat VAPID keypair secara aman dan atur secret **di server**, tidak di repo:
   `B25_VAPID_PUBLIC_KEY`, `B25_VAPID_PRIVATE_KEY`,
   `B25_VAPID_SUBJECT` (mailto: alamat domain Owner yang valid),
   `B25_NOTIFICATION_CRON_SECRET` (acak panjang, terbatas),
   `B25_PUSH_ENABLED=true`.
   `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` harus berada di lingkungan Edge.
5. Deploy Edge `b25-notifications` dengan gateway `verify_jwt=false`;
   `GET` hanya mengungkap public key; `POST` wajib Bearer cron secret.
   Jangan membuka endpoint POST untuk anon/JWT karyawan.
6. Konfigurasikan Supabase Cron untuk POST ke Edge `b25-notifications`
   setiap **1 menit**; simpan secret melalui Vault/secret management,
   bukan plaintext dalam query atau GitHub. Periksa jadwal, retry, log,
   tidak ada 4xx/5xx atau pengiriman ganda.
7. Dalam akun masing-masing, klik lonceng → Aktifkan Notifikasi Perangkat →
   Daftarkan Web Push. Test Android PWA, Chrome/Edge desktop; tutup PWA
   lalu kirim event data uji staging yang aman.
8. UAT Owner+Receptionist+Supervisor+Housekeeping; izin notifikasi ditolak;
   logout perangkat bersama harus menghapus subscription; staf nonaktif
   tidak mendapat push; RLS subscription user isolasi; dua metode pembayaran
   untuk charge Extend menghasilkan **satu** notifikasi; Extend kedua pada
   kamar yang sama menghasilkan **notifikasi kedua**; DIBAWA/SETOR menunjukkan
   status yang tepat. Uji penanganan server off tanpa mengganggu Closing.
9. Bila semua gate PASS, baru beri status ACTIVE dan publish PWA. Pantau error
   rate, antrian, staleness dan expired subscriptions.

## Perbedaan realistis
- Foreground polling tidak menjamin detik persis; interval 20 detik dan koneksi.
- Background push membutuhkan aktivasi Cloud, izin perangkat, jaringan, dan
  layanan OS; sistem operasi dapat menunda/menolak push.
- Untuk tindakan kritis, Dashboard dan alur manual Receptionist tetap pengaman.
- Teks lockscreen hanya mengabarkan jenis kejadian, **tanpa nama tamu, telepon,
  nominal, catatan expense, PIN, token, atau detail keuangan**.
