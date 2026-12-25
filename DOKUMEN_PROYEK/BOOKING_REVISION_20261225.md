# Perubahan Booking terpadu — 25 Desember 2026
**Status: kandidat review, belum diterapkan ke Cloud atau dipublikasikan.**

Akses Owner, Receptionist, Supervisor non-training. Booking aktif tanpa check-in aktual; perubahan waktu/paket maksimal 2 jam sebelum jadwal lama dan minimal 2 jam sebelum jadwal baru. Pindah kamar saja tetap dapat dilakukan sampai jadwal checkout, dengan kamar tujuan READY dan bebas bentrok. Tipe/paket/jadwal dihitung server, tarif tanggal merah/cuti bersama dan khusus Tahun Baru menggunakan fungsi resmi. Kamar sama kelompok/paket/musim mempertahankan harga yang disepakati. Biaya administrasi pindah kamar Booking nol; tarif menginap aktif tidak berubah.

Tagihan baru = max(tarif baru termasuk tamu tambahan yang telah tercatat, total dibayar, harga lama jika lunas). DP, pelunasan, metode pembayaran, ID transaksi, sesi kas, komisi dan status HK tidak diubah. Tidak ada refund/pembayaran otomatis. Booking dengan charge/refund historis, data jadwal rusak, atau ledger tidak konsisten ditolak untuk peninjauan terpisah. Snapshot minimum DP semula dipertahankan; selisih pembayaran dilunasi dengan alur Booking. Alasan dan nomor konfirmasi wajib, log audit mencatat sebelum/sesudah serta actor; server mengunci transaksi dan kamar, memverifikasi quote lengkap saat simpan.

### Aktivasi
1. Pastikan CI TypeScript/build, kontrak alur dan PostgreSQL terisolasi PASS; uji role dan tampilan di staging. Jangan memakai transaksi nyata untuk UAT.
2. Minta persetujuan Owner spesifik untuk aktivasi SQL pending dan publish. Periksa schema/parity serta old RPC anchor pada Cloud. Ambil backup dan simpan definisi transfer serta grants reschedule untuk rollback. Jalankan pending SQL melalui jalur migrasi yang resmi; jangan gunakan query_database DDL karena repo punya drizzle/migrations.
3. Verifikasi grants baru, guard legacy, log dan quote tanpa mutasi terhadap data sintetis staging. Publish bundle yang cocok setelah SQL. Refresh PWA. Jangan publish fitur lain yang belum disetujui. Legacy client charged Booking pindah kamar ditolak dengan instruksi refresh; in-stay transfer tidak berubah.
4. Rollback terkoordinasi: pulihkan saved definition dan grants lama dan bundle terdahulu, hanya bila Owner setuju. Jangan rollback data Booking yang sudah sah atau pembayaran.
