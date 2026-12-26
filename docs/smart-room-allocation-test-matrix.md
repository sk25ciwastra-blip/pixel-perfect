# Smart Room Allocation — proposed ranking and test matrix

Specification only. Audit current implementation before adopting these rules. Existing authoritative eligibility, pricing, access and transaction guards take precedence.

## Proposed deterministic ranking
1. Separate immediate walk-in from future reservation. Filter wrong room type, maintenance, conflicting intervals and other authoritative exclusions.
2. Walk-in requires actual vacancy and housekeeping readiness. Full requested duration outranks limited duration. For full fits, minimize nonnegative remaining minutes until next confirmed booking after requested checkout; unbounded windows sort last. For limited fits, maximize usable duration subject to existing limited-stay rules and explicit consent.
3. Future reservation: distinguish ready and projected readiness; exclude known conflicts and unresolved overtime risk according to audited backend rules. Among comparable risk candidates prefer smallest nonnegative gap between preceding checkout and requested arrival, then smallest remaining gap to following booking. No fixed buffer. A scheduled checkout never grants immediate check-in permission.
4. Stable tie-breaker by existing room identifier. Never automatically relocate confirmed reservations. Preserve manual choice and show concise reasons.
5. Missing or stale authoritative data must not be interpreted as unlimited availability. Refresh and validate again at transaction commit. Do not weaken concurrency guards.

## Test matrix
All times local Asia/Jakarta. Synthetic rooms; package eligibility and pricing remain governed by existing rules.

| ID | Scenario | Expected |
|---|---|---|
| SRA-01 | 08:00 walk-in 120m; clean A next booking 12:00, clean B 10:30 | B first; A remains selectable |
| SRA-02 | Same rooms, eligible 240m package | A full fit first; B limited only if allowed |
| SRA-03 | Clean A no next booking, B next booking 10:30; 120m request | B first |
| SRA-04 | B dirty or cleaning | B not eligible for immediate check-in |
| SRA-05 | B occupied even after scheduled checkout | B not eligible for immediate check-in |
| SRA-06 | Future arrival 11:00; A empty, B scheduled checkout 10:30 | B preferred if eligible and comparable risk; projected readiness disclosed |
| SRA-07 | B next confirmed booking overlaps requested stay | B excluded |
| SRA-08 | Exact boundary at next booking | Follow audited authoritative boundary rules; no invented buffer |
| SRA-09 | Only limited fits exist | Show actual usable duration; explicit consent; no silent truncation |
| SRA-10 | Two equal eligible candidates | Stable order across refreshes |
| SRA-11 | Booking cancellation or reschedule | Recompute ranking and available duration |
| SRA-12 | Extend, overtime, early checkout or room move | Recompute; occupied room never immediate-ready |
| SRA-13 | Housekeeping marks clean after checkout | Room becomes eligible when all guards pass |
| SRA-14 | Two staff submit same overlapping room | At most one succeeds; stale selection gets actionable error |
| SRA-15 | Overnight booking and next-day checkout | Compare complete timestamps, not clock strings |
| SRA-16 | Network error or incomplete booking data | Do not present unknown window as unlimited; authoritative guard remains |
| SRA-17 | User selects non-recommended eligible room | Selection retained unless it becomes invalid; explain invalidation |
| SRA-18 | Confirmed booking already assigned | No automatic reassignment |
| SRA-19 | Role without transaction permission | No new permission via recommendation |
| SRA-20 | Existing reservation conversion, DP, receipts, closing | No regression or financial side effects |

## Implementation checklist
- Locate actual forms, availability hooks, backend RPCs/guards, room status components and test conventions.
- Confirm package selection order and existing limited-walk-in consent flow.
- Confirm reservation statuses that actually reserve inventory and authoritative timezone/boundary semantics.
- Implement pure ranking function with deterministic unit tests; avoid duplicate eligibility logic.
- Integrate recommendations without silently changing manual selections.
- Test refresh events, race conditions, mobile layout and existing access controls.
- Run full CI and inspect diff; do not mark ready or merge until verified.
