# PR #511 — Satu struk untuk satu Tindakan Menginap (25 Desember 2026)

**Status:** kode dan tes di branch `review/b25-dashboard-fixed-actions`. **Belum publish, belum ada perubahan database.**

## Yang sudah berlaku tanpa aktivasi
- Empat tombol Aksi Status Kamar selalu tampil (Tindakan, WhatsApp, Check-in, Check-out); yang tidak tersedia redup dan nonaktif.
- Ubah Booking dan Tindakan Menginap terbuka langsung di Dashboard.
- Popup berhasil Tindakan Menginap: rincian tindakan, nominal per metode, Unduh PDF A5, Cetak Struk 58 mm, Selesai.
- Satu tindakan dengan dua metode = satu struk dengan nominal tiap metode.

## Yang menunggu persetujuan Owner
Satu struk 58 mm untuk **beberapa tindakan sekaligus** (misalnya Extend + Tambah Tamu) memerlukan:

1. **Aktivasi SQL** `supabase/pending/20261225_stay_action_receipt_batches.sql`
   - Hanya fungsi baca `public.read_stay_action_receipt_batches(uuid)`.
   - Alasan: bukti bahwa beberapa pembayaran berasal dari satu konfirmasi hanya ada di catatan privat migrasi 0034, yang tidak bisa dibaca aplikasi. Waktu yang sama tidak diterima sebagai bukti.
   - Tidak menulis data, tidak mengubah harga, komisi, sesi kas, hak akses atau PIN Owner.
2. **Pendamping Windows POS58 versi baru (Part 31)** — `scripts/pos58-print-companion.ps1` dari branch ini.
   - Pendamping Part 30 menolak paket dua metode dan paket Tindakan Menginap (gagal aman, tidak mencetak).
   - Layout thermal, margin 12 mm, jalur GDI, kunci, terminal dan jurnal cetak ganda tidak berubah.

Sebelum keduanya aktif, tombol Cetak Struk 58 mm pada popup menolak memecah satu konfirmasi menjadi beberapa struk dan mengarahkan ke PDF A5. Tidak ada cetak lewat browser.

## Bukti uji
- `node --test scripts/pos58-physical-contract.test.cjs`: 27 lulus, 2 dilewati (khusus Windows).
- Logika validasi dan isi struk pendamping dijalankan dengan PowerShell 7 di Linux; **Windows PowerShell 5.1 dan cetak fisik belum diuji**.
- Belum ada uji dengan transaksi nyata.
