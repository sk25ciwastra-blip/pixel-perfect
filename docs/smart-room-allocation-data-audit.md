# Realtime and schedule completeness audit
Read-only main inspection, 2026-12-26. Findings are source observations, not verified production incidents.

- src/routes/index.tsx uses useTransaksiOperasional and statusKamarBaris with bookingBerikutnya (around lines 1116–1175). Existing 24h monitoring and subsequent booking indicators are presentation contracts; do not assume they cover all future bookings. Audit derivation before using for sellable windows.
- src/lib/data-live.ts: useTransaksiOperasional calls useTable('transactions', true, undefined, true), leaving readAllPages false. Reads order by created_at ascending. Realtime postgres_changes triggers refresh; generation guards discard stale responses. Errors clear rows; loading and error must gate recommendations.
- src/lib/demo-archive.ts: bacaTransaksiOperasional filters demo_archived_at and only falls back for missing-column error 42703. Preserve archive exclusion and RLS.
- Potential completeness risk: unpaginated reads may hit Data API row limits. No evidence yet of actual production truncation. Do not simply enable readAllPages: current pagination branch calls baca(false) and bypasses operational archive filtering. Prefer audited bounded active schedule query or correct paginated operational read preserving archive filtering and permissions. Verify authoritative visibility for receptionist/owner and training separation.
- Realtime subscription alone is not a completeness guarantee; audit reconnect, refresh failures and time-based recomputation. Backend remains final authority. Unknown or incomplete schedule must not be displayed as unlimited free time.
- Proposed dashboard display: concise next booking and sellable duration under existing timer, no new wide column. Distinguish actual ready from projected availability; do not change existing AVS/timer semantics.

## Additional planned tests
1. Active booking after API default row limit remains visible to ranking.
2. Archived demo transactions excluded even when paginating.
3. RLS-limited or failed schedule read never implies unlimited availability.
4. Realtime refresh and out-of-order responses cannot overwrite newer ranking.
5. Booking beyond dashboard 24h presentation window still constrains a relevant requested stay.
6. Reconnect and clock changes refresh or invalidate stale recommendations.

No runtime changes, no production database access, no CI run. Backend SQL/concurrency audit remains outstanding.
