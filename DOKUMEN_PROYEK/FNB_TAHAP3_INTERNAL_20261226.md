# Dapur Baturaden — F&B tahap 3 (internal)
26 Desember 2026 — review only

## Alur
Owner, Receptionist, Supervisor (bukan Training) dapat membuka ORDER dari Dashboard atau tab F&B > Pesanan. Pilih transaksi check-in aktif (arsip DEMO dan Booking dikecualikan); katalog aktif tersedia menjadi sumber harga. Simpan menghasilkan WAITING_PAYMENT, tidak masuk antrean dapur. Setelah petugas memeriksa uang benar-benar diterima untuk F&B, pilih CASH atau QRIS (tanpa default) dan nominal tepat. Status bergerak RECEIVED → PREPARING → READY → COMPLETE. Riwayat mencatat petugas dan waktu server; pembatalan hanya sebelum pembayaran. Housekeeping tetap katalog saja; role dapur khusus belum dibuat.

## Release gate
- Database SQL: `supabase/pending/20261226_fnb_internal_orders_REVIEW_ONLY.sql`; jangan apply otomatis. Memerlukan persetujuan Owner khusus dan migrasi native Lovable/Drizzle setelah audit skema.
- Kode tidak menulis ke tabel transaksi, pembayaran, kas, komisi, Closing, atau POS58 Homestay. UUID referensi transaksi disimpan tanpa foreign key ke modul Homestay agar tidak mengubah perilaku penghapusan transaksi. Status/room saat ini diperiksa ulang saat menerima pembayaran; kamar baru setelah pembayaran terlihat sebagai peringatan.
- Idempotency key unik per petugas dan payload; lock transaksi dan menu, snapshot harga dan revision, optimistic lock status. Jika pengiriman tak pasti, ulangi payload yang sama. Jangan meninggalkan form lalu membuat pesanan pengganti tanpa memeriksa daftar. Jika uang terlanjur diterima namun menu berubah atau tamu pindah, koordinasikan Owner sebelum pembatalan atau pengembalian.
- QRIS manual, bukan gateway. Riwayat 100 order final terbaru, antrean terbuka tidak dibatasi. Tahap 4 QR publik dan tahap 5 pelaporan/closing, refund pembayaran dan cetak struk belum masuk scope.
- PostgreSQL 17.11 disposable: PASS role, akses anon, akses tabel langsung, check-in/arsip, stale price, sold-out, total, duplicate request, payment, revision, sequence, cancel, audit, tidak menulis transaksi. TypeScript dan build lokal PASS pada snapshot; GitHub CI dan UAT LIVE tetap gate terpisah.
- Metadata LIVE diverifikasi SELECT information_schema saja; kolom operasional dan katalog yang digunakan tersedia. Tidak ada DDL atau perubahan data production.
