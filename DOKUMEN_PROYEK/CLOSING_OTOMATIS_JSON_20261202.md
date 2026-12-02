# Tambahan kontrak JSON preview Closing — 2 Desember 2026

## Ruang lingkup

Migrasi resmi Lovable/Drizzle `0014_finance_auto_closing_preview_json_keys.sql` diterapkan langsung ke database proyek. Pernyataan tingkat migrasi hanya `CREATE OR REPLACE FUNCTION`, `REVOKE`, dan `GRANT`; fungsi preview tetap STABLE dan hanya membaca. Tidak ada perubahan UI, fungsi finalisasi/legacy, trigger, ledger, ataupun sesi kas.

`finance_auto_closing_preview(uuid)` sekarang mengembalikan semua kunci yang diminta Owner dengan ejaan dan tipe berikut. Kunci lama tetap dipertahankan untuk kompatibilitas, bukan diganti/dihapus.

```ts
{
  fingerprint: string;
  status: 'OPEN';
  total_gross: number;
  cash: number;
  qris: number;
  transfer: number;
  commission_due: number;
  commission_paid_cash: number;
  commission_reserved: number;
  expenses_cash_total: number;
  expenses_cash_noncommission: number;
  refunds_total: number;
  refunds_cash: number;
  opening_cash: number;
  owner_net: number;
  cash_expected: number;
  wajib_setor_cash: number;
  deficit: number;
  payment_counts: { cash: number; qris: number; transfer: number; total: number };
  expense_cash_count: number;
}
```

Penambahan: `status`, `expenses_cash_total`, `expenses_cash_noncommission`, `expense_cash_count`, `payment_counts`. Semua berasal dari agregat ledger yang sudah ada, tanpa perubahan rumus. Kunci baru termasuk dalam fingerprint sebelum hash dihitung. Preview/fingerprint lama perlu dimuat ulang sebelum finalisasi; tidak ada finalisasi yang dijalankan di Cloud dalam verifikasi ini.

## Bukti penerapan dan pengujian

- SHA-256 berkas migrasi: `0afeb9e9d7384de30c93e24f5d254f2be99fc65a9fc75d7f893f2cfb309512d0`.
- Entri database `drizzle.__drizzle_migrations`: id 15, created_at `1796233728475`, hash identik dengan berkas.
- Definisi fungsi di katalog database mengandung kelima kunci tambahan; hanya hash definisi preview berubah.
- **42 tes PASS**, termasuk empat tes tambahan untuk ejaan/tipe top-level, nilai pengeluaran CASH termasuk KOMISI, nested counts ketiga metode, serta ledger kosong dengan angka nol. Seluruh 38 tes rumus/akses/Training/fingerprint/atomisitas sebelumnya juga PASS.
- Runner memuat berkas 0013 dan 0014 yang benar-benar diterapkan, dengan SQL 0014 identik byte-for-byte dengan kandidat yang diuji sebelum penerapan.
- Tes hanya pada database baru PostgreSQL lokal `127.0.0.1:55439` dengan identitas/data sintetis; bukan klaim login/UAT Cloud. Database uji dibuang dan server lokal dihentikan.
- Pemeriksaan otomatis aplikasi: `build OK` pada 2026-12-02T17:49:00Z. Tidak menjalankan build/typecheck manual.

## Bukti sesi existing tetap

Hash seluruh isi baris sesi, sebelum dan setelah migrasi, identik:

| Status | Jumlah | MD5 isi agregat sebelum = sesudah |
|---|---:|---|
| OPEN | 1 | `2712b29ec91038461ad00fb8928de2c7` |
| FINAL | 1 | `f2b39f67e22bfcefed5a90271a1eefa3` |

Hash definisi `close_finance_cash_session_auto`, `close_finance_cash_session`, `finance_auto_closing_contract_version`, dan `finance_auto_closing_expense_guard` juga tetap identik. Tidak ada Closing LIVE, pembayaran, setoran, atau publish.