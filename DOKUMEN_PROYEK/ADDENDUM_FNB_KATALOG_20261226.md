# Dapur Baturaden — fondasi dan katalog, 26 Desember 2026

Owner menyetujui tahap 1 dan 2. Lingkup: navigasi Overview/Pesanan/Daftar Menu/Penjualan/Pengaturan, katalog bersama, kategori, nama/deskripsi/harga/foto, status tersedia/habis/nonaktif, pencarian/filters dan pratinjau pelanggan. Owner mengelola identitas/harga, receptionist dan supervisor non-Training hanya status tersedia/habis, Housekeeping baca katalog. Order, penjualan, kas dan printer belum aktif; tidak ada data contoh sebagai nilai bisnis.

Source: `src/routes/food-beverage.tsx`, `src/components/fnb-catalog.tsx`, `src/lib/fnb-placeholder-access.ts`. SQL **PENDING, REVIEW ONLY**: `supabase/pending/20261226_fnb_catalog_REVIEW_ONLY.sql`. Dua tabel katalog, RLS, RPC invoker, helper role privat, revisi optimistik, bucket foto privat. Tidak menyentuh sistem transaksi/finance. Tidak seed produk/harga. Foto baru memakai nama unik; foto lama tetap privat, pembersihan file yatim perlu prosedur terpisah. Katalog memuat ulang saat fokus/30 detik dan setelah simpan; pratinjau bukan URL publik.

Gate: workflow `b25-fnb-catalog.yml` menguji fixture PostgreSQL lokal terisolasi dan build/typecheck. Belum diaktifkan pada LIVE dan belum UAT browser. Jangan jalankan SQL Cloud tanpa izin Owner spesifik dan verifikasi. Setelah CI lulus, review aktivasi database terpisah, lalu publish dan uji akun Owner/Receptionist/Housekeeping. Panel Dashboard dan order tidak diaktifkan pada tahap katalog.

## Hasil review 26 Desember 2026

PR #531 MERGED: `0bef0ed18c514ffb0dea4762628475e8b299b744`. Head `e86775152fc8d5ea8c9d612f07f88089b1865146`: **22/22 CI SUCCESS**, termasuk workflow F&B (PostgreSQL disposable, typecheck, build). Lovable melaporkan source sinkron ke merge, ready. Publish baru belum dilakukan; SQL katalog tetap PENDING; UAT browser belum dilakukan. Langkah berikutnya: izin Owner spesifik untuk aktivasi backend katalog saja, preflight dan verifikasi role, kemudian Owner publish. Tidak ada pemakaian kredit Lovable atau mutasi data LIVE.
