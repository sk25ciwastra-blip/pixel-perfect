# F&B tahap 5 — checkpoint 26 Desember 2026
Baseline: PR #531–#534 telah merged; tahap 3 dan 4 memiliki migrasi native 0044/0045. Dashboard konsep B (#534) dipertahankan. Jangan ubah header mobile yang disetujui Owner.
Keputusan Owner: catat omzet dan kas F&B, TANPA komisi F&B, TANPA closing F&B, laporan harian WIB. Kas/QRIS, pengeluaran, rekening F&B terpisah dari Homestay. QRIS tetap verifikasi manual. Nomor BTRDFNB khusus saat pembayaran diterima. Koreksi pengeluaran dengan pembalik audit, bukan hapus. Refund penjualan belum memiliki kebijakan; jangan ubah.
Tahap 5: pending SQL review-only (bukan migrasi native), UI Penjualan, read-only ringkasan Owner, data bukti immutable. Cetak fisik POS58 harus melalui signer/companion yang sama dengan layout baru dan gate terpisah; tidak mengubah driver atau keamanan replay. Jangan aktifkan backend, flag, publish, atau melakukan transaksi LIVE tanpa izin khusus Owner.
## Hasil final kode
- PR #535 MERGED ke main, merge commit `0017d4d8f8e9afd972bff57c62a40ea914dcda23`; head diuji `d9aec3eac10a8d7c52ca0a8506364cd3906c6478`.
- 51/51 GitHub Actions workflow PASS. PostgreSQL sintetis, build, TypeScript, runtime kalender/dropdown, validasi/signature POS58 dan Windows companion PASS. Tes tidak melakukan pencetakan atau transaksi nyata.
- SQL `supabase/pending/20261226_fnb_finance_receipts_REVIEW_ONLY.sql` masih review-only. Belum apply ke backend LIVE, belum ada migrasi native tahap 5. Perlu persetujuan khusus Owner untuk aktivasi backend, pemeriksaan readiness/ACL dan pemisahan data aktual, tanpa transaksi uji nyata.
- Pembuktian sinkron Lovable, publish, UAT browser dan cetak fisik: BELUM. Flag `POS58_FNB_PHYSICAL_ENABLED` dan `VITE_POS58_FNB_PHYSICAL_ENABLED` tidak diaktifkan. Jangan ubah driver atau flag Homestay; uji companion F&B baru secara terpisah.
- Pengeluaran: key idempoten selama komponen aktif; setelah pindah halaman/reload cek laporan dahulu sebelum mengulang pencatatan yang hasilnya belum diketahui.
- Langkah berikut: minta persetujuan aktivasi backend saja, lalu verifikasi read-only. Publish oleh Owner, UAT terpisah setelah rilis. Refund F&B tetap ditunda.

