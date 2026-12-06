# Part 21 — Rencana aktivasi operasional Pindah Kamar + Tambah Tamu
Tanggal audit: 6 Desember 2026 WIB. Kode tetap DRAFT, tidak merge/deploy LIVE.

## Fakta terverifikasi
- Supabase STAGING `bgtztcfbkcrvcipxbfti`: berhasil memasang 4 migrasi terjaga: Pindah Kamar; Tambah Tamu; Checkout; receipt POS58 versi STAGING.
- Dua uji transaksi sintetis memakai `BEGIN ... ROLLBACK`. Contoh CHECK-IN Standard/Paket 12 jam Rp150.000 → tambah tamu Rp50.000 → Superior administrasi Rp15.000 + selisih Rp10.000 = tagihan Rp225.000.
- Penerimaan Rp225.000 melalui Cash/QRIS, Checkout lunas, snapshot struk berjumlah Rp225.000 (Pindah Kamar Rp25.000, tamu Rp50.000), kamar asal dan tujuan DIRTY: PASS. Sesudah rollback: 0 transaksi/pembayaran/struk/sesi kas sintetis dan 0 kamar occupied.
- Uji definisi Checkout & issuer LIVE **di dalam transaksi STAGING yang di-rollback** juga PASS sampai hasil Checkout, snapshot receipt dan housekeeping.
- Lovable LIVE: 94 transaksi, 102 pembayaran, 2 Booking dan 5 CHECK-IN aktif, 1 sesi kas OPEN pada audit. Tidak ada data LIVE yang diubah.
- LIVE tidak memiliki RPC/tabel fitur baru. LIVE Checkout hash `90782a845faf74148158f54f17a74cd6`, issuer hash `0ac819a59fbe140957e3854540ee1779`. Jangan gunakan migrasi Checkout/issuer khusus STAGING pada LIVE.
- Pengaturan izin issuer LIVE berbeda: `authenticated` sudah memiliki direct EXECUTE, fungsi mengandung role guard; migrasi LIVE hanya mempertahankan hak sebelumnya, tidak memperluas.

## Berkas rilis
1. PR #341: `supabase/pending/20261206_room_transfer_owner_fee_atomic_DRAFT.sql` (sumber Pindah Kamar).
2. PR #342: `supabase/pending/20261206_add_guests_to_active_transaction_DRAFT.sql` (sumber Tambah Tamu).
3. PR #342: `supabase/pending/20261206_live_checkout_receipt_embedded_charges_compatibility_DRAFT.sql` (kompatibilitas khusus LIVE, dikunci hash).
4. **Gunakan hanya setelah release gate:** `supabase/pending/20261206_live_room_transfer_extra_guests_ATOMIC_RELEASE_CANDIDATE.sql` — gabungan semua dalam SATU transaksi dan pre/postcondition. Jangan jalankan tiga migrasi terpisah ke LIVE.

## Sebelum rilis LIVE — wajib
- [ ] Backup terkini yang mencakup 94+ transaksi, seluruh finance ledger/refunds/session/receipt dan Auth + struktur LIVE; bukti kemampuan restore/recovery dicatat.
- [ ] Reviewer DBA/keuangan meninjau migrasi atomik, tarif, idempotensi dan semua trigger LIVE (finance_prepare_payment, Booking DP, Training, Housekeeping, overtime).
- [ ] UAT browser memakai akun STAGING terisolasi untuk role Owner/Receptionist/Supervisor. Uji Booking sama/turun/naik, CHECK-IN sama/turun/naik, tambah tamu sebelum/sesudah check-in, split payment, retries, tabrakan booking, refund, komisi & closing.
- [ ] Pastikan pengujian struk pada Windows EPPOS PLUS POS58L Preview Only, tanpa cetak fisik otomatis. Verifikasi PDF/bukti digital dengan rincian baru.
- [ ] Integrasikan UI dari PR #341 & #342 dan jalankan semua CI pada HEAD gabungan.
- [ ] Setel aktivasi fitur **hanya** setelah database dan UI cocok. Tombol Tambah Tamu default OFF oleh `VITE_FEATURE_EXTRA_GUEST`, `VITE_FEATURE_EXTRA_GUEST_BACKEND_READY`, `VITE_FEATURE_EXTRA_GUEST_OWNER_APPROVED`, dan `VITE_FEATURE_EXTRA_GUEST_APPROVED_HOSTS` untuk hostname produksi yang tepat. Jangan aktifkan fitur thermal sebelum validasi terpisah.
- [ ] Persetujuan Owner untuk merge, publish, dan aktivasi berbayar. Hindari deployment saat sesi kas/pembayaran aktif tanpa prosedur maintenance dan rollback.

## Hasil yang belum dapat diklaim
- Belum ada UAT browser STAGING dengan karyawan sungguhan.
- Belum ada validasi restore backup LIVE terkini.
- Tidak ada merge, publish, pemasangan SQL LIVE, atau struk fisik.
- Sampai butir wajib dilengkapi, status rilis **NO-GO LIVE**.
