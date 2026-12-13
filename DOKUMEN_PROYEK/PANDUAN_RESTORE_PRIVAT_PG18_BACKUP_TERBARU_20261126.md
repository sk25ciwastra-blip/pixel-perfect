# Baturaden 25 Homestay — Panduan uji restore privat backup LIVE terbaru

> **PEMBARUAN 14 DESEMBER 2026:** [Manifest 63 tabel](B25_LIVE_CATALOG_SNAPSHOT_20261214.json) menggantikan manifest 52 tabel sebagai baseline terbaru. 63 RLS, 155 fungsi, 68 policies, 163 indeks, 64 trigger, 116 FK. Cadangan 45 tabel yang terakhir terdokumentasi kekurangan setidaknya 18 tabel. Backup privat terbaru dan isolated restore belum terverifikasi. Recheck katalog sebelum restore. Pengujian sintetis bukan backup asli. Gunakan manifest 20261214 pada kedua contoh perintah di bawah.

> **PEMBARUAN 29 NOVEMBER 2026 — Manifest LIVE terbaru: 52 tabel, semuanya RLS aktif.**
> Manifest lama 26 November (51 tabel) kini bersifat HISTORIS. Baca
> [Snapshot metadata 29 November](B25_LIVE_CATALOG_SNAPSHOT_20261129.json).
> Perubahan tambahan adalah tabel `guest_profile_history`. Total metadata baru:
> 124 fungsi, 64 policies, 136 indeks, 56 trigger, dan 96 FK.
> **Ini hanya snapshot katalog, BUKAN backup/restore.** Backup ZIP terakhir yang
> tercatat dalam checkpoint ini tetap arsip 25 November (45 tabel), sehingga
> belum mencakup minimal tujuh tabel yang muncul kemudian.
> Sebelum menjalankan mode `inspect` atau `restore`, pastikan ZIP privat baru
> telah diekspor dan periksa ulang katalog LIVE agar snapshot 29 November masih
> akurat. Jangan menurunkan syarat tabel demi meloloskan arsip lama.
> Perintah contoh di bawah menunjuk manifest 29 November; backup fisik privat
> dan uji isolated restore masih **BELUM PASS**.

**Tanggal:** 26 November 2026 (WIB)  
**Status:** prosedur/alat **tersedia dalam PR review**, **belum ada backup LIVE baru, belum ada restore LIVE yang PASS, dan belum ada izin aktivasi SQL Overtime**.

## Alasan membuat alat baru

Backup privat `pixel-perfect-homestay-hub_261125.backup.zip` dari 25 November berisi **45** tabel publik, sedangkan LIVE telah memiliki **51** pada audit 26 November. Enam tabel tambahan mencakup dua tabel penawaran, dua tabel template WhatsApp, dan dua tabel profil homestay. Backup 25 Nov **tidak dapat dijadikan satu-satunya pemulihan aplikasi terkini**. Supabase Staging memiliki **33 tabel** dan tidak dipakai sebagai lokasi restore. Bukti sintetis rollback PR #181 tetap PASS tetapi tidak menggantikan full restore.

## Berkas dan keamanan

- `scripts/b25_restore_private_windows_pg18.py`: pengganti runner Windows lama yang **tidak lagi terkunci ke ZIP 25 November**. Dapat membaca ZIP ekspor LIVE baru, meminta SHA-256 independen untuk mode restore, memeriksa header PGDMP dan `pg_restore --list`, membandingkan **nama tabel** dengan manifest, kemudian *opsional* memulihkan ke cluster PG18 baru yang hanya listen `127.0.0.1`.
- `DOKUMEN_PROYEK/B25_LIVE_CATALOG_SNAPSHOT_20261126.json`: **metadata publik saja**, hasil `SELECT` dari LIVE 26 Nov; **51 tabel publik**, 51 tabel RLS, 123 fungsi, 63 policies, 134 indexes, 55 triggers dan 95 foreign keys. **Manifest adalah snapshot tanggal tersebut**, bukan jaminan tidak berubah.
- `scripts/test_b25_restore_private_pg18.py`: tes Python dengan **ZIP sintetis palsu**, tanpa dump nyata.
- Workflow GitHub hanya mengetes keamanan parser/metadata pada ZIP sintetis palsu. **Tidak ada backup sensitif dikirim ke GitHub, CI, atau repo.**
- Runner **hanya untuk Windows** dengan PostgreSQL 18 tools terpercaya (`pg_restore.exe`, `initdb.exe`, `pg_ctl.exe`, `createdb.exe`, `psql.exe`). Jalur koneksi, database dan port target Cloud **tidak dapat diisi dari CLI**: fungsi restore selalu memakai cluster/temp database lokal baru dan SCRAM.

**Status pengujian pengaman:** **9/9 unit test PASS** pada [GitHub Actions run #45753838684](https://github.com/sk25ciwastra-blip/pixel-perfect/actions/runs/45753838684) untuk ZIP **sintetis** dan metadata LIVE 51 tabel. Pengujian ini **tidak** menjalankan PostgreSQL 18 restore nyata dan tidak membuktikan kompatibilitas backup baru yang belum ada. Skrip tetap dalam PR review hingga di-merge sesuai izin Owner.

## Gerbang sebelum memulai — ekspor baru harus tersedia

**Ekspor terbaru saat audit masih 25 Nov.** Owner perlu mendapatkan **file ZIP asli ekspor LIVE setelah skema 51 tabel** lewat Lovable Cloud di akun sendiri, lalu menyimpannya **di luar direktori GitHub**, misalnya folder privat lokal yang terenkripsi. Jangan unggah backup ke ChatGPT, GitHub, Google Drive publik, staging, atau CI. Backup baru mungkin membutuhkan PostgreSQL tooling lebih mutakhir jika formatnya berubah; script ini secara sengaja memerlukan versi 18 dan akan STOP bila tidak kompatibel.

Catat tanggal/jam ekspor dan checksum yang diverifikasi secara independen dari sumber yang dipercaya. **SHA yang hanya dihitung dari ZIP yang sama tidak membuktikan asal-usulnya**.

Sebelum memakai ZIP baru, **periksa kembali katalog LIVE read-only dan bandingkan manifest**. Jika ada tabel tambahan atau perubahan definisi setelah 26 November, buat **snapshot baru yang ditinjau Owner**; jangan menyiasati pemeriksaan dengan mengurangi ekspektasi atau menyesuaikan hasil secara asal.

## Penggunaan Windows PowerShell (lokal, tidak mengakses Cloud)

Lakukan **inspeksi saja** dulu (tidak ada database lokal yang dibuat):

```powershell
py -3 scripts\b25_restore_private_windows_pg18.py `
  --backup "D:\B25-PRIVATE\backup-live-terbaru.backup.zip" `
  --manifest "DOKUMEN_PROYEK\B25_LIVE_CATALOG_SNAPSHOT_20261214.json" `
  --postgres-bin "D:\PostgreSQL18\bin" `
  --mode inspect `
  --report "D:\B25-PRIVATE\b25-inspect-report.json"
```

Inspeksi menghasilkan status **`INSPECT_PASS_TOC_AND_TABLE_NAMES_ONLY`** jika ZIP/PGDMP/TOC cocok dan 51 nama tabel ditemukan. **Bukan bukti restore.** Bila ZIP 25 November digunakan, pemeriksaan wajib gagal dengan `BACKUP_TABLE_SET_DIFFERS_FROM_CURRENT_LIVE`.

Setelah arsip baru lolos TOC dan SHA ZIP sudah diverifikasi secara **independen**, lakukan **restore hanya di komputer lokal**:

```powershell
py -3 scripts\b25_restore_private_windows_pg18.py `
  --backup "D:\B25-PRIVATE\backup-live-terbaru.backup.zip" `
  --manifest "DOKUMEN_PROYEK\B25_LIVE_CATALOG_SNAPSHOT_20261214.json" `
  --postgres-bin "D:\PostgreSQL18\bin" `
  --mode restore `
  --ack-isolated-restore `
  --expected-zip-sha256 "<SHA256-ZIP-ASLI-YANG-SUDAH-TERVERIFIKASI>" `
  --report "D:\B25-PRIVATE\b25-restore-report.json"
```

Status `LOCAL_RESTORE_PASS_LIMITED_NOT_CLOUD_RECOVERY` berarti **sebagian pemulihan skema/data lokal dan hitungan katalog** lulus (tabel/fungsi/policy/index/trigger/FK). Perhatikan runner memakai `--no-owner --no-acl`, sehingga tidak membuktikan hak akses role asli, Auth login, file fisik Storage, secrets, perilaku API Supabase, ataupun cutover Cloud. Hasil runner ini **tidak boleh sendiri mengubah NO-GO menjadi GO**.

Jika timbul `LOCAL_RESTORE_FAILED_DEPENDENCIES_OR_COMPATIBILITY`, `BACKUP_TABLE_SET_DIFFERS_FROM_CURRENT_LIVE`, checksum mismatch, atau kegagalan shutdown cluster lokal: **STOP**, simpan laporan metadata privat untuk dianalisis, **jangan** mencoba restore pada Cloud LIVE/Staging sebagai jalan pintas.

## Batas otorisasi

- **TIDAK ADA:** backup LIVE baru yang diekspor oleh ChatGPT; tool Lovable yang terhubung hanya bisa melihat database metadata, tidak mempunyai aksi ekspor.
- **TIDAK ADA:** tindakan import/restore ke Supabase Staging ataupun Lovable LIVE.
- **TIDAK ADA:** perubahan Cloud SQL, template ACTIVE, transaksi, publish atau role.
- **TETAP PERLU:** backup LIVE baru, uji restore terisolasi, parity RLS/ACL/Auth/Storage yang ditinjau terpisah, dan **izin Owner khusus** sebelum SQL Overtime diaktifkan.

Acuan: [Gate Overtime](POIN4_OVERTIME_WHATSAPP_RELEASE_GATE_20261126.md), [Checkpoint Utama](CHECKPOINT_UTAMA_20261126.md), dan [Panduan Obrolan Baru](PANDUAN_MULAI_OBROLAN_BARU.md).


## Cara memperoleh ekspor baru melalui Lovable Cloud (30 November 2026)

Dokumentasi Lovable terbaru:
- [Advanced settings — Export Lovable Cloud data](https://docs.lovable.dev/features/advanced-settings)
- [Database — Backup and restore](https://docs.lovable.dev/features/database)

**Tindakan Owner di UI (MCP yang tersedia tidak memiliki export/download private archive):**
1. Buka proyek `https://lovable.dev/projects/017f6e78-15f2-4d07-a38c-87cb185279bf` dengan akun Owner.
2. Masuk **Cloud → Overview → Advanced settings**.
3. Di **Export project data**, pilih **Export data**; dalam kartu **Database** pilih **Export → Start export**.
4. Ketika Lovable mengirim pemberitahuan email bahwa ekspor siap, unduh arsip dari **Cloud → Storage** ke folder privat di komputer Owner **di luar repositori**. Jangan kirim ZIP, isi data tamu, NIK, password, token atau kunci ke GitHub, ChatGPT atau CI.
5. Catat hanya metadata: tanggal/waktu ekspor, **nama file**, ukuran, dan checksum lokal; sebelum menyatakan provenance tervalidasi dibutuhkan bukti hash independen yang tepercaya. Contoh read-only PowerShell (ganti path dengan lokasi file privat sebenarnya):

```powershell
Get-Item "D:\\B25-PRIVATE\\nama-file-ekspor" | Select-Object Name, Length, LastWriteTime
Get-FileHash "D:\\B25-PRIVATE\\nama-file-ekspor" -Algorithm SHA256
```

6. Sebelum memakai runner privat PG18, **periksa format unduhan sebenarnya**; contoh inspeksi sebelumnya mengasumsikan ZIP berisi satu custom archive PostgreSQL. Jika format berubah atau tidak cocok dengan PGDMP/TOC, **STOP** dan perbaiki alat secara terarah; jangan memaksa restore. Periksa perubahan katalog LIVE lagi, lalu gunakan manifest paling baru, saat ini `B25_LIVE_CATALOG_SNAPSHOT_20261129.json` (52 tabel).
7. Jangan pilih **Database → Backups → Restore to this backup** untuk uji coba. Fitur ini memulihkan database LIVE ke snapshot historis; data setelah waktu snapshot bisa hilang. Backup otomatis harian (sekitar 14 hari) berbeda dari ekspor yang dapat diunduh.

**Batas fitur Lovable:** satu ekspor per 24 jam, maksimal 5 GB; ekspor berisi struktur + data database, **bukan** berkas dalam Storage bucket, edge functions, secrets, atau password user yang siap dipakai. Buat rencana cadangan Storage/Auth secara terpisah. **Tidak ada bukti ekspor/restore baru hanya karena panduan ini dibuat.**
