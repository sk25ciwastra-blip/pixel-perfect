# Smart Room Allocation — draft implementation plan

Status: specification only; not implemented or approved for production. Owner retains Publish control. No Lovable credits without explicit approval.

## Goal
Maximize sellable room time for Baturaden 25 Management by packing compatible stays together while preserving flexibility for walk-ins. Recommendations are advisory, not automatic reassignment.

## Requirements
- Audit existing reservation, direct check-in, room status, housekeeping, package scheduling, and authoritative backend availability logic before coding.
- Use one shared eligibility and ranking model, with existing backend constraints authoritative. Filter by selected room type, requested start/end, maintenance and overlapping confirmed stays/bookings. Respect current reservation semantics and existing access controls.
- Reservation: among eligible rooms prefer short nonnegative gap from preceding scheduled checkout to requested check-in, considering readiness risk and remaining sellable gaps; preserve long free windows for walk-ins. Scheduled checkout is not actual checkout. Flag projected availability distinctly; no guarantee of readiness.
- Walk-in: require actual vacant, clean, operational room; rank full-duration eligible rooms before limited-duration offers, preferring the smallest sufficient free window before the next confirmed booking. Keep rooms with longer free windows available. No fixed cleaning buffer. Preserve existing limited walk-in eligibility, consent, pricing and checkout rules; do not invent new package rules.
- Show recommended room first with concise reason, next booking and available duration where known. Manual choice remains possible among eligible rooms. Do not auto-move confirmed bookings.
- Room status: show next confirmed booking and sellable duration, distinguishing currently ready from estimated future readiness. Preserve existing layout and role permissions.
- Recompute on checkout, check-in, extend, overtime, room move, housekeeping status, booking creation/change/cancellation and time changes; handle stale data and fetch failures safely.
- Revalidate at commit using authoritative backend, including concurrent requests; do not weaken existing guards, financial flows, receipts, audit trails, or role restrictions. No production migrations or activation without review.
- Use timezone-aware timestamps (Asia/Jakarta business timezone), existing package rules and exact interval boundaries. Stable deterministic tie-breaker (room number or existing stable ID) proposed.

## Acceptance tests
- At 08:00, ready rooms A and B have next bookings at 12:00 and 10:30 respectively: 2h walk-in recommends B, 4h recommends A (subject to existing package eligibility).
- Future reservation can recommend a room with scheduled checkout before arrival over an already empty room; display projected readiness, not guaranteed availability.
- Dirty/cleaning/maintenance and occupied rooms cannot be offered for immediate check-in.
- Overlapping confirmed booking blocks selection; adjacent boundaries follow existing authoritative rules.
- Limited duration offered only when permitted and explicitly accepted; no silent truncation.
- Extend/overtime, early checkout, room move, cancellations and housekeeping changes refresh results.
- Concurrent requests cannot double-book; stale recommendation rejected safely at commit.
- Overnight and multi-day bookings, timezone boundaries, no next booking, exact fit, deterministic ties, empty/error states.
- Regression tests for existing reservation conversion, payments, package duration, checkout, role access and room status.

## Delivery gates
1. Audit current source and backend contracts.
2. Implement pure ranking logic and tests, then integrate forms and room status.
3. Run repository lint/type/build and all existing CI plus new tests; review backend concurrency guarantees.
4. Review PR diff and migration requirements. Merge only after PASS and safe deployment readiness. Owner publishes manually.
