# ADDENDUM PWA — 28 NOVEMBER 2026 (WIB)

## Keputusan Owner
Owner menyetujui pembangunan fondasi Progressive Web App (PWA) Baturaden 25 Homestay sebelum membeli domain. Domain khusus belum tersedia. PWA bersifat online-only untuk operasi penting; tidak ada persetujuan transaksi offline, penyimpanan tamu offline, atau mutasi Cloud.

## Implementasi source dan bukti
- **PR #215:** https://github.com/sk25ciwastra-blip/pixel-perfect/pull/215 — **MERGED**.
- **Merge commit:** `0a0d4932fde1509567c9571ce7a1049eb3d2e698`.
- **CI:** 20 checks SUCCESS, 1 SKIPPED, 0 FAIL sebelum merge; termasuk `pwa-foundation`, build dan typecheck.
- **Manifest:** `public/manifest.webmanifest` — nama/short name, ID/start/scope root, standalone, tema hitam, bahasa Indonesia.
- **Ikon resmi:** `public/pwa/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, dibuat dari gambar sumber resmi `public/assets/Logo_Resmi_BTRD25_Transparan.png` oleh `scripts/generate-pwa-icons.py`. Simpan sumber ini untuk reproduksi jika identitas diubah Owner.
- **Offline aman:** `public/sw.js` dan `public/offline.html`. Service worker hanya meng-cache halaman pemberitahuan offline; semua navigasi normal memakai network dan tidak meng-cache HTML operasi, API, sesi, tamu, booking, transaksi atau kas. POST tidak diintersep. Tidak ada sinkronisasi finansial offline.
- **Registrasi PWA:** `src/lib/pwa.ts` dan `src/routes/__root.tsx`. Tidak mengubah `AccessGate`, `PeranProvider`, ataupun flow operasional.
- **Tests:** `scripts/pwa-foundation.test.cjs`, `.github/workflows/b25-pwa-foundation-review.yml`.
- Tidak mengubah SQL, data Cloud, pengaturan finance, feature flags, DNS, PWA/domain production publish atau data UAT.

## Status yang wajib dibedakan
- **GitHub source:** MERGED dan terverifikasi di `main` setelah merge.
- **Lovable source sync:** pengecekan pertama sesudah merge masih menampilkan SHA lama `857217d4b06b2084e9eefabf1de0e746027d1c64` dan `needs_attention/out_of_credits`. Belum boleh dinyatakan sinkron sampai `latest_commit_sha` cocok dengan HEAD baru.
- **Publish:** tidak dilakukan.
- **UAT di browser/HP:** belum PASS. Uji berikutnya: HTTPS, GET manifest dan gambar PNG 192/512/maskable, devtools Installability, sw.js scope, layar standalone, Android & Windows, offline banner saja, pemulihan koneksi, serta login/logout/role pada data aman tanpa transaksi baru.
- **Domain:** pending pembelian; instalasi untuk karyawan disarankan setelah domain final tersedia supaya tidak menggandakan instalasi dari host Lovable.

## Tindak lanjut
1. Verifikasi Lovable sinkron dengan SHA terbaru setelah kredit/preview kembali siap.
2. Periksa halaman sumber `/manifest.webmanifest`, `/sw.js`, `/offline.html` dan ketiga PNG lewat HTTPS pada versi preview yang bisa diakses. Catat hasil browser sebagai PASS/FAIL, tidak menyamakan dengan CI.
3. Hubungkan domain setelah dibeli dengan perubahan DNS dan pengujian HTTPS; tidak perlu membangun ulang PWA.
4. Uji instalasi di HP dan komputer setelah domain stabil. Jangan aktifkan offline write, push otomatis, atau cache data operasional tanpa keputusan Owner.

## Audit kesiapan PWA lanjutan — 28 November 2026 (sore WIB)

Owner memberi instruksi "ok lanjut" setelah fondasi PWA PR #215 selesai. Dipilih target satu pekerjaan: mempersiapkan alat verifikasi **HTTP deployment publik read-only**, tanpa publish atau mengubah Cloud.

- **PR #216:** https://github.com/sk25ciwastra-blip/pixel-perfect/pull/216 — **MERGED**.
- **Merge commit:** `4c887c030be0a5914759c7056d653115c0ff2443`.
- **CI:** 16 SUCCESS, 0 FAILED pada head PR, termasuk `pwa-foundation`, build/typecheck, dan tes HTTP sintetis baru.
- **Files:** `scripts/pwa-deployment-smoke.mjs` (GET publik read-only, tidak memakai sesi/cookies/pembayaran) dan `scripts/pwa-deployment-smoke.test.mjs` (server HTTP lokal terisolasi, tes PASS, fallback HTML, blocked 403, validasi HTTPS). Workflow `.github/workflows/b25-pwa-foundation-review.yml` ditambahkan tes terkait.
- **Cara menjalankan SETELAH versi publish tersedia:** `node scripts/pwa-deployment-smoke.mjs https://alamat-app-yang-sudah-dipublish`.
- Skrip mengecek root HTML rel=manifest, manifest branding dan scope, gambar ikon 192/512/maskable PNG + MIME/dimensi, SW JavaScript, serta halaman offline. Hasil dibedakan PASS / FAIL / BLOCKED. **Hasil alat ini tidak membuktikan PWA telah terinstal**; tetap harus dites melalui browser/perangkat fisik.

### Status observasi
- Source GitHub `main` terverifikasi mencapai merge #216. Source Lovable perlu pengecekan SHA tersendiri setelah merge.
- Permintaan GET langsung ke URL preview Lovable dari pemeriksa web tidak dapat mengakses `/manifest.webmanifest`, `/sw.js`, dan `/offline.html`. Ini **BLOCKED akses**, bukan bukti ketiga aset rusak.
- Metadata proyek Lovable saat pemeriksaan masih `needs_attention/out_of_credits`.
- Tidak ada deploy/publish, perubahan domain/DNS, database, transaksi, RLS, feature flags, atau data UAT.
- **Belum PASS:** real served URLs, installability Android/Edge/Chrome, service worker di browser dan offline recovery, standalone, akses role. Jangan menandai completed/live tanpa bukti baru.

## Verifikasi perilaku offline Chromium — 28 November 2026

Owner berkata "ok lanjut" setelah PWA read-only smoke PR #216. Target berikutnya adalah bukti **service worker berfungsi saat navigasi gagal secara nyata**, tanpa browser Lovable, domain, atau data LIVE.

- **PR #217:** https://github.com/sk25ciwastra-blip/pixel-perfect/pull/217 — **MERGED**.
- **Merge SHA:** `71c6b3dbeabc1a9567985c18814e963dd4d3b3be`.
- **Source:** `scripts/pwa-offline-browser.test.mjs`; `.github/workflows/b25-pwa-offline-chromium.yml`. Tidak mengubah `public/sw.js`, renderer, UI, database, atau aturan bisnis.
- **CI final head:** 16 SUCCESS, 0 FAILED. Workflow `chromium-offline` menggunakan Chromium browser sungguhan, dengan dua viewport (1280x800 dan 375x812).
- **Bukti Chromium:** `PASS desktop` dan `PASS mobile` untuk registrasi service worker, halaman online dummy, cache hanya `/offline.html`, kegagalan jaringan navigasi nyata dengan socket lokal diputus, fallback offline, tidak memunculkan konten dummy privat sebelumnya, `Coba Lagi` berhasil setelah koneksi pulih, tidak ada akses Cloud.
- **Penting:** uji awal gagal karena simulasi offline loopback belum benar-benar memutus jalur request; runner diperbaiki agar koneksi fixture terputus secara eksplisit. Dua run gagal sebelumnya adalah masalah harness; tes final pada head PR #217 PASS. Jangan mengklaim uji browser LIVE/instalasi produksi dari hasil sintetis ini.
- **Output:** screenshot desktop/mobile offline disimpan di artifact GitHub Actions dari workflow PR (retensi 7 hari).
- **Tetap PENDING:** Lovable `out_of_credits`, real HTTPS published assets/manifest/service worker, installability Chrome/Edge/Android, autentikasi/role dalam PWA, domain resmi, uji instalasi akhir. Tidak ada publish/deploy, Cloud SQL, mutasi data tamu/booking/transaksi, DNS atau feature flags.

## Audit HTTP host published — 29 November 2026 WIB (tanpa publish)

Owner memberi perintah "ok lanjut" untuk verifikasi PWA berikutnya. Dipilih audit HTTP read-only di situs resmi yang **sebelumnya telah dipublikasikan**, tanpa mengubah status publish atau akses.

- **PR #218:** https://github.com/sk25ciwastra-blip/pixel-perfect/pull/218 — **MERGED**, SHA merge `cc703bda879a3d803d14a7714e078bfcd64c14f0`.
- **CI sebelum merge:** 16 SUCCESS, 0 FAILED. Penting: job audit publisitas bersifat **informatif**, status check hijau bukan bukti aset LIVE semuanya PASS.
- **Workflow:** `.github/workflows/b25-pwa-published-readiness.yml`, target `https://pixel-perfect-homestay-hub.lovable.app`. Memanggil pemeriksaan GET publik yang sudah ada pada `scripts/pwa-deployment-smoke.mjs`. Tidak melakukan autentikasi, mutate, deploy, atau akses Cloud.
- **Bukti langsung dari runner GitHub (29 Nov):**
  - **PASS:** `/manifest.webmanifest`, valid nama brand, ID, scope, start URL, standalone.
  - **BLOCKED (HTTP 401):** `/` halaman utama, `/pwa/icon-192.png`, `/pwa/icon-512.png`, `/pwa/icon-maskable-512.png`, `/sw.js`, `/offline.html`.
  - **Overall HTTP smoke: BLOCKED**, bukan PASS. Ini berbeda dari 16/16 CI check yang memvalidasi workflow dan hal lain.
  - Metadata Lovable menunjukkan `is_published=true` (versi lama telah ada), `publish_audience=custom` dengan target user, proyek `needs_attention / out_of_credits`; status audience mungkin menjelaskan HTTP 401, **belum dibuktikan** tanpa akses browser terautentikasi.
  - Preview Lovable `id-preview--017f6e78-15f2-4d07-a38c-87cb185279bf.lovable.app` juga tidak dapat diakses oleh pemeriksa web.
- **Tidak dilakukan:** publikasi ulang source PWA, ubah audience menjadi public, domain/DNS, SQL/RLS, pembayaran, atau transaksi.
- **UAT instalasi PWA LIVE: BELUM PASS.** Jangan minta pengujian browser tanpa akses; verifikasi akses melalui akun Owner yang diizinkan dan status HTTP aset dengan sesi yang sesuai lebih dahulu.
- **Pekerjaan selanjutnya yang relevan:** setelah Owner setuju terhadap perubahan rilis/publish, verifikasi apakah akses situs Custom memang memblokir SW dan ikon, pilih jalur instalasi yang mempertahankan kerahasiaan dan akses karyawan; jangan menganggap membuka akses publik sebagai satu-satunya solusi.

## RELEASE GATE PWA — 29 November 2026 (petang WIB)

**Owner menginstruksikan "ok lanjut" sesudah PR #218; scope pekerjaan ini pemeriksaan dan dokumentasi, BUKAN izin mengubah website audience, publish, SQL Cloud atau data.**

### Source/platform terverifikasi
- GitHub `main` dan Lovable source cocok pada SHA `b7feaddd00a44dcdb98cf737b025a22936261346` saat awal pemeriksaan. Lovable `is_published=true`, `publish_audience=custom` satu target pengguna, dan `needs_attention/out_of_credits`. Source sync bukan bukti publish.
- Workspace memberi metadata `plan=pro`. Dokumen resmi Lovable di `https://docs.lovable.dev/features/publish`: `Publish changes` menerbitkan snapshot terbaru, website-access dan editor-access terpisah, dan publish melalui dialog tidak menghabiskan kredit chat bahkan saat saldo nol. Pengaturan audience lama dapat tetap berlaku sesudah turun paket. Jangan menganggap `out_of_credits` dengan sendirinya alasan tidak boleh menekan Publish.
- Dua gerbang akses berbeda: `Custom` membatasi pengunjung berdasarkan akun **Lovable**, sedangkan `src/routes/auth.tsx`, `src/lib/peran.tsx`, `src/routes/__root.tsx` memeriksa akun **B25/Supabase**. Akses karyawan B25 tidak otomatis memberi akses ke publish audience Lovable.
- Hasil HTTP publik dari PR #218 tetap `BLOCKED` (401 pada root, ikon, SW, offline; manifest PASS). Mengubah domain saja tidak menghilangkan batas akses tersebut.

### Database LIVE metadata (SELECT katalog only, bukan query isi data)
- Konektor Supabase yang tersedia di akun hanya menunjukkan **Staging**; untuk membaca metadata LIVE digunakan `Lovable.query_database` pada project yang sama, **hanya SELECT** ke `pg_class`, `pg_policies` dan `pg_proc`. Tidak menjalankan RPC, DML/DDL, `SET ROLE`, akses data tamu/finance, atau memodifikasi Cloud.
- RLS enabled pada sembilan tabel yang diperiksa: `employees`, `guest_notes`, `guests`, `operational_calendar`, `payments`, `reservation_offers`, `rooms`, `transactions`, `user_roles`. Kebijakan baca PII dan keuangan relevan ditujukan ke `authenticated` dengan `auth.uid()` dan pemeriksaan role. Izin `anon` pada sebagian tabel memang ada, tetapi RLS masih berlaku. Ini bukan bukti uji anon/role nyata dan bukan audit seluruh schema.
- Tidak ditemukan object jenis view/matview di `public` pada query metadata.
- **19 fungsi SECURITY DEFINER** pada schema `public` memiliki `EXECUTE` efektif untuk `anon`; banyak adalah trigger-only dan beberapa RPC menolak role tak sah dalam body. Jangan revoke massal atau menamai semuanya sebagai eksploit.
- Dua **perbedaan ACL aktual Cloud vs migrasi source** memerlukan pemeriksaan least privilege terarah:
  1. `finance_training_is_restricted(uuid)`: ACL LIVE `{postgres=X/postgres,anon=X/postgres,service_role=X/postgres}`, sedangkan migrasi `20261018000000_finance_training_enforcement.sql` mencatat `REVOKE ALL ... FROM PUBLIC, authenticated`. Tidak ada direct auth guard dalam definisi helper ini; belum diuji penyalahgunaan.
  2. `resolve_housekeeping_transaction(uuid)`: ACL LIVE `{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}`, sedangkan migrasi `20261014000000_official_transaction_housekeeping_numbers.sql` mencatat `REVOKE ALL ... FROM PUBLIC` dan `GRANT EXECUTE ... TO postgres`. Fungsi read-only ini mengembalikan UUID relasi transaksi; sudah pernah ditandai untuk review dalam `CHECKPOINT_NO7I_UAT_AKSES_20261123.md`. **Bukan bukti kebocoran PII**.
- Dokumen rujukan: `https://supabase.com/docs/guides/database/postgres/row-level-security` dan `https://supabase.com/docs/guides/api/securing-your-api`.

### Release decision
- **PUBLIC AUDIENCE / REPUBLISH PWA: NO-GO sementara**, karena kode PWA PASS tetapi HTTP publik 401, UAT instalasi LIVE belum, dan fungsi RPC perlu ditinjau sebelum membuka URL untuk semua staf.
- Catatan, keputusan akses dan next steps ada di [Issue #212](https://github.com/sk25ciwastra-blip/pixel-perfect/issues/212) (jangan buka issue PWA duplikat).
- **Langkah berikutnya tunggal**: analisis dependensi/pemanggil kedua RPC dan siapkan perbaikan ACL yang least privilege sebagai patch **review-only** dengan preflight/rollback/tes isolasi, **bukan** mengubah Cloud. Cloud apply butuh backup+restore dan izin Owner yang terpisah. Setelah itu barulah putuskan audience Lovable yang tepat untuk karyawan dan terbitkan versi PWA dengan otorisasi eksplisit.

## Usulan mitigasi REVIEW ONLY — Draft PR #219 (29 November 2026)

- Draf [PR #219](https://github.com/sk25ciwastra-blip/pixel-perfect/pull/219) dibuat pada branch `security/pwa-internal-rpc-execute-review-20261129` untuk mempersempit izin langsung dua helper internal `SECURITY DEFINER` (`finance_training_is_restricted(uuid)` dan `resolve_housekeeping_transaction(uuid)`) yang ditemukan memiliki `anon EXECUTE` eksplisit di LIVE.
- **PR #219 belum MERGED; hanya proposal:** `supabase/pending/20261129_pwa_rpc_internal_execute_review.sql`, `supabase/rollback/20261129_pwa_rpc_internal_execute_review.sql`, `scripts/pwa-rpc-execute-grants-pg.sh`, `.github/workflows/b25-pwa-rpc-grants-review.yml`.
- **CI head PR #219: 16/16 SUCCESS**. Fixture PostgreSQL 17 terisolasi membuktikan direct anon/authenticated EXECUTE menjadi tertutup, wrapper `advance_room_cleaning`, `override_room_ready`, `finance_training_current_user_is_restricted` tetap dapat dipanggil authenticated di fixture, lalu rollback mengembalikan grants baseline. Fixture bukan bukti LIVE.
- Revisi **NO-GO tetap** untuk penerapan SQL LIVE sebelum backup utuh + isolated restore + izin Owner khusus. Rollback akan mengembalikan grant anon lama sehingga bukan mitigasi permanen.
- **Publikasi PWA belum dilakukan**, audience tetap `custom`, domain resmi belum dibeli, dan HTTP aset PWA untuk pengguna tanpa akses masih 401. Tidak ada perubahan Cloud.
- Issue pelacakan tunggal: [#212](https://github.com/sk25ciwastra-blip/pixel-perfect/issues/212), dengan komentar hasil PR #219.

## 29 November 2026 — Backup manifest LIVE terbaru dan PR #220

Owner melanjutkan pekerjaan setelah PR #219 (review-only). Pekerjaan diarahkan ke **gerbang backup sebelum apply SQL Cloud**, tanpa mengulang UAT PWA PASS.

- **Cloud LIVE metadata via Lovable read-only pada 29 Nov:** 52 tabel publik, seluruhnya RLS enabled; 124 functions, 64 policies, 136 indexes, 56 trigger non-internal, 96 FK. Dibanding snapshot 26 Nov (51 tabel), tambahan tepat satu: `guest_profile_history`. Tidak dilakukan SELECT isi tabel tamu ataupun mutasi SQL.
- **Snapshot terbaru:** [B25_LIVE_CATALOG_SNAPSHOT_20261129.json](B25_LIVE_CATALOG_SNAPSHOT_20261129.json) dibuat di GitHub `main`; hanya nama tabel + hitungan katalog, **bukan backup**.
- **Backup privat terbaru yang memiliki catatan bukti** masih arsip 25 Nov berisi 45 tabel. Terhadap snapshot 29 Nov, arsip tersebut sudah **kurang minimal 7 tabel** sehingga bukan dasar yang memadai untuk rollback LIVE saat ini. Tidak ada alat connector Lovable untuk mengekspor arsip backup fisik; **tidak mengklaim backup baru belum dibuat oleh Owner, hanya belum ada buktinya di checkpoint**.
- **PR #220 MERGED**: https://github.com/sk25ciwastra-blip/pixel-perfect/pull/220, merge `b08ea598f2f68f97245c2ca266c079c8fba84742`; CI **16/16 SUCCESS**, termasuk `offline-safety` **10 tes PASS** (historis 51 tetap diuji + manifest 52 baru). Panduan [Restore Privat PG18](PANDUAN_RESTORE_PRIVAT_PG18_BACKUP_TERBARU_20261126.md) diperbarui agar contoh `--manifest` menunjuk snapshot 29 Nov.
- Runner privat Windows PG18 memang membaca nama tabel dari manifest yang dipilih, **bukan mengunci jumlah 51**. Script/ZIP fixture PASS bukan keberhasilan backup nyata atau restore.
- Pemeriksaan call graph fungsi yang akan dibatasi oleh Draft PR #219: `resolve_housekeeping_transaction` dipakai oleh dua wrapper privileged, dan helper Training dipakai oleh banyak fungsi privileged dengan owner postgres. Metadata mendukung kelanjutan review least privilege; tidak ada panggilan mutasi maupun pengujian role LIVE yang belum disetujui.
- **PR #219 tetap DRAFT/NOT MERGED; SQL Cloud TIDAK DIUBAH.** Audience Lovable tetap Custom; source PWA bukan bukti publish terbaru.
- **Gerbang tersisa berikutnya:** file ekspor ZIP LIVE baru dari Lovable yang mencakup setidaknya 52 tabel, identitas/hash yang diverifikasi independen, inspeksi `PGDMP` dan `pg_restore --list`, restore isolasi memakai PG18 di Windows dan pemeriksaan ACL/RLS/Auth/Storage tambahan. Jika metadata LIVE berubah sejak 29 Nov, buat snapshot lagi dan STOP pada mismatch. Hanya setelah bukti ini PASS baru Owner dapat memutuskan pelaksanaan PR #219 di Cloud, lalu kebijakan audience/publish PWA.

## 30 November 2026 — Ekspor privat Owner, inspeksi PGDMP 52 tabel

Owner melaporkan secara langsung di PowerShell Windows:
- File ekspor database LIVE tertanggal 30 November 2026 berhasil diunduh ke komputer pribadi, sekitar 1,1 MB. **ZIP tetap privat; tidak diunggah ke GitHub/ChatGPT.** Hash SHA-256 dihitung dan dibandingkan dua kali secara lokal; nilainya **tidak disalin ke repo publik**.
- ZIP memuat tepat **satu file .backup**; magic format PostgreSQL `PGDMP` PASS.
- `pg_restore 18.7 --list` dapat membaca arsip **tanpa restore** dan Owner melaporkan **52 tabel public**; nama-namanya cocok dengan manifest `B25_LIVE_CATALOG_SNAPSHOT_20261129.json`, termasuk `guest_profile_history`.
- Live read-only metadata diperiksa kembali setelah hasil Owner: **52 tabel**, semuanya RLS; 124 fungsi, 64 kebijakan, 136 indeks, 56 trigger, 96 FK. **Tidak ada perbedaan dari manifest 29 Nov**, baik nama maupun hitungan.
- **STATUS:** `ZIP_FORMAT_AND_PUBLIC_TABLE_TOC_PASS_OWNER_LOCAL`. Ini **bukan** bukti bahwa semua `TABLE DATA`, constraint, function, ACL, Auth, Storage atau restore dapat dipulihkan; backup ZIP tidak dipindah ke tool.
- **Langkah berikutnya:** menjalankan `scripts/b25_restore_private_windows_pg18.py --mode restore` pada PC Owner dengan PostgreSQL 18 lokal terisolasi, hash yang sudah ia catat, dan manifest 52 tabel. Skrip membuat cluster temporer **hanya loopback 127.0.0.1**, melakukan restore dan membandingkan jumlah objek. Tidak boleh diarahkan ke server LIVE atau staging.
- PR #219 tetap DRAFT, SQL Cloud belum diubah; audience/publish PWA tetap HOLD. Setelah restore lokal PASS pun perlu pemeriksaan ACL, Auth dan Storage secara terpisah.
