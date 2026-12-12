# Penyesuaian Durasi Menginap — review 12 Desember 2026

Owner approval: issue #417. No buffer, full package price, positive duration, consent mandatory. 08.25→10.00 = 95 minutes. No live feature enabled.

## Current LIVE read-only contract
- 13-arg create_reservation hash d9a3a860e7e3671263f684827e95d023.
- create_reservation_combined hash 479b331aa696f35f025ef0ab2ccb9ed0.
- Both lock room and check overlapping Booking before transaction/payment inserts. Combined supports one or two components.
- Keep legacy strict functions unchanged. New explicit route only for shortened stays. Do not reuse normal RPC with a client-side duration override or change ends_at after payment.
- Consent popup is a review component, not mounted in existing form. Preview helper is pure and strict current availability remains in force.

## Required next backend stage
1. Read-only quote server-side: role, active cash session, room READY, active official package, valid future Booking; earliest upcoming booking and official price including guest count. Reject any unresolved earlier booking or active stay. Return binding to exact room/package/booking/deadline/price and actor/session, expiration and server time. No private guest details in quote. Quote is not a reservation.
2. Separate explicit consent RPC, same existing financial semantics (including idempotency, one/two methods, authoritative season, price, session, training guard). Lock room before revalidation, verify actual server time and quote freshness, reject changed room/package/booking/deadline/price. Keep original package ID and price, use actual ends_at=earliest booking start. Actual duration decreases while confirming: show seconds for sub-minute, never round upward, no positive minimum imposed; reject expired quote or elapsed deadline. Consent captures fixed checkout and price plus approximate duration. Bind consent to actor, session and exact payment payload. Audit same transaction with immutable request and original/adjusted dates. Retry only with same fingerprint, actor and idempotency key.
3. Review ALL booking/reschedule/room transfer/extend/check-in/checkout paths for common room lock and no overlap. Existing 15-minute tolerance is not a right to occupy past next Booking; do not change overtime fees silently. Need explicit Owner decision if handling late departure requires a special warning/action. Check housekeeping readiness remains authoritative.
4. Tests on isolated fixture including rollback, concurrent booking, stale quote, invalid records, cross-actor retry, payment failure, split tender, session closing, no duplicate and no direct audit table writes. Review Supabase advisors/ACL. Actual migration via tracked deployment only after tests. Frontend feature off until readiness; training unchanged.
5. Wire exact server quote and consent into form; test real dialog desktop/HP, selection invalidation, pending lock and request retry. Timer, receipt snapshots/WA/PDF/JPG/thermal actual ends_at; check actual values, no post-payment edits. Publish and role UAT with Owner approval.

No database changes or production transactions. 

## Implemented after initial review
Review-only SQL candidate, private quote/audit records, explicit readiness false, separate commit route cloned from inspected LIVE combined RPC with hashes, quote expiration three minutes (not an operational buffer), common room lock and revalidation, payment insert and audit atomic. A narrow transaction schedule guard covers changes against existing shortened stays and rejects extending/transferring a shortened stay into a booking. Booking/check-in routes with no shortened stays preserve old behavior. Form requests capability and stays strict if missing/false; only confirmed quote path calls new RPC, same payload retry on uncertainty. Success dialog adds persisted checkout. No LIVE deployment. Remaining: runtime tests of full schema incl concurrent locking/deadlocks, migration review/advisors, actual receipt variants (LIVE legacy snapshot lacks deadline), role UAT, tracked installation and explicit config enable. Audit FK preserves history and may restrict physical deletion; review Owner archive/delete compatibility. A quote is not a booking; expiry requires re-confirmation. No new fee or tolerance rule.
