// No SQL execution and no payment/closing calls: source + regression checks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = path => readFileSync(path, 'utf8');
const sql = read('supabase/migrations/20261201090000_shared_dashboard_turnover.sql');
const dashboard = read('src/routes/index.tsx');
const shared = read('src/lib/dashboard-turnover-shared.ts');
const cash = read('src/lib/sesi-kas.ts');
const gate = read('src/components/sesi-kas-final-closing-gate.tsx');
const shell = read('src/components/kerangka.tsx');
const finance = read('src/routes/keuangan.tsx');
const calendar = read('src/lib/maintenance-calendar.ts');

for(const phrase of [
  'create table if not exists public.dashboard_turnover_targets',
  'enable row level security', 'revoke all on table', 'security definer',
  'public.has_role(auth.uid()', "'owner'::public.app_role",
  'exists (select 1 from public.employees', 'e.active is true',
  'grant execute on function public.read_dashboard_turnover() to authenticated',
  'grant execute on function public.save_dashboard_turnover(numeric,numeric) to authenticated'
]) assert.ok(sql.includes(phrase), phrase);
assert.ok(sql.includes('sum(p.amount)'), 'Full month turnover must be server-aggregated for all roles');
assert.ok(!sql.includes('UPDATE public.payments') && !sql.includes('ALTER TABLE public.payments'));
assert.ok(shared.includes("rpc('read_dashboard_turnover')") && shared.includes("rpc('save_dashboard_turnover'"));
assert.ok(dashboard.includes('canEdit={peran === \'owner\'}'));
assert.ok(!dashboard.includes('{peran === "owner" && (\n              <TargetOmzet'));
assert.ok(dashboard.includes('realisasiDitampilkan') && dashboard.includes('standard={targetDitampilkan.standard}'));
assert.ok(cash.includes('watchWibCalendar(setHariWib'), 'Midnight + resume/focus detection');
assert.ok(cash.includes("sessionId: pastMidnight ? '' : activeSession?.id ?? ''"), 'New operations must never inherit stale sessionId');
assert.ok(cash.includes('activeSession,'), 'Old session must remain selectable to close');
assert.ok(gate.includes('role="alertdialog"') && gate.includes('Buka Final Closing'));
assert.ok(gate.includes('route === \'/keuangan\''), 'Do not lock operator out of Closing page');
assert.ok(shell.includes('<SesiKasFinalClosingGate route={lokasi.path} />'));
assert.ok(finance.includes('setClosingBuka(true)') && finance.includes("getElementById('keuangan-closing')"));
assert.ok(finance.includes("rpc('close_finance_cash_session'"), 'Keep physical cash and allocation backend');
assert.ok(calendar.includes('nextMidnight - now'));
console.log('PASS: all-staff server turnover, Owner-only target update, midnight close gate and UI');
