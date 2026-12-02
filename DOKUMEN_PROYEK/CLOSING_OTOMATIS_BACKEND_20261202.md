# Closing otomatis — backend, 2 Desember 2026

## Lingkup dan status

- Baseline source: `97115c3b50bfaff921defb6878ad943c99619c47` (PR #268).
- Persetujuan Owner: hanya backend Closing baru melalui migrasi resmi; tanpa perubahan UI, tanpa transaksi uji LIVE, tanpa publish.
- Migrasi resmi Lovable/Drizzle **diterapkan** ke database proyek: `drizzle/migrations/0013_finance_auto_closing_contract_v1.sql`.
- Tidak ada penggantian fungsi legacy `close_finance_cash_session`, tidak ada backfill, tidak ada perubahan data sesi FINAL.
- UI belum dihubungkan ke fungsi baru dalam pekerjaan ini; pekerjaan GitHub UI tetap terpisah.
- Tidak ada pemanggilan fungsi finalisasi, pembuatan setoran, pembayaran komisi, refund, atau transaksi pada Cloud untuk pengujian.

## Tiga fungsi publik

| Fungsi | Hasil | Akses |
| --- | --- | --- |
| `public.finance_auto_closing_preview(_session_id uuid)` | `jsonb`, pembacaan ledger lengkap | EXECUTE authenticated; pembuka sesi atau Owner/Supervisor; Training ditolak |
| `public.close_finance_cash_session_auto(_session_id uuid, _expected_fingerprint text)` | `jsonb`, snapshot FINAL | EXECUTE authenticated; pemeriksaan identitas/izin yang sama; sesi wajib OPEN |
| `public.finance_auto_closing_contract_version()` | `integer = 1` | EXECUTE authenticated, anon ditolak |

Preview dan finalisasi menggunakan SECURITY DEFINER dengan `search_path=pg_catalog,public`, bukan data yang dikirim UI. Versi kontrak merupakan fungsi SQL tanpa akses tabel sehingga tidak memerlukan SECURITY DEFINER.

## JSON preview — seluruh kunci

| Kelompok | Kunci |
| --- | --- |
| Identitas | `contract_version`, `session_id`, `session_status`, `opened_by`, `operational_date`, `opening_cash`, `fingerprint` |
| Pembayaran | `total_gross`, `gross_count`, `cash`, `cash_count`, `qris`, `qris_count`, `transfer`, `transfer_count` |
| Pengeluaran | `cash_expenses_total`, `expenses_total` (alias), `cash_expenses_count`, `cash_expenses_noncommission`, `expenses_noncommission` (alias), `cash_expenses_noncommission_count` |
| Komisi | `komisi_resmi`, `commission_due` (alias), `commission_paid_cash`, `commission_paid_cash_count`, `commission_reserved` |
| Refund pendapatan | `refunds_total`, `refunds_count`, `refund_allocation_count`, `refunds_cash_revenue`, `refunds_cash_revenue_count`, `refunds_qris`, `refunds_qris_count`, `refunds_transfer`, `refunds_transfer_count` |
| Refund kas sesi | `refunds_cash`, `refunds_cash_count` |
| Hasil | `owner_net`, `cash_expected`, `expected_cash` (alias), `wajib_setor_cash`, `deficit` |

`refunds_total` mengikuti nominal alokasi refund ke pembayaran **sesi asal pendapatan**, termasuk OWNER_FUNDS; refund yang dibagi ke dua sesi dihitung proporsional berdasarkan alokasi, bukan menggandakan seluruh nominal refund. `refunds_cash` mengikuti **sesi sumber kas** dan mengecualikan OWNER_FUNDS. Kedua ukuran dapat berbeda jika sesi pendapatan dan sumber kas berbeda.

Snapshot finalisasi memuat seluruh kunci tersebut, mengganti `session_status` menjadi `FINAL`, dan menambahkan:

- `settlement_mode = 'SYSTEM_CALCULATED'`.
- `physical_cash_count = null`, `cash_difference = null`.
- `setor_cash`, `setor_transfer`, `closed_by`, `closed_at`.
- `receipt_status = 'MENUNGGU_KONFIRMASI_OWNER'`.
- `fingerprint` tetap merupakan fingerprint preview OPEN yang berhasil dicocokkan, bukan fingerprint baru untuk sesi FINAL.

## Rumus dan finalisasi

```text
total_gross = SUM(payments.amount) untuk cash_session_id
komisi_resmi = read_finance_retro_commission(session_id).payable_total
commission_paid_cash = SUM(expenses.amount), method CASH dan category KOMISI
commission_reserved = GREATEST(komisi_resmi - commission_paid_cash, 0)
owner_net = total_gross - komisi_resmi - refunds_total
cash_expected = opening_cash + cash - cash_expenses_total - refunds_cash - commission_reserved
wajib_setor_cash = GREATEST(cash_expected, 0)
deficit = GREATEST(-cash_expected, 0)
```

- Extra guest, extend, overtime tidak dijumlahkan lagi dari charge events: sudah termasuk pembayaran.
- Metode pembayaran yang diterima persis `Cash`, `QRIS`, `Transfer`; metode pengeluaran persis `CASH`.
- Jumlah metode dan jumlah pembayaran harus cocok; gross harus sama dengan cash + qris + transfer.
- Nominal sumber wajib lengkap, berhingga, tidak negatif dan bulat. Komisi mentah historis boleh pecahan sesuai fungsi resmi, tetapi komisi resmi payable wajib bulat.
- Saldo kas hasil perhitungan boleh negatif dan disimpan sebagai defisit; tidak dibuat alokasi negatif.
- Komisi dibayar melebihi kewajiban, refund tanpa alokasi lengkap, refund melebihi pembayaran, dan sesi OPEN yang sudah mempunyai alokasi ditolak.
- Fingerprint SHA-256 mencakup seluruh angka/counts hasil, seluruh data/status sesi, serta hasil fungsi komisi resmi.
- Finalisasi mengunci sesi `FOR UPDATE`, mengunci transaksi pembayaran sesi, membaca ulang preview, dan menolak fingerprint stale dengan SQLSTATE `40001`.
- Hanya alokasi SETOR/CASH positif dan SETOR/TRANSFER positif dibuat. Alokasi nol tidak ditulis karena constraint lama mensyaratkan `amount > 0`.
- Tidak membuat DI_LACI/DIBAWA, tidak membuat `finance_closing_count_audit`, tidak membuat pengeluaran komisi cadangan, dan tidak membuat `finance_deposits`. Konfirmasi penerimaan Owner tetap terpisah.

### Pengaman serentak tambahan

Fungsi expense lama memeriksa OPEN tanpa mengunci row sesi. Migrasi menambahkan fungsi internal `finance_auto_closing_expense_guard()` dan trigger BEFORE INSERT pada `finance_expenses`: mengunci sesi agar insert pengeluaran dan finalisasi terserialisasi; insert terlambat ditolak **hanya** jika sesi sudah FINAL dengan snapshot `SYSTEM_CALCULATED`. Fungsi internal tidak mempunyai EXECUTE untuk authenticated/anon. Fungsi Closing lama tidak diubah; perilaku sesi FINAL legacy tetap dipertahankan.

## Pengujian terisolasi

Runner: `scripts/finance-auto-closing-disposable.test.py`; fixture: `scripts/fixtures/finance-auto-closing-disposable.sql`.

Runner menghapus variabel koneksi PG terkelola, menggunakan `127.0.0.1:55439` secara eksplisit, dan membuat database lokal baru. Identitas dan ledger seluruhnya sintetis. Fungsi komisi resmi diambil verbatim dari `supabase/migrations/20261201120000_commission_session_total_rounding.sql`; tidak diganti dengan rumus rekaan.

Pengujian memakai peran PostgreSQL authenticated/anon dan identitas JWT fixture, **bukan** login Receptionist pada Cloud. Validasi ACL fungsi Cloud dilakukan terpisah melalui katalog read-only. Tidak mengklaim UAT browser atau finalisasi LIVE.

Skenario mencakup komisi belum/parsial/sepenuhnya dibayar, overpayment komisi ditolak, defisit, pembayaran gabungan dan counts, refund OWNER_FUNDS/CASH/QRIS/Transfer, alokasi lintas sesi, ledger tidak lengkap, nominal negatif/pecahan/NaN, fingerprint stale/stabil, akses Receptionist A/B dan Owner/Supervisor, RLS sesi, larangan tulis langsung, anon, Training, snapshot/alokasi atomik, replay FINAL, rollback kegagalan snapshot, pembulatan historis, dan dua koneksi serentak Closing vs expense.

**Hasil akhir: 38 tes PASS, 0 gagal, 1,664 detik**, menggunakan berkas migrasi yang telah diterapkan, dengan perintah:

```text
python3 scripts/finance-auto-closing-disposable.test.py drizzle/migrations/0013_finance_auto_closing_contract_v1.sql
```

Tes fingerprint juga menggunakan fingerprint preview yang sungguh dihitung, lalu menambah expense sintetis sebelum finalisasi: permintaan stale ditolak. Owner/Supervisor diuji untuk pembacaan sekaligus finalisasi sintetis, bukan hanya pengecekan boolean izin.

Build otomatis aplikasi: **PASS**, entri `build OK` pada 2 Desember 2026 pukul 17:45:14 UTC; build/typecheck manual tidak dijalankan sesuai aturan lingkungan. Tidak ada klaim pemeriksaan tipe manual terpisah.

Contoh hasil konkret:

| Skenario sintetis | Hasil |
| --- | --- |
| Cash 100.000, komisi 7.000, belum dibayar | cadangan 7.000; wajib setor 93.000 |
| Komisi sudah dibayar 7.000 | cadangan 0; wajib setor tetap 93.000, tidak dipotong dua kali |
| Cash 100.000, expense 150.000, komisi 7.000 | cash_expected -57.000; deficit 57.000; setor CASH 0 |
| OWNER_FUNDS refund 10.000 dari pembayaran 100.000 | refunds_total 10.000; refunds_cash 0; komisi resmi 6.000; owner_net 84.000; cash_expected 94.000 |
| Refund kas sesi 10.000, kondisi pembayaran sama | refunds_cash 10.000; cash_expected 84.000 |
| Komisi historis 128.000 + remainder 6.400 | payable tetap 134.000 sesuai pembulatan resmi |

## Bukti migrasi dan perlindungan LIVE

- SHA-256 berkas migrasi: `e149b649836debcf8a3ac42b2904a83920cb89173175fb8b5c3849f8fa7fa94f`.
- Berkas migrasi hasil tool identik byte-for-byte dengan SQL yang diuji sebelum penerapan.
- Journal entry `idx=13`, `when=1796233393863`; database melaporkan jumlah migrasi 13 → 14 dan newest timestamp `1796233393863`.
- Katalog database membuktikan tiga fungsi, signature, hasil, search_path, SECURITY DEFINER yang diperlukan, EXECUTE authenticated=true / anon=false, dan trigger internal.
- Hash definisi legacy sebelum/sesudah tetap `41a9103dff1d206eaaca93d56f441301`.
- Sesi FINAL: count tetap 1, hash seluruh row tetap `f2b39f67e22bfcefed5a90271a1eefa3`.
- Sesi OPEN: count tetap 1, hash seluruh row tetap `2712b29ec91038461ad00fb8928de2c7`.
- Tool migrasi berhasil; tidak ditemukan drift penerapan/timestamp. Tidak ada DDL manual pada Cloud.
- Tipe client database diregenerasi otomatis oleh tool; tidak ada file UI yang diubah.

**Publish: tidak dilakukan. Finalisasi sesi real 2026-12-02: tidak dilakukan.**