# Initial source audit
Read-only inspection of main, 2026-12-26. Not a complete backend audit.

## Verified files
- src/components/formulir-pemesanan.tsx: lines 365–420 derive WIB date, slot start, day mode, packages, transactions, limitedEnabled, availableRooms, roomsOfType and paketUrut. roomsOfType currently sorts by room_number with numeric Indonesian locale. paketUrut requires selectedRoom. Existing offer room bypass and selection invalidation must be preserved.
- src/lib/booking-slot-availability.ts: exports packageStayWindow, hasRoomScheduleConflict, isRoomAvailableForSlot, hasBookablePackage, previewWalkInBeforeBooking. Reuse these eligibility primitives; do not replace or relax them. Active booking/check_in blocks use half-open interval overlap. Malformed active schedules block eligibility. Immediate strict preview requires ready; limited preview additionally blocks unresolved active stays and overdue bookings. Scheduled preview allows ready or occupied with known prior checkout.
- Existing RPC references in form: direct_paid_reservation_ready, limited_walkin_ready, create_reservation_offer_with_request, create_direct_paid_reservation, transition_reservation_offer, create_reservation, create_training_reservation, quote_limited_walkin, commit_limited_walkin, reconcile_limited_walkin. Names observed only; SQL contracts not audited.
- scripts/offer-dashboard-modal-contract.test.ts and src/components/reservation-offer-queue.tsx identified via commit 6499393bfb8bd448121e5d66bfb0842778b58f73; inspect current versions before changes.

## Proposed UX decision (owner review)
Current room-first package dependency prevents duration-aware ranking before room selection. For new reservations and walk-ins, propose date/time -> room type -> package -> recommended room, deriving package choices across eligible rooms of selected type. Existing verified offers must retain assigned room/package and conversion semantics. Preserve manual room choice, current tariff/season checks, limited readiness feature flag, training separation, and explicit limited quote/consent. Do not automatically select or reassign a room without owner-approved UX. Alternative: preserve room-first flow and add recommendations after package selection; less effective for initial choice.

## Next audit
Locate current room status component and authoritative transaction data freshness/visibility. Inspect SQL/RPC concurrency and eligibility contracts, especially strict immediate preview versus unresolved stay behavior, before integrating. Confirm package-first UX with owner. No runtime code or CI changes in this document.
