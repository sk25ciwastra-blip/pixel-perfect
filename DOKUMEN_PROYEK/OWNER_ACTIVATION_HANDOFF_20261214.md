# Owner activation handoff — REVIEW ONLY / NO-GO
14 December 2026. Preserve seven official deferred items + digital proof. Six SQL packages cover six items (receipt includes two tracked migrations); two remaining items are non-SQL activation. All six candidate files copied byte-for-byte from pinned reviewed PR heads. Manifest records original Git blob SHA and workflow checkpoint. Integrity tests do NOT prove combined runtime or LIVE readiness. Do not copy into active migration directory or run these review files as-is. The receipt file includes proposed manual ledger management; platform support must be confirmed first. Closing candidate must be wrapped in a single transaction by the final supported migration runner.
## Owner handoff order (proposed)
1. Bukti digital — item +1, PR #450, proposed 0023–0024 (already tracked), 01_Bukti_digital_REVIEW_ONLY.sql
2. Housekeeping pindah kamar — item 06, PR #451, proposed 0025, 02_HK_pindah_kamar_REVIEW_ONLY.sql
3. Sprei 72 jam — item 03, PR #451, proposed 0026, 03_HK_sprei_72_jam_REVIEW_ONLY.sql
4. Closing dan setoran — item 04, PR #452, proposed 0027, 04_Closing_REVIEW_ONLY.sql
5. Walk-in terbatas — item 02, PR #453, proposed 0028, 05_Walkin_REVIEW_ONLY.sql
6. POS58 — item 01, PR #454, proposed 0029, 06_POS58_REVIEW_ONLY.sql
- Ingat Saya: no SQL; publish and browser UAT.
- Email: verified sender, managed auth webhook binding and server secrets; preserve default auth email and recovery until isolated UAT. SDK pinned 0.17.0; six existing action handlers; native security event routing not verified.
- POS58: separate Preview Only and physical gates; terminal binding, server keys in secret store, Windows public keys, spool evidence, Owner authorization. No secrets in bundle; no physical print.
## Blockers
- Private fresh backup and isolated restore not verified; never restore production as a test.
- Connector lacks direct backup/configuration operations, and DDL for tracked Drizzle LIVE has been restricted. Verify supported SQL Editor execution, transaction and journal semantics before generating GO package; no bypass.
- Register later migrations in one coherent reviewed release, run combined disposable replay, verify guards/ACL and fresh LIVE baseline. Do not mark all 8 LIVE-ready from independent PR results.
- Each execution gets post-check by Londo before next step. No payment or transaction writes for verification. No automatic activation/publish.

## Full historical ledger audit
LIVE contains exactly 23 rows, idx 0000–0022 by journal timestamp. Direct SELECT SHA256 comparison against pinned GitHub source: 22 exact matches; idx15 differs ONLY by one trailing LF. Adding that LF matches the recorded hash exactly. The three function body MD5 values from 0015 source also match current LIVE. Git blob roundtrip verified. Restore the original byte-equivalent file on this review branch, without changing SQL semantics, timestamps, or any LIVE migration row; do not rerun 0015. New integrity test checks all 23 source SHA256 hashes against the read-only baseline. No business data stored. Candidate 0025+ not registered yet: strip explicit outer BEGIN/COMMIT from three standalone candidates only after supported transactional runner is verified; preserve all inner PL/pgSQL blocks. Backup and isolated full restore are still blocking.

## Draft migration registration
On draft PR455 only, idx25–29 are now registered after idx24. Exact reviewed candidates preserved except removal of known standalone outer BEGIN/COMMIT and explicit local lock/statement timeout envelope. Original review files and all 0000–0024 entries remain preserved (0015 final LF restored). No automatic merge/publish. Full baseline replay and supported runner/backup gates still mandatory. Do not run source review bundle or independently insert journal rows.
