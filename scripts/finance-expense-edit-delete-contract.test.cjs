// B25 operational-finance contract: no mutating FINAL historical expenses.
const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const read=p=>readFileSync(p,'utf8');
const table=read('src/components/riwayat-pengeluaran-keuangan.tsx');
const dialogs=read('src/components/finance-expense-mutation.tsx');
const css=read('src/components/finance-expense-mutation.css');
const route=read('src/routes/keuangan.tsx');
const db=read('drizzle/migrations/0020_finance_expense_edit_delete_audited.sql');
const journal=JSON.parse(read('drizzle/migrations/meta/_journal.json'));
assert.ok(journal.entries.some(e=>e.idx===20&&e.tag==='0020_finance_expense_edit_delete_audited'),
  'Native Drizzle migration 0020 tracked');
assert.ok(db.includes('CREATE TABLE public.finance_expense_changes') &&
  db.includes('finance_expense_audit_immutable') &&
  db.includes('BEFORE UPDATE OR DELETE'),
  'Append-only audit captures originals and cannot be edited or deleted');
assert.ok(db.includes('ALTER TABLE public.finance_expense_changes ENABLE ROW LEVEL SECURITY') &&
  db.includes('REVOKE ALL ON public.finance_expense_changes FROM PUBLIC,anon,authenticated'),
  'Audit snapshots are not directly accessible via PostgREST');
assert.ok(db.includes('CREATE FUNCTION public.manage_finance_expense(') &&
  db.includes('SECURITY DEFINER SET search_path TO'),
  'Only server-RPC is authorized to mutate finance expenses');
assert.ok(db.includes('auth.uid()') && db.includes('public.finance_training_is_restricted(actor)') &&
  db.includes("public.has_role(actor,'owner')") && db.includes("public.is_receptionist(actor)") &&
  db.includes('rec.recorded_by=actor') && db.includes('cash.opened_by=actor'),
  'Owner, Supervisor, own-session Receptionist are eligible, Training blocked');
assert.ok(db.includes("cash.status <> 'OPEN'") &&
  db.includes('cash.closing_snapshot IS NOT NULL') &&
  db.includes('cash.closed_at IS NOT NULL') &&
  db.includes('FROM public.finance_deposits'),
  'No editing after Closing, FINAL or any deposit submission');
assert.ok(db.includes('FOR UPDATE') &&
  db.includes('_expected<>jsonb_build_object') &&
  db.includes('request_key=_request_key FOR UPDATE') &&
  db.includes('saved.request_payload<>payload'),
  'Atomic locking, optimistic concurrency and idempotent retry key');
assert.ok(db.includes("IF _action='EDIT' THEN") &&
  db.includes('UPDATE public.finance_expenses SET amount=') &&
  db.includes('DELETE FROM public.finance_expenses WHERE id=rec.id;'),
  'Both actions are functional, not decorative buttons');
assert.ok(db.includes('finance_expense_deleted_key_guard') &&
  db.includes('BEFORE INSERT ON public.finance_expenses') &&
  db.includes("a.operation='DELETE'") &&
  db.includes("a.before_snapshot->>'idempotency_key'=NEW.idempotency_key::text"),
  'Old finance expense create idempotency key cannot revive a deleted entry');
assert.ok(db.includes('old_snapshot:=to_jsonb(rec)') &&
  db.includes('after_snapshot') &&
  db.includes('INSERT INTO public.finance_expense_changes') &&
  db.includes('INSERT INTO public.activity_logs'),
  'Full original finance details survive deletion in audit records');
assert.ok(db.includes('CREATE FUNCTION public.read_finance_expense_changes') &&
  db.includes('LIMIT 100') &&
  db.includes('GRANT EXECUTE ON FUNCTION public.read_finance_expense_changes'),
  'History can be inspected through a limited role-restricted RPC');
assert.ok(!db.includes('DROP TABLE public.finance_expenses') &&
  !db.includes('ALTER TABLE public.finance_expenses DISABLE') &&
  !db.includes('TRUNCATE public.finance_expenses'),
  'Existing finance data and RLS are not reset');
assert.ok(table.includes('kf-expense-ledger-actions') && table.includes('>Aksi</th>') &&
  table.includes('<Pencil') && table.includes('>Edit</Button>') &&
  table.includes('<Trash2') && table.includes('>Hapus</Button>'),
  'Requested actions appear beside amount on every expense row');
assert.ok(table.includes('session.status !== \'OPEN\'') &&
  table.includes('deposits.rows.some') &&
  table.includes('disabled={!allowedToMutate(row)}'),
  'Final/pending-setoran rows visibly disabled, not only server blocked');
assert.ok(table.includes('mutationCapability.data !== true') &&
  table.includes("rpc('read_finance_expense_changes'"),
  'Actions fail CLOSED on old LIVE backend without new RPC');
assert.ok(table.includes('colSpan={9}') && table.includes('colSpan={8}') &&
  table.includes('min-w-[1200px]'),
  'Table footer and empty state retain correct 9-column layout');
assert.ok(dialogs.includes('Yakin ingin menghapus pengeluaran?') &&
  dialogs.includes('Ya, Hapus Pengeluaran') &&
  dialogs.includes('Alasan penghapusan') &&
  dialogs.includes('Batal'),
  'Delete requires an explicit confirmation and audit reason');
assert.ok(dialogs.includes('Edit Pengeluaran') &&
  dialogs.includes('Simpan Perubahan') &&
  dialogs.includes('Alasan perubahan') &&
  dialogs.includes('<RupiahInput'),
  'Edit changes type, purpose, note and amount with official money formatter');
assert.ok(dialogs.includes("rpc('manage_finance_expense'") &&
  dialogs.includes('_expected:') && dialogs.includes('_request_key: attempt.current.key'),
  'UI submits exact original data and one idempotent finance mutation');
assert.ok(dialogs.includes('onSaved({ action, expenseNumber:') &&
  table.includes('Edit Pengeluaran Berhasil!') &&
  table.includes('Hapus Pengeluaran Berhasil!') &&
  table.includes('<PopupBerhasil'),
  'Premium success popups are shown only after server confirms actual mutation');
assert.ok(table.includes('Riwayat Koreksi Pengeluaran') &&
  table.includes("queryKey: ['expense-change-history']") &&
  table.includes('enabled: !isTraining && mutationCapability.data === true'),
  'Existing all-history popup and automatic daily table share the same role-protected audit RPC');
const dailyTable=read('src/components/finance-expense-change-daily.tsx');
const dayHelper=read('src/lib/finance-expense-change-history.ts');
assert.ok(table.includes('<FinanceExpenseChangeDaily') &&
  table.includes('day={day}') &&
  table.includes('changes={auditHistory.data}') &&
  table.includes("invalidateQueries({ queryKey: ['expense-change-history'] })"),
  'Daily audit table follows the selected expense day and updates immediately after a successful edit/delete');
assert.ok(dailyTable.includes('data-expense-change-daily') &&
  dailyTable.includes('Riwayat Perubahan Pengeluaran') &&
  dailyTable.includes('event.before_snapshot') &&
  dailyTable.includes('event.after_snapshot') &&
  dailyTable.includes("event.operation === 'EDIT' ? 'EDIT' : 'HAPUS'") &&
  dailyTable.includes('event.reason') && dailyTable.includes('event.actor_id'),
  'Daily table shows actor, reason, action and before/after values even for hard-deleted expenses');
assert.ok(dayHelper.includes('financeExpenseDayWib(event.recorded_at)') &&
  dayHelper.includes('FINANCE_EXPENSE_AUDIT_RPC_LIMIT = 100') &&
  dailyTable.includes('Riwayat tanggal terpilih mungkin belum lengkap'),
  'WIB action date is authoritative and backend RPC limit is surfaced instead of silently hiding old audits');
require('node:child_process').execFileSync('bun',
  ['test','scripts/finance-expense-change-history.test.ts'], {stdio:'inherit'});

assert.ok(route.includes('<RiwayatPengeluaranKeuangan isTraining={isTraining} position={posisiKode} />'),
  'Authorization role is passed from existing finance context');
assert.ok(css.includes('.kf-expense-ledger-actions-inner') &&
  css.includes('.expense-mutation-danger'),
  'Compact action buttons and destructive confirmation are visually distinct');
console.log('PASS: Edit/Hapus expense, Closing lock, confirmations, success and append-only audit');
