# Handoff Owner SQL activation — 14 Desember 2026
Review only, no LIVE changes. Base main 970ea2c82b9bd8020f353edfc696f5dfd7a4c593, PR449 35/35 PASS. Seven official deferred items remain unchanged; separate digital receipt work is +1. No new deferred items.
## First package (+1)
- LIVE observed journal 0022 timestamp 1796707694176; SHA256 of exact source matched journal hash 9667b9c32d0d922b3e7112632e55af68a4d1d01bafd9acf14c46a341e64e4c64. Existing RPC body MD5 b0e6ffc041411809fca36224607af5d2. 0023 and 0024 absent. Repo uses drizzle-orm 0.45.x, drizzle-kit 0.31.x.
- `supabase/owner-activation/01_receipt_0023_0024_REVIEW_ONLY.sql` embeds exact tracked files, records their original SHA256 and timestamps, guarded one transaction with rollback on mismatch, lock/statement timeouts. No business-table writes. Review-only; DO NOT RUN on LIVE yet. Validate SQL Editor supports atomic multi-statement execution and authorized migration ledger management; supported Drizzle runner preferred. Never bypass platform restrictions or insert fabricated ledger entries.
- New isolated test validates exact hashes, atomic rollback after late failure, successful journal plus function upgrade, replay refusal, and unchanged business rows. Prior tests remain.
- Before release: verify fresh private complete backup and isolated restore, fresh metadata, platform-supported execution, Owner explicit approval. Current backup catalog 63 tables vs historic 45-table backup; no verified current restore. No credentials or backup contents in repo.
## Dependency and gate map (not activation approval)
1. Digital proof 0023 -> 0024: existing active journal; do not apply archived finance 0023 or old open HK PR425 as 0023.
2. HK source transfer PR434: three LIVE function definition hashes match. Needs verified restore, current transaction compatibility and tracked registration after 0024. Fix source-room identity before combining with 72h checklist.
3. HK sprei PR424/425: legacy three hashes match, old candidate idx23 collides; rebase after source transfer and verify interoperability; keep enforce_ready=false until current frontend + UAT, then explicit enable. Do not merge obsolete PR425 as-is.
4. Closing: archive 0023 is NOT active. Review against current close/approve/preview functions, immutable FINAL and real carry-forward, no double commission or automatic approval. Rebase/register only after regression tests.
5. Limited walk-in: three baseline hashes match; disabled installation, explicit quote/consent and concurrency gates; actual thermal checkout deadline requires POS58 issuer compatibility. Do not enable on install.
6. POS58: legacy issuer/request/result hashes match; tracked registration, signing/terminal/runtime/spool readiness, authorized role UAT; no physical printing without approval. Feature remains off.
7. Ingat Saya PR396 merged, no SQL; publish and browser UAT without exposing credentials.
8. Email: backend config/webhook/sender and gated isolated delivery; no speculative native event or security toggle; not a SQL-only item.
## Owner experience
Give exact copy-ready SQL only after each package passes and backup/restore release gate is met. Owner runs one package at a time. Londo independently verifies journal/function/ACL and feature gates, no production test payments. Publish only after coordinated backend readiness and Owner permission. 0 Lovable AI credits used. 
