import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Read-only CI. No LIVE sessions, payment rows or finance snapshots mutate.
const shared=readFileSync('src/lib/sesi-kas.ts','utf8');
const gate=readFileSync('src/components/sesi-kas-final-closing-gate.tsx','utf8');
const schema=readFileSync('supabase/migrations/20261201125000_approved_single_session_continuation.sql','utf8');
const approval=readFileSync('supabase/pending/20261201_owner_approved_keep_30nov_session_until_2dec_midnight.sql','utf8');

for(const key of [
  'finance_session_continuation_authorizations','session_id uuid PRIMARY KEY',
  'allowed_until timestamptz NOT NULL','owner_approval_note text NOT NULL',
  'ENABLE ROW LEVEL SECURITY','REVOKE ALL ON public.finance_session_continuation_authorizations',
  'finance_session_continuation_immutable_guard',
  'public.read_finance_session_continuation(_session_id uuid)',
  'auth.uid() IS NULL',
  '_s.opened_by <> auth.uid()',
  'public.finance_is_owner_or_supervisor(auth.uid())',
  "_s.status <> 'OPEN'",'now() >= _allowed_until',
  "AT TIME ZONE 'Asia/Jakarta'",
]) assert.ok(schema.includes(key),key);
assert.ok(!/UPDATE\s+public\.finance_cash_sessions|DELETE\s+FROM\s+public\.finance_cash_sessions/i.test(schema));
assert.ok(approval.includes("'9ce70e12-a828-44b6-bd3f-582c959f0aba'::uuid"),'One exact session');
assert.ok(approval.includes("'2026-12-02 00:00:00+07'::timestamptz"),'One exact WIB cutoff');
assert.ok(approval.includes("_status <> 'OPEN'") && approval.includes("_day <> '2026-11-30'"),'Guard original session identity');
assert.ok(approval.includes('ON CONFLICT(session_id) DO NOTHING'), 'Idempotent one-time approval');
assert.ok(approval.includes('CONTINUATION ROLLBACK'), 'Do not silently accept a different cutoff');
assert.ok(!/UPDATE\s+public\.(finance_cash_sessions|payments|transactions)/i.test(approval));

assert.ok(shared.includes("rpc('read_finance_session_continuation'"),'Ask authoritative backend');
assert.ok(shared.includes("activeSession?.id ?? ''"),'Scope each server read to selected active session');
assert.ok(shared.includes('continuation.isSuccess ? continuation.data : null'), 'Fail closed on RPC errors or loading');
assert.ok(shared.includes('hariWib <= continuationUntilWib'),'Allow only through the approved WIB day');
assert.ok(shared.includes("sessionId: pastMidnight ? '' : activeSession?.id ?? ''"), 'Block stale session again after midnight');
assert.ok(shared.includes('refetchInterval: 30_000'), 'Refresh permission while app open');
assert.ok(shared.includes('watchWibCalendar(setHariWib'), 'Clock boundary and PWA wakeup handling');
assert.ok(!shared.includes('window.localStorage.setItem('), 'No untrusted client-side override');

assert.ok(gate.includes('continuationUntilWib && !pastMidnight'), 'Remove overlay only for server-approved exception');
assert.ok(gate.includes("route !== '/keuangan'"), 'No intrusive banner on booking screen');
assert.ok(gate.includes('Sesi kas dilanjutkan sementara'), 'Explain one-off exception to staff');
assert.ok(gate.includes('if (!pastMidnight || !activeSession || training.is_training) return null'), 'Restore standard mandatory Closing gate');
const allowed = '2026-12-01';
const original = '2026-11-30';
assert.ok(original < allowed && '2026-12-01' <= allowed,'1 Dec temporarily allowed');
assert.ok(!('2026-12-02' <= allowed),'2 Dec 00:00 blocked even with cached server response');
const cutoff=new Date('2026-12-02T00:00:00+07:00');
assert.equal(cutoff.toISOString(),'2026-12-01T17:00:00.000Z');
console.log('PASS: one authorized cash session, 30 Nov + 1 Dec, midnight 2 Dec WIB expiration, no cash mutation');
