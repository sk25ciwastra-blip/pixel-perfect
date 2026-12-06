# Tambah Tamu setelah Booking atau Check-in — keputusan Owner

Tanggal: 6 Desember 2026. Implementasi staged; **belum aktivasi LIVE**.

## Alur
- Setelah Booking resmi tercatat, setelah Check-in berhasil, atau saat masih berstatus CHECK_IN (sedang menginap), operator berwenang bisa membuka **Tambah Tamu** dari popup berhasil atau Detail Transaksi.
- Ini menambah **jumlah tamu pada nomor transaksi/kamar yang sama**, bukan membuat pemesanan kamar baru, bukan mengubah tamu utama. Sistem saat ini tidak menyimpan identitas setiap tamu tambahan; membutuhkan keputusan lain bila nama/nomor HP tamu tambahan juga harus dicatat.
- 2 tamu termasuk tarif kamar. Tamu ke-3 biaya Rp50.000; tamu ke-4 total ekstra menjadi Rp100.000. Setelah ada tiga orang, menambahkan satu orang lagi **hanya** menambah Rp50.000, bukan mengenakan kembali semua biaya.
- Status booking atau check_in aktif saja; check-out/cancelled, Training, Inspector, Housekeeping dan demo terarsip tidak bisa menambah. UI menggunakan maksimum yang sama dengan form Check-in (20 tamu total).
- Setiap penambahan berhasil memperbarui guest_count, extra_guest_count, extra_guest_charge, price_snapshot. Bukti lama, transaksi pokok, waktu CI/CO, kamar dan pembayaran lama **tidak diubah**.
- Biaya tambahan bila >Rp0 dilunasi saat menambahkan; satu atau dua metode Cash, QRIS, Transfer. Operator mengikuti sesi kas aktif termasuk Bantu Sesi Aktif oleh Owner/Supervisor, dengan aktor aktual dicatat terpisah.
- Mutasi dilakukan atomik oleh RPC server dengan lock, anti-double-submit idempotency, verifikasi jumlah sebelumnya dan total biaya, audit append-only, serta event biaya extra_guest. Gagal membayar berarti tidak menambah tamu.
- Riwayat aktivitas transaksi diberi label ExtraGuest; rincian pembayaran menampilkan pembayaran terbaru. Riwayat transaction_extra_guest_events mencatat setiap penambahan, bukan hanya total.
- Ketika satu tamu ditambahkan dari jumlah 1 menjadi 2 (masih dalam paket), tambah gratis tanpa membuat baris pembayaran.

## Release gate
- Implementasi terpisah dari PR #341 Pindah Kamar dan belum merge/deploy.
- Perubahan constraint finance_charge_events.kind harus memasukkan room_transfer dan extra_guest sekaligus bila kedua fitur hendak diaktifkan. Jangan pernah mengaktifkan migrasi salah satu dengan menimpa jenis biaya yang lain.
- Uji schema STAGING, RLS/role, pembayaran dua metode, sesi bantuan, komisi 7%/PER_ROOM, booking DP minimum 50%, closing, refund, bukti digital/struk, dan UAT popup serta Detail Transaksi sebelum LIVE.
- Feature gate mengikuti extraGuestAktif(), memerlukan persetujuan tiga variabel dan hostname. **Tidak diaktifkan untuk produksi dengan commit ini.**


## Audit STAGING read-only (6 Desember 2026)
- Project STAGING aktif, tetapi tabel transactions di sana masih **belum memiliki** guest_count, extra_guest_count, extra_guest_unit_price, extra_guest_charge, dan demo_archived_at.
- Migrasi pending menambah empat kolom jumlah tamu jika belum ada, sedangkan pengecekan arsip dibuat kompatibel dengan versi skema yang lebih lama.
- Fungsi autentikasi finance_is_booking_operator, finance_is_owner_or_supervisor, finance_training_is_restricted, dan finance_commission_at tersedia.
- Pemeriksaan ini hanya SELECT metadata; **tidak ada migrasi yang dijalankan** pada STAGING maupun LIVE.

## Staging read-only audit: fee attribution and DP guards
- The live STAGING function finance_prepare_payment allows Owner/Supervisor assisted cashier sessions. Keep the actual actor in payment.recorded_by; assign the active receptionist drawer through cash_session_id.
- A deferred Booking minimum-DP constraint checks payments at the end of the same atomic operation. Synthetic Postgres checks force the constraint immediately after payments are inserted, and simulate cumulative 7% commission with final total rounded down to Rp1.000.
- This does not prove final closing or browser UAT against STAGING. No STAGING/LIVE write or merge performed.


## Pengujian integrasi silang PR #341 + #342 (GitHub Actions)
- Workflow `b25-guest-room-migrations-interoperability.yml` menginstal migrasi ExtraGuest dan Pindah Kamar pada PostgreSQL 17 sekali pakai dalam **dua urutan berbeda**.
- Skenario sintetik mencakup penambahan tamu lalu pindah kamar pada Booking (saldo DP tetap valid) serta CHECK_IN yang sedang dihuni (kamar asal DIRTY, tujuan OCCUPIED). Dilakukan pemeriksaan pembayaran, komisi 7% kumulatif, invoice, dan constraint `finance_charge_events.kind` empat jenis.
- SQL Pindah Kamar diambil dari SHA tetap PR #341 `a252bde`; jika PR #341 berubah lagi, pin harus diperbarui sebelum release.
- Tidak menyentuh database STAGING/LIVE, hanya fixture synthetic disposable dan **tidak mengaktifkan fitur**.


## BLOCKER kritis: Checkout menagih ganda tanpa patch kompatibilitas
- Audit read-only Supabase STAGING (6 Desember 2026) membuktikan `check_out_transaction(uuid)` menghitung `settlement_due = transactions.price_snapshot + SUM(finance_charge_events.amount)` **untuk semua jenis charge**.
- PR #341 dan #342 memperbarui `price_snapshot` sekaligus menambahkan charge event sehingga, tanpa patch, biaya baru akan ditagih **dua kali** saat Checkout. **Ini bukan PASS untuk LIVE** walaupun tes gabungan add/transfer sebelumnya PASS.
- File DRAFT `20261206_checkout_embedded_charge_compatibility_DRAFT.sql` mengubah filter settlement agar hanya biaya `extend` dan `overtime` (yang tidak tertanam di harga pokok) dijumlahkan di atas `price_snapshot`. `room_transfer` dan `extra_guest` sudah termasuk dalam `price_snapshot` dan tidak dijumlahkan ulang.
- Patch memverifikasi hash MD5 dari definisi Checkout STAGING `681484c78169adb27a9e9e8184b5c9f5`; saat fungsi LIVE berbeda, patch menolak jalan sampai audit manual, **bukan menimpa fungsi Checkout secara diam-diam**.
- Perlu tes Checkout setelah tamu berbayar + pindah kamar + Extend; dan **uji struk**: `issue_payment_receipt` STAGING masih menolak setiap transaksi dengan `finance_charge_events`, sehingga jalur cetak/receipt untuk pembayaran extra masih BLOCKED dan perlu desain terpisah sebelum aktivasi.


## POS58 receipt compatibility (draft) — root cause and safe fix
- Read-only STAGING actual function `issue_payment_receipt(uuid)` has MD5 `88b38b560e3f5d586629f42b614fc66d` and explicitly rejects **all** transactions with any `finance_charge_events`. This is the precise reason a valid ExtraGuest/Pindah Kamar/Extend payment can fail to obtain an official POS58 receipt.
- It also compared gross payments to `transactions.price_snapshot` only, excluding additive legacy Extend/Overtime. Added `20261206_pos58_extra_charges_issuance_compatibility_DRAFT.sql` to prevent over/understated balances.
- Patch applies only if actual function matches audited checksum and **both** feature ledgers exist. It enforces paid allocation for each new extra charge event and protects receipts from mismatched cross-transaction payments; older frozen receipts are never edited. Final receipt total is `price_snapshot + Extend + Overtime`; embedded ExtraGuest/Pindah Kamar are represented once.
- New receipt snapshots include `charge_kind` per payment and independent breakdown fields. Browser 58mm rendering, POS58 signed Preview payload and companion validation are updated, **preview-only for verification**, not physical printing.
- Workflow interoperability runs both migrations in both orders on PostgreSQL 17 disposable, then actual STAGING checkout + receipt function baseline, guarded patches, and tests for bill math, idempotency, immutable hash, payment binding and failed billing scenarios.
- Remaining go-live gates: re-check LIVE function hash separately, current thermal/preview companion, reviewer approval, and UAT isolated STAGING. Physical printer must not be activated without Owner consent.
