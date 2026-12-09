const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root=path.join(__dirname,'..');
const load=(file)=>fs.readFileSync(path.join(root,file),'utf8');
const pure=load('src/lib/owner-booking-historical-time.ts');
const js=ts.transpileModule(pure,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const ctx={exports:{},Intl,Date};
vm.runInNewContext(js,ctx);
const parse=ctx.exports.parseOwnerActualWib;

test('Owner actual check-in/out convert strictly from WIB, not browser timezone',()=>{
  assert.equal(parse('2026-12-08T12:00'),'2026-12-08T05:00:00.000Z');
  assert.equal(parse('2026-12-08T08:30'),'2026-12-08T01:30:00.000Z');
  assert.equal(parse('2026-02-30T12:00'),null);
  assert.equal(parse('2026-12-08T25:15'),null);
  assert.equal(parse('2026-12-08T12:99'),null);
  assert.equal(parse(''),null);
});

test('SQL is Owner-only and requires valid historical evidence and exact financial settlement',()=>{
  const sql=load('drizzle/migrations/0021_owner_booking_historical_completion.sql');
  assert.match(sql,/CREATE FUNCTION public\.reconcile_finished_booking_owner\(/);
  assert.match(sql,/NOT public\.has_role\(actor,'owner'\)/);
  assert.match(sql,/public\.finance_training_is_restricted\(actor\)/);
  assert.match(sql,/rec\.status <> 'booking'/);
  assert.match(sql,/rec\.scheduled_check_out > now\(\)/);
  assert.match(sql,/char_length\(normalized_evidence\) NOT BETWEEN 20 AND 500/);
  assert.match(sql,/char_length\(normalized_reason\) NOT BETWEEN 20 AND 500/);
  assert.match(sql,/rec\.scheduled_check_out \+ interval '15 minutes'/);
  assert.match(sql,/sum_paid-sum_refunded <> expected_due/);
  assert.match(sql,/FOR UPDATE/);
  assert.match(sql,/other\.room_id=rec\.room_id/);
  assert.match(sql,/BEFORE UPDATE OR DELETE ON public\.owner_booking_completion_audit/);
  assert.match(sql,/status='check_out'/);
  assert.match(sql,/started_at=_actual_check_in/);
  assert.match(sql,/checked_out_at=_actual_check_out/);
  assert.match(sql,/ON public\.owner_booking_completion_audit FROM PUBLIC, anon, authenticated/);
  assert.match(sql,/TO authenticated/);
  assert.doesNotMatch(sql,/\bUPDATE public\.rooms\b/i);
  assert.doesNotMatch(sql,/\b(INSERT INTO|UPDATE|DELETE FROM) public\.(payments|finance_refunds|finance_cash_sessions|finance_deposits)\b/i);
  const journal=JSON.parse(load('drizzle/migrations/meta/_journal.json'));
  // The historical migration must remain registered at its original index,
  // even when newer migrations are appended to the journal.
  const matches=journal.entries.filter((entry)=>entry.tag==='0021_owner_booking_historical_completion');
  assert.equal(matches.length,1);
  assert.equal(matches[0].idx,21);
  assert.equal(journal.entries[21].tag,'0021_owner_booking_historical_completion');
  // A later release must not silently shift or duplicate migration indices.
  journal.entries.forEach((entry,index)=>assert.equal(entry.idx,index));
});

test('Dashboard and Booking expose distinct audited Owner correction actions',()=>{
  const db=load('src/routes/index.tsx');
  const modal=load('src/components/dashboard-booking-checkin.tsx');
  const listing=load('src/routes/booking.tsx');
  const owner=load('src/components/owner-booking-historical-correction.tsx');
  assert.match(db,/posisiKode === "owner" && sisa\?\.status === "expired"/);
  assert.match(modal,/posisiKode === 'owner' && expired/);
  assert.match(modal,/<OwnerBookingHistoricalCorrection/);
  assert.match(listing,/Selesaikan Historis/);
  assert.match(listing,/<OwnerBookingHistoricalCorrection/);
  assert.match(owner,/reconcile_finished_booking_owner/);
  assert.match(owner,/Konfirmasi & Tandai SELESAI/);
  assert.match(owner,/Ketik ulang nomor transaksi/);
  assert.match(owner,/Saya sebagai Owner memastikan waktu aktual/);
  assert.match(owner,/Jangan menggunakan waktu sekarang sebagai pengganti fakta/);
  assert.doesNotMatch(owner,/setActualCheckIn\(\s*new Date/);
  assert.doesNotMatch(owner,/setActualCheckOut\(\s*new Date/);
});

test('Details show Owner historical reconciliation as an identifiable audit activity',()=>{
  const details=load('src/components/detail-transaksi.tsx');
  assert.match(details,/owner_booking_completed_historically/);
  assert.match(details,/REKONSILIASI HISTORIS OWNER/);
  assert.match(details,/transaction\.checked_out_at/);
});
