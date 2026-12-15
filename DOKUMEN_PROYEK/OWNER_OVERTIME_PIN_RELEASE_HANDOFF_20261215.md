# Owner PIN — release handoff (2026-12-15)
PR #456, tested implementation ee40002f77d1e8b119da0ff315e7d48ebfa3f992.
All 44 workflows PASS on tested implementation; isolated PostgreSQL test: https://github.com/sk25ciwastra-blip/pixel-perfect/actions/runs/49530081246.
## Scope
Only authenticated Owner with valid six-digit per-owner PIN and reason may waive outstanding overtime. Existing ordinary checkout, payment/refund settlement, and room/transaction transition checks remain; no artificial income. PIN hashes are private; lockout after five failures for 15 minutes. Existing PIN required to change; forgotten PIN recovery not included.
## Release prerequisites
LIVE read-only checks: ordinary grace guard currently disabled; Owner PIN/status/checkout functions absent. Do not claim this feature is published. Existing script scripts/checkout-15m-activate-after-publish.sql only accepts 19 ledger rows, but LIVE has 23. Do not run it unchanged.
SQL candidate: supabase/pending/owner_checkout_pin_REVIEW_ONLY.sql. It has not been registered into active Drizzle journal; coordinate with draft PR #455, which reserves proposed 0025–0029. Keep the original migration history intact; use a supported Lovable migration runner. No manual ledger insertion, no agent credit spending without Owner authorization, no production DDL through connector.
The original UI is unchanged for staff; Owner action becomes available only when status RPC is available. Before operational release, confirm server overtime enforcement and compatible published UI, install the new migration via supported mechanism, verify role and PIN behavior, then publish with Owner consent. Synthetic fixture is not full LIVE UAT.
No LIVE mutation, merge, publish, or Lovable agent use in this review.
