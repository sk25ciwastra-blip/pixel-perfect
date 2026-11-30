# Gerbang akses karyawan dan PWA — 30 November 2026

## Masalah LIVE
- Housekeeping melihat pesan Lovable 'Anda tidak memiliki akses' sebelum masuk aplikasi.
- Published audience: Custom, hanya satu identitas Lovable yang ditargetkan.
- Login B25/Supabase tidak otomatis melewati lapisan Lovable.

## Hasil pemeriksaan read-only LIVE
- RLS enabled pada employees, finance_cash_sessions, guest_notes, guests, housekeeping_jobs, operational_calendar, payments, reservation_offers, rooms, transactions, user_roles.
- finance_training_is_restricted(uuid): anon EXECUTE berlaku.
- resolve_housekeeping_transaction(uuid): anon dan authenticated EXECUTE berlaku.
- Kedua helper SECURITY DEFINER dipanggil dari fungsi internal; ACL dapat dipersempit dengan regresi.
- Masih ada fungsi SECURITY DEFINER lain dengan anon EXECUTE. Review guard dan izin satu per satu sebelum rilis Public.

## Jalur perbaikan
1. Sementara: Owner mengundang identitas Lovable staf melalui kontrol akses Custom. Akun aplikasi B25 tetap wajib untuk masuk.
2. SQL perbaikan disiapkan di supabase/pending/20261130_pwa_release_internal_rpc_acl_review.sql; jangan jalankan sebelum backup, persetujuan Owner spesifik, dan peninjauan dependensi.
3. Verifikasi pembatasan anon dan tes role Owner/Receptionist/Housekeeping, Housekeeping sampai READY dan keuangan sesuai izin.
4. Jalankan scan keamanan Lovable untuk versi rilis dan bereskan temuan kritis. Periksa build published terbaru.
5. Setelah gate PASS dan Owner mengizinkan, ubah audience ke Public. Public artinya halaman login dapat diakses semua orang, bukan data aplikasi terbuka.
6. Uji akses anonim diarahkan ke login; uji role HK dari perangkat asli dan instalasi PWA setelah publish.

## Rollback
- Catat ACL dan konfigurasi audience sebelum melakukan perubahan.
- Jika regresi gagal, tahan Custom dan kembalikan hanya izin yang terbukti diperlukan.
- Jika rilis Public bermasalah, kembalikan Custom dan cabut rilis berisiko sesuai kontrol Lovable.

## Definisi PASS
- Housekeeping dapat membuka halaman login tanpa akun Lovable pada audience Public.
- Anon tidak dapat mengakses data tamu/keuangan atau RPC yang tidak berizin.
- HK hanya mendapat menu dan tindakan sesuai perannya.
- Tidak ada data transaksi ataupun status kamar yang berubah akibat audit keamanan.