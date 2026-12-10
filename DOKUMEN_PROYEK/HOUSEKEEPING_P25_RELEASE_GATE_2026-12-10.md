# Baturaden 25 — Housekeeping P25 Release Gate (10 Des 2026)
## Implementasi antarmuka yang siap diuji
- Perawatan Berkala masuk ke **Tugas** dan **Riwayat**. Menu Lainnya tidak lagi menampilkan Perawatan.
- Satu pekerjaan = satu pemanggilan `record_housekeeping_maintenance` dengan UUID stabil, readback server, dan proteksi klik ganda.
- Kipas: interval **14 hari WIB** dan lebih awal ketika laporan kategori Kebersihan menyebut kipas; riwayat yang lebih baru menghapus pemicu awal.
- Toilet tetap harian/15 hari sesuai lokasi; tidak ada perubahan jadwal exhaust fan.
- Sprei checkout dan 48 jam dihitung secara tampilan dari metadata transaksi tanpa data pribadi tamu, **hanya setelah RPC projection server tersedia**.
- Perawatan kamar terisi tetap **MENUNGGU AKSES**, tidak dipaksa lewat fungsi existing.
- Warm-white / gold / premium 3D pada konten Housekeeping; **header asli tidak diubah**.

## Gate yang BELUM boleh dinyatakan LIVE/PASS
1. `supabase/pending/20261210_hk_checkout_sprei_readiness_REVIEW_ONLY.sql` wajib di-review, dijalankan di **STAGING** dahulu, dan diuji dengan akun role HK + Owner sebelum menyentuh LIVE.
2. Verifikasi setiap checkout yang baru memunculkan kewajiban sprei unik, termasuk beberapa checkout di kamar sama pada hari sama.
3. Verifikasi `complete_housekeeping_checklist` maupun `override_room_ready` gagal atomik jika sprei setelah checkout belum tercatat. Recheck room remains cleaning; jangan mengubah data transaksi keuangan.
4. Verifikasi laporan sprei selesai memenuhi tepat satu kewajiban checkout, idempotensi retry UUID, dan pencatatan dua operator bersamaan tidak duplikat.
5. **Aturan sprei selama menginap (48 jam) masih memerlukan mekanisme izin akses tamu yang diaudit, lalu RPC pencatatan khusus**. Jangan hapus blokir `occupied` untuk membuatnya lulus.
6. Periksa dukungan tabel `hk_issue_reports` pada lingkungan LIVE/STAGING sebelum mengandalkan pemicu kipas kotor.
7. Gunakan akun Housekeeping asli dan browser HP untuk UAT. Tes klik Bottom Sheet, pencatatan satu-per-satu, hasil server, Riwayat, hak akses, dan layout 3D.
8. Setelah backend STAGING PASS dan deployment LIVE disetujui, baru publikasi frontend Lovable dan verifikasi commit serta status deployment.

**Tidak ada perubahan pada data LIVE / skema LIVE dalam PR frontend ini.**
