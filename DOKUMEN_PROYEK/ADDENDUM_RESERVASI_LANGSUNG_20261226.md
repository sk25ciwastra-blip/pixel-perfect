# Reservasi langsung — 26 Desember 2026
Baseline main: PR #526, c7be889958ce71602a28b2cf53b80b61c672f490.
Owner menyetujui satu form, pembayaran nyata DP/Lunas, langsung Booking dan bukti resmi; tanpa kartu QRIS atau konfirmasi kedua untuk reservasi baru. Kartu dan antrean lama tetap tersedia untuk penyelesaian riwayat lama.
Migration 0040 hanya menyimpan permintaan di penawaran. Untuk Booking langsung diperlukan kontrak atomik tambahan. SQL berikut **PENDING** (bukan migrasi aktif), tanpa perubahan Cloud/feature flags/printer. Frontend hanya berpindah setelah RPC kesiapan mengonfirmasi akses dan backend; jika belum terpasang, alur lama tetap tersedia. Tidak ada penggunaan kredit Lovable atau Publish.
Uji lokal: 24 kontrak UI/regresi PASS, PostgreSQL sintetis untuk DP, Lunas gabungan, ACL, rollback, riwayat, dan 0040 PASS; build PASS. CI/merge, sinkron Lovable dan UAT LIVE belum diverifikasi. Langkah berikut: uji lokal/CI, persetujuan aktivasi SQL terpisah dan UAT terkontrol setelah aktivasi.

## Aktivasi backend LIVE — 26 Desember 2026
- PR #527 merged (`7730fce2f7bd352c4eab722e81e1811308d8742c`); 31 workflow PASS sebelum aktivasi.
- Owner memberi izin khusus aktivasi 0041 dan penggunaan kredit backend. Backup terbaru tampak di panel Lovable pada 26 Desember 03:03:17 WIB. Owner secara eksplisit mengecualikan uji restore terisolasi **hanya untuk 0041**; restore belum teruji, kebijakan umum tidak berubah.
- Lovable menerapkan migrasi resmi transaksional `drizzle/migrations/0041_direct_paid_reservation.sql`, commit `6f1b3ab03d2f216ee320d12abbd81b673cc566a2`. Blob identik `113aafe80a9b5bb1442008d9419944b7c132422f`. Ledger 42 entri, SHA256 terbaru `8dab114da9a3fe0cb58820eca723a1aedf5ea8c83dce8132e8877bfde3405972`.
- Verifikasi READ-ONLY independen: tabel privat ada, RLS aktif, tidak dapat SELECT/INSERT oleh authenticated; kedua RPC tersedia dengan EXECUTE authenticated=true, anon=false, service_role=false. Tabel baru kosong. Lovable melaporkan writer lama tidak berubah, data operasional sebelum/sesudah sama, build OK, dan tipe RPC terbit di GitHub. Tidak dilakukan transaksi uji LIVE, perubahan printer, fitur lain atau Publish.
- Status backend **ACTIVE**, frontend LIVE belum dipublish dan UAT belum PASS. CI regresi setelah aktivasi diperiksa lewat PR terpisah.
