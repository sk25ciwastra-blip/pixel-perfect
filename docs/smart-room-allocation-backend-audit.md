# Backend audit checkpoint
Source inspection on main, not production verification.

PR #483 registered drizzle/migrations/0030_limited_walkin.sql with disabled rollout gate at that historical point. Current activation is not inferred.
Verified current file contains room row locks (around lines 61, 140, 242), quote row locks (113, 209), finance payment batch idempotency lookup with row lock (109), and b25_limited_walkin_schedule_guard trigger (270).
Existing test files identified from commit 4d65758106e5ead84a0a1c4875867ba0620fd945:
- scripts/walkin-limited-duration-concurrency.test.cjs
- scripts/walkin-limited-duration-runtime.test.cjs
- scripts/walkin-native-migration.test.cjs
- .github/workflows/b25-limited-walkin-review.yml

Do not infer full concurrency safety from lock presence alone. Review lock order, transaction boundaries, trigger coverage, permissions and ordinary booking/direct paid reservation paths. Keep existing quote, consent, idempotency and readiness gates unchanged. Ranking is read-only and cannot authorize a transaction. No new SQL is justified solely for sorting; schedule completeness may require separately reviewed data access changes.

Before implementation read AGENTS.md and current project instructions. Run existing tests plus planned allocation tests; verify current branch against main and resolve drift. No tests executed or production activation verified in this checkpoint.
