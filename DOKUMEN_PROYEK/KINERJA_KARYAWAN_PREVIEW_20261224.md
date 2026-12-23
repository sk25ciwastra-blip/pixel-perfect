# Kinerja Karyawan — rancangan awal 24 Desember 2026 WIB

Owner requested a visual feature first, so the concept can be iterated before choosing payroll/attendance rules. UI-only preview under Keuangan → Kinerja Karyawan. Only Owner sees the sample at this stage; future production visibility for all employees (as Owner requested) requires separate scoped access implementation and policy review. Never expose individual salary/account data otherwise.

## Design
- Monthly period and simulated date filters; three sample staff cards; comparison bars for personal omzet and team-based earned commission.
- Personal transaction count, accepted HK task count, accumulated FINAL sample commission, per-day preview history with A/B/C and total and expandable operator detail. Empty next month and historical month fixture.
- Clearly marked synthetic data. No actual staff identity, auth, payroll rule, transaction, attendance, commission event, cash session, closing, SQL, flags or deployment changes. Existing official Closing history and 7% logic remain unchanged; the new history is visual-only.
- Owner is still considering final 7/10/14 threshold basis, attendance semantics, payroll/approval and shared staff access. Do not implement compensation rules from sample amounts. Work hours/rights and payroll compliance need separate review.
- New files have synthetic model tests and isolated Chromium checks. Source-only merge is not evidence of published LIVE or staff UAT. No Lovable agent credit used. No production publish authorized.
