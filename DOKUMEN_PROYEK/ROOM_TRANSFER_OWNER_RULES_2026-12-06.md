# Pindah Kamar — keputusan Owner (6 Desember 2026)

## Aturan harga resmi

| Status transaksi saat perpindahan | Tipe sama | Turun tipe | Naik tipe |
| --- | --- | --- | --- |
| BOOKING, belum Check-in | Gratis (Rp0) | Gratis (Rp0), tagihan sesuai tipe awal tidak berkurang | Administrasi Rp10.000 + selisih tarif positif |
| CHECK-IN aktif | Administrasi Rp15.000 | Administrasi Rp15.000, tanpa refund | Administrasi Rp15.000 + selisih tarif positif |

- Perpindahan tepat sebelum konfirmasi Check-in Booking masih memakai ketentuan **BOOKING**. Setelah Check-in diproses, memakai **CHECK-IN**. Untuk walk-in yang belum dibuat transaksinya, pilih kamar tujuan sebelum Check-in; bukan pemindahan transaksi aktif.
- Selisih positif = max(0, tarif resmi kamar tujuan − tarif resmi kamar asal), memakai **paket yang sama dan day_mode transaksi yang sudah dikunci** (weekday/weekend); tidak mengambil tarif hari pemindahan jika berbeda dari hari transaksi.
- Urutan kelompok kategori untuk arah pindah: Standard < Superior < Deluxe; Superior A dan B mengikuti pricing_group katalog. Pemindahan downgrade **tidak pernah** memicu refund atau menurunkan price_snapshot.
- Menjaga ID transaksi, paket, CI/CO, data tamu dan histori pembayaran. Tambahan biaya menaikkan invoice total, dipisahkan dari pembayaran sebelumnya.

## Alur UX yang diharapkan
1. Buka **Pindah Kamar** dari Booking (juga sebelum Check-in) atau dari Status Kamar saat menginap.
2. Pilih tujuan yang aktif, **READY**, dan tidak bentrok hunian / Booking. Di popup tampil: nomor/tipe asal dan tujuan; harga asal dan tujuan pada paket/day_mode yang sama; administrasi; selisih; **Total Tambahan**; serta tanpa refund untuk downgrade.
3. Jika tambahan Rp0, konfirmasi dengan alasan 10–500 karakter dan ketik ulang nomor transaksi.
4. Jika tambahan >0, pilih satu atau dua metode **Cash / QRIS / Transfer**, periksa sesi kas aktif, konfirmasi rincian dan idempotency. Jangan pindahkan kamar jika pelunasan biaya pemindahan belum berhasil.
5. Saat CHECK-IN aktif, source harus berubah **dirty** untuk Housekeeping; destination menjadi **occupied**. Saat BOOKING, status fisik kamar asal/tujuan tidak boleh diubah.
6. Semua operasi harus **atomik** dengan transaksi dan kedua kamar terkunci, cek ulang tarif/tipe/status, double occupancy, jadwal serta sesi kas di server, audit append-only dan idempotency. Kegagalan apa pun rollback seluruh perubahan. Nominal yang tampil di client harus cocok dengan hitungan server.

## Keamanan & release gate
- Dilarang melakukan UPDATE room_id atau payments langsung dari browser.
- RPC lama `reassign_booking_room(uuid,uuid,text,text)` masih hanya untuk BOOKING tipe sama; jangan menyalahgunakannya untuk pindah berbayar.
- Constraint `finance_charge_events.kind` saat ini hanya `extend` dan `overtime`; perlu migrasi yang direkonsiliasi untuk `room_transfer` (serta pemeriksaan komisi, tanda bukti, closing, riwayat), **sebelum** mengaktifkan mutasi berbayar.
- Uji SQL terisolasi: 6 kombinasi biaya, booking bentrok, checkout/booking bersamaan, retry idempotent, rollback ketika pembayaran gagal, dua metode, komisi 7%, closing FINAL, source dirty/destination occupied, unauthorized/Training.
- **Tahap PR ini adalah fondasi kebijakan + preflight + tes, bukan fitur berbayar LIVE.** Tidak melakukan deploy migrasi ataupun memodifikasi uang/kamar LIVE sampai RPC, UAT dan release gate diverifikasi.

## Kompatibilitas Tambah Tamu (PR #342)
- Constraint jenis biaya tetap mengizinkan Extend, Overtime, Pindah Kamar **dan ExtraGuest**. Jangan menerapkan migrasi Pindah Kamar dengan versi sebelumnya yang akan menghilangkan ExtraGuest.
- PR #341 dan #342 masih DRAFT; merge/deploy masing-masing tetap ditahan sampai pemeriksaan skema dan UAT STAGING.

## Bantu Sesi Aktif (Owner/Supervisor)
- Pada Pindah Kamar berbayar, aktor Owner atau Supervisor boleh membukukan biaya ke sesi kas receptionist berstatus OPEN, sesuai fungsi otorisasi `finance_is_owner_or_supervisor` yang sudah ada di STAGING.
- `payments.recorded_by`, `finance_charge_events.processed_by`, dan `room_transfer_events.processed_by` menyimpan identitas **operator aktual**, sedangkan `cash_session_id` menunjuk sesi receptionist. Tidak pernah menukar aktor dengan pemilik sesi.
- Pengujian PostgreSQL sintetik memverifikasi pindah kamar saat menginap, biaya turun tipe Rp15.000, pembaruan Housekeeping, dan sesi bantuan. UAT browser STAGING tetap perlu dilakukan.
