# Closing activation — REVIEW ONLY
- Official deferred item 04. Archive finance 0023 remains immutable. Candidate registration proposed after 0026 only.
- Read-only LIVE 14 Dec: one OPEN session, one pending deposit, zero matching full-carry candidates, zero duplicate successor groups. No settlement or reconciliation performed.
- Four exact LIVE definition hashes guarded. Current preview already computes opening_cash plus cash less expenses/refunds/reserved commission; preserve it unchanged.
- Changes: check operational role and ownership before returning FINAL replay; full mandatory deposit; legacy request only receptionist opening own session or supervisor; Owner confirmation fail closed; require sole successor and exactly matching opening cash (ambiguities require review, not automatic adjustment). Legacy final snapshots remain immutable.
- Static contracts added. Still requires isolated database runtime with authentic session/deposit shapes, roles, idempotency/lock contention, negative/zero closing, refunds and current commission preview, historical approvals, backup/restore and tracked registration. No LIVE execution, no merge, no publish.
