# Revisi Keuangan 31 Desember 2026 — draft PR #574

Owner approved layout and named Admin as receptionist (session opened_by). UI: Riwayat Closing, nine columns, 15 rows, stamp actual receipt decision, permanent ID pending migration, premium detail popup.

## Live read-only preflight
- 30 Dec: FINAL, gross 1,865,000; cash 1,075,000; QRIS 790,000; expenses 289,000; 15 payments 7%, raw 130,550, payable 130,000. One pending cash deposit/allocation 656,000. No existing retro/reconciliation or refunds. At 8% raw 149,200, floor 149,000; deposit 637,000. No accepted deposit.
- 31 Dec: OPEN, one payment 110,000 at 7%, raw 7,700 (10% target 11,000). Re-run immediately before activation; live receipts can increase.
- Owner approved 31 Dec and 1 Jan 10%, 2 Jan onward 8%, configurable (never hardcode rates).
- Current deployed commission configs latest 7%; no data changed in this PR.

## Activation blocks
1. Runtime-test both pending migrations with disposable PostgreSQL; verify RLS, identifier sequence, immutable FINAL, duplicate activation, role denial, changed deposit/source and refunds. Apply migrations only through project-approved activation process and coordinate publication so corrected amount never displays stale snapshot.
2. Correction RPC explicitly authenticated Owner. Audit original pending deposit/allocation and retain original FINAL snapshot. UI overlays correction; physical receipt remains pending. Test deposit rejection/re-request paths, owner approval and reports.
3. Schedule 10% 2026-12-31 00:00 WIB (2026-12-30 17:00 UTC), 8% 2027-01-02 00:00 WIB (2027-01-01 17:00 UTC). Existing config has effective_from; UI now filters active date. However deployed payment trigger copies rates from transaction or charge snapshots, and refund allocates using transaction snapshot. Do not merely insert future configs or mutate payment/refund/FINAL records. Design/test ledger rate selection by operational_date plus effective config, including payment across midnight, DP/booking from before rate change, extend/overtime, combined method, refund with mixed rates, correction for payment(s) already made 31 Dec, and Owner-configured future changes. Preserve prior bookings/price snapshots.
4. Run complete CI and actual controlled runtime verification (not live synthetic writes). Do not publish draft or spend Lovable credits on development.

No production changes made. Approval from Owner for requested intent already given; remaining gate is technical readiness/activation.

## Part 33 — follow-up audit (31 Dec WIB)
- Verified PR #574 open draft, base main c2e518d, head 7335a41; 43/48 workflows passed, 5 failed (two share the closing readability assertion). No Cloud/Publish changes.
- Fix: identifiers use session_id as stable paging key (table has no id); preserve accepted-deposit accounting checks and update obsolete source contracts to Riwayat, permanent clickable ID and Owner-only detail review. Restore browser timer/listener mock in auth regression, not production auth behavior.
- Commission release remains gated: snapshot-based payment trigger and transaction-level refund allocation require separate mixed-rate ledger tests and fresh read-only preflight before any production correction.
- Dedicated PostgreSQL 17 CI gate added with synthetic sessions and receipts, no Cloud variables; validates ID backfill/new FINAL/repeat, denial of unauthorized readers/writers, accepted-setoran refusal, exact 15-row correction, idempotency, original snapshot/payment preservation and re-request at corrected amount. Await CI before any release.
- Schedule follow-up: 10% from 31 Dec operational date, 8% from 2 Jan, entered as effective config rows rather than permanent hardcoding. Use session operational_date (not arbitrary browser clock), and retain historical payment/transaction snapshots. For any mixed-rate refund, allocate against the credited amount/rate per actual payment (existing FIFO), not transaction-level rate, including retro entries. Current retro reader intentionally fails closed after refund; must be replaced/tested coherently before releasing date-effective rates or applying correction. No production writes.
- First disposable PG run exposed a missing statement terminator after create_finance_auto_deposit; fixed in the pending SQL. Explicit authenticated account check added to security-definer session summary; synthetic negative authorization cases extended. No live migration attempted.

## Part 33 — sinkronisasi tampilan Owner 31 Desember
- Baseline resmi: Lovable source dan published commit sama dengan GitHub main `672dd1814f323b388ff232e0e42e47ba052c9477` (08:51 WIB). PR #574 sebelumnya `428d363b740e35a64f83b6884986150c6d570577` berdasarkan `c2e518d`.
- Merge main ke draft tanpa rebase/force-push. Main bergerak delapan commit (42 file), termasuk PR #575, aktivasi 0054/0055, dan enam edit langsung Owner untuk Mode Pagi/Malam. Tidak ada file bertumpang tindih dengan 14 file PR sebelumnya. Semua 42 file dipertahankan byte-identik dengan main, termasuk mode provider, CSS/token/scrollbar, panorama, header HP, Ganti Mode Dashboard/Pengaturan, foto fitur, serta tarif/jam 4–6 jam. Tidak mengubah source UI main.
- Kontrak Dashboard lama yang masih mengharapkan panel legacy diselaraskan dengan struktur aktual F&B/aksi cepat/okupansi/aktivitas dan mode pagi/malam; gate CI baru memeriksa kontrak tersebut. Pengujian lokal terpilih Node 49/49 PASS (tarif/jam, Dashboard, Closing). CI seluruh PR dan validasi browser akun aktif belum dinyatakan PASS pada sinkronisasi ini.
- Tidak merge/publish main, tidak menggunakan kredit Lovable, tidak menjalankan SQL atau mengubah transaksi. PR tetap draft; lanjutkan komisi 10%/8% setelah sinkronisasi dan release gate.
