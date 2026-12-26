# Smart Room Allocation implementation (2026-12-26)

The previous owner UX decision remains authoritative. The existing room number
selector is reordered after choosing an exact room type; the first safe
candidate is labelled provisional before package selection. The selected
package recalculates ranking without changing the room value; existing
validation and limited-stay confirmation continue to govern requests.
No pricing, payment, reservation RPC, role policy or database migration changed.

- Booking: eligible rooms with a confirmed projected checkout are prioritised,
  then closest prior active booking/stay before requested start. Unresolved,
  overdue or malformed active schedules are excluded from recommendation.
- Walk-in: full package fits first, smallest remaining gap before next booking
  first, deterministic room number tie-break; limited options only when
  existing server capability is active, with longest limited interval first.
- A dedicated read-only RLS-scoped active-schedule query retrieves only schedule
  fields, excludes archived demo records, requires exact count matching the
  result, and invalidates on refresh, auth/realtime loss and focus. If capped,
  unavailable, or the role/training context is ineligible, no advice is shown;
  existing manual flow and server validation remain available. This is not an
  authoritative booking lock. Actual deployment RLS must be verified in UAT.
- Dashboard: a known positive gap before a future booking can be displayed
  below the existing timer; occupied gap is explicitly an estimate. No change
  to row or action eligibility, AVS, or booking monitoring window.

Local synthetic tests: 12 recommendation/interval/completeness cases.
The local build uses the available repository snapshot with the relevant
PR files and generated database types refreshed. CI on the exact GitHub
branch is required before merge, plus owner/receptionist UAT on preview
including realtime, mobile select, limited consent, and training separation.
No live data modified, no deployment, no credits used.
