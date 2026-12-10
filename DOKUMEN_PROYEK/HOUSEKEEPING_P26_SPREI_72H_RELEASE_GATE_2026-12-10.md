# P26 — Gate rilis pemeriksaan sprei 72 jam (10 Desember 2026)

## Keputusan Owner
- Maksimal **72 jam sejak penggantian terakhir** (waktu absolut, bukan hari kalender).
- Sebelum tujuh Checklist Kamar, petugas melihat tanggal terakhir ganti + pelaksana.
- Petugas memilih **Masih Bersih** atau **Ganti Sprei**. Masih Bersih hanya sebelum 72 jam dan jika riwayat ganti valid; tidak mereset umur sprei.
- Sprei kotor, basah, berbau, rusak wajib diganti tanpa menunggu batas jam.
- Tidak ada perawatan sprei checkout kedua yang didaftarkan terpisah di Tugas.
- Kamar **Terisi** yang melewati 72 jam tetap memerlukan izin akses tamu sebelum perawatan dapat dicatat.

## Perubahan GitHub
- `src/components/checklist-housekeeping.tsx`: dua pilihan sprei sebagai tahap pertama, tujuh checks tahap kedua, 1 tombol Simpan, verifikasi hasil backend dengan ID tetap.
- `src/routes/housekeeping.tsx`: akses dari Kamar/Tugas/Detail, status sprei dan riwayatnya di bottom sheet Detail; Owner/Supervisor override wajib mengisi alasan audit.
- `src/lib/housekeeping-linen-policy.ts`: satu konstanta 72 jam dan perhitungan jam akurat.
- `src/lib/housekeeping-maintenance-tasks.ts`: eliminasi tugas pengganti checkout yang duplikatif; layanan saat dihuni tetap menunggu izin.
- `src/components/housekeeping-v2.css`: kartu emas satin premium, header lama tidak berubah.
- `supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql`: RPC `hk_linen_status`, `complete_housekeeping_checklist_with_linen`, `hk_linen_inspection_status`, tabel audit `hk_linen_inspections`, trigger READY, dan pembatasan RLS.
- File SQL kewajiban *setiap checkout* sebelumnya telah dinonaktifkan karena bertentangan dengan keputusan Owner.

## Gate deployment (harus dijalankan berurutan)
1. Gunakan SQL **hanya pada STAGING** dan verifikasi minimal akun Owner + Housekeeping, akses RLS, dan data kamar. Jangan deploy frontend LIVE dahulu: sebelum RPC aktif UI baru akan memblokir simpan Checklist.
2. Uji **jam 71:59:59 vs 72:00:00** (server), riwayat belum ada, tamu checkout berulang, dan pilihan Masih Bersih tidak mengubah `housekeeping_maintenance`.
3. Uji Ganti Sprei: dibuat tepat satu record `housekeeping_maintenance` untuk satu UUID, dan audit `hk_linen_inspections` persisten.
4. Uji tujuh checks: semua PASS => READY; ada X + alasan => result needs_action ter-audit, status tetap CLEANING. Perbaikan lalu PASS menggunakan UUID baru.
5. Uji error jaringan sebelum/setelah commit: baca status dengan `hk_linen_inspection_status`; tidak boleh menampilkan sukses palsu atau menambah duplikat.
6. Uji dua operator bersamaan; role unauthorized, tamu TERISI, dan Owner/Supervisor override (harus memiliki alasan audit).
7. Uji HP dan desktop: Detail → Buka Checklist, Tugas, Riwayat, keterbacaan kartu, tidak ada scroll horizontal; header tidak berubah.
8. Publikasi LIVE **terkoordinasi** backend terlebih dahulu lalu frontend, dengan jendela operasional terkendali dan rencana rollback. Jika backend belum lulus, **jangan publikasi frontend**.

## Status pemeriksaan yang sudah tersedia
- GitHub Actions: unit/contract tests, build, TypeScript.
- SQL: dapat dicoba dalam transaksi STAGING `BEGIN; ... ROLLBACK;` untuk memastikan tanpa perubahan permanen.
- UAT LIVE dan aplikasi yang sedang digunakan **belum** dianggap PASS hanya dari tes kode.

**Dilarang** menyimpulkan seluruh alur sudah LIVE sebelum backend, browser HP dan role-gated UAT nyata selesai.
