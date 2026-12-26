# Owner-approved UX revision — 2026-12-26

This decision supersedes the proposed package-first form ordering and separate recommendation field in earlier Smart Room Allocation planning documents.

## Approved behavior
- Retain existing form order: date/time where applicable, room type, room number, package.
- Recommendations determine room number only, never room type. Do not add a separate recommendation field.
- Once staff selects a room type, rank only eligible rooms of that exact type inside the existing room-number selector. Recommended room appears first with a concise recommendation label. Other eligible rooms remain selectable.
- Before package selection, ranking is provisional: use existing eligible package availability and schedule gaps; do not assume a specific package or promise full-duration availability. Exact provisional scoring remains subject to implementation audit.
- After package selection/change, recompute duration-aware recommendations using existing eligibility and limited-walk-in rules. Do not silently replace staff's selected room. If it is no longer valid, use existing validation and explain the issue.
- On type change, refresh candidates and clear incompatible selections following existing form semantics. Do not recommend another type.
- Preserve verified reservation conversion, assigned rooms, pricing, season, explicit limited-stay consent, training separation, backend validation and concurrency guards.

## Additional acceptance tests
- Selecting Superior A never displays Standard, Superior B or Deluxe room recommendations.
- Recommendation is within existing room-number selector, not a new field; existing form order remains.
- Before package selection, recommendation is clearly provisional and does not guarantee any specific duration.
- Package selection/change recalculates ranking without silently changing a valid manual room selection.
- Type change refreshes recommendations and prevents stale cross-type selections.
- No eligible rooms: show existing unavailable state; no cross-type substitution.
- Existing confirmed reservation conversion never reassigns the room.

Specification only; no runtime code, backend changes, merge, publish or paid activation. Earlier package-first proposal is superseded by this decision.
