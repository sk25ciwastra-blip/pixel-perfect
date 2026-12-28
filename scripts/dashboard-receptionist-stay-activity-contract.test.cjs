// B25 | Receptionist dashboard daily stays read-only aggregate contract.
const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const source=p=>readFileSync(p,'utf8');
const dashboard=source('src/routes/index.tsx');
const migration=source('drizzle/migrations/0019_receptionist_stay_activity_counts.sql');
const journal=JSON.parse(source('drizzle/migrations/meta/_journal.json'));
assert.ok(journal.entries.some(e=>e.idx===19 && e.tag==='0019_receptionist_stay_activity_counts'),
  'Migration 0019 tracked in native Drizzle journal');
assert.ok(migration.includes('CREATE FUNCTION public.read_dashboard_stay_activity_today()'),
  'Daily summary uses an official server RPC');
assert.ok(migration.includes('SECURITY DEFINER') && migration.includes("SET search_path TO ''"),
  'Aggregate can count all employees without exposing raw RLS-protected rows');
assert.ok(migration.includes('auth.uid()') &&
  migration.includes('public.finance_is_booking_operator(actor)') &&
  migration.includes('public.finance_training_is_restricted(actor)'),
  'Only authorized operational roles can call the aggregate');
assert.ok(migration.includes('REVOKE ALL ON FUNCTION public.read_dashboard_stay_activity_today() FROM PUBLIC,anon,authenticated') &&
  migration.includes('GRANT EXECUTE ON FUNCTION public.read_dashboard_stay_activity_today() TO authenticated'),
  'Anon and PUBLIC cannot invoke privileged counts');
assert.ok(migration.includes('Asia/Jakarta') && migration.includes("interval '1 day'"),
  'Server day bounds use WIB');
assert.ok(migration.includes('t.demo_archived_at IS NULL') &&
  migration.includes("c.kind='extend'"),
  'New stays exclude archived demos, Extend counts persisted events');
assert.ok(migration.includes('t.started_at >= start_wib AND t.started_at < end_wib') &&
  migration.includes('c.created_at >= start_wib AND c.created_at < end_wib'),
  'Counts belong only to the WIB reporting day');
assert.ok(!migration.includes('UPDATE public.transactions') &&
  !migration.includes('ALTER TABLE public.finance_charge_events') &&
  !migration.includes('CREATE POLICY'),
  'No financial data mutation or broad RLS rule expansion');
assert.ok(dashboard.includes('const isReceptionistActivity = posisiKode === "receptionist"') &&
  dashboard.includes('enabled: isReceptionistActivity'),
  'Receptionist has an enabled query independent of Owner/Supervisor');
assert.ok(dashboard.includes("rpc('read_dashboard_stay_activity_today', {})") &&
  dashboard.includes("refetchInterval: 20_000"),
  'Receptionist count is fetched from role-guarded RPC every 20 seconds');
assert.ok(dashboard.includes("row.date_wib !== hariAktivitas.key") &&
  dashboard.includes('stayActivityTotals(row.new_stays!, row.extend_events!)'),
  'Frontend validates the WIB day and both counts');
assert.ok(dashboard.includes('statistikAktivitas?.extendEvents') && dashboard.includes('dailyTransactionProgress(') &&
  dashboard.includes('jenisTamu?.newGuests') &&
  dashboard.includes('jenisTamu?.returningGuests') &&
  dashboard.includes('Tamu Baru</span>') && dashboard.includes('Tamu Lama</span>'),
  'Owner-approved panel uses separate transaction target and unchanged guest visit classifications');
assert.ok(dashboard.includes('guestVisitsToday.data.newGuests + guestVisitsToday.data.returningGuests === statistikAktivitas.newStays') &&
  dashboard.includes('enabled: masuk && canReadFullActivity && !training.is_training'),
  'Guest statistics use authorized existing reads and reconcile with the authoritative daily check-in count');
assert.ok(!dashboard.includes('Ringkasan lengkap khusus Owner / Supervisor'),
  'No misleading Owner-only text on receptionist panel');
assert.ok(dashboard.includes('enabled: canReadFullActivity && !isReceptionistActivity'),
  'Existing Owner/Supervisor charge count query remains unchanged');
console.log('PASS: Receptionist sees real WIB rental/Extend totals without raw finance access');
