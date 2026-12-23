# Sidebar dan penyederhanaan Keuangan — 24 Desember 2026 WIB
Owner menyetujui menu kelompok Utama, Operasional, Manajemen, Sistem, serta Kinerja Karyawan terpisah, dengan Tim & Akses dan Laporan dipertahankan. Baseline PR #491 (preview synthetic only; source synced, Owner reviewed).
- Sidebar desktop kompak; scroll fallback pada layar pendek/zoom, bukan menu terpotong. Navigasi mobile tetap, Kinerja melalui Lainnya termasuk HK.
- Kinerja Karyawan di /kinerja-karyawan; akses baca contoh Owner, Receptionist, Housekeeping, Supervisor. Tidak membaca data gaji/keuangan, tidak menulis data. Akses role lain tetap.
- Setoran/Arus Kas bukan tab utama: submenu di Sesi Kas/Riwayat dan URL lama tetap berfungsi. Semua handler setoran, riwayat setoran, audit, closing, komisi, arus dan gate akses dipertahankan. Tidak ada perubahan formula/data, Cloud, Auth atau publish.
- Riwayat komisi contoh: total tim hanya saat semua karyawan; saat filter individu tidak mengulang nilai total.
- CI / source sync / publish / UAT: menunggu verifikasi PR; tidak mengklaim LIVE. Pengujian synthetic localhost, tidak menyentuh transaksi nyata.
- Berikutnya: Owner tinjau tampilan; keputusan absensi dan aturan komisi aktual tetap tertunda.
