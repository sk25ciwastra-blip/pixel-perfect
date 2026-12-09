import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { calculateClosingAllocation } from '../src/lib/finance-closing-allocation';
import { canRequestLegacyRemittance, legacyRemittanceErrorMessage } from '../src/lib/finance-legacy-remittance-ui';

const obligation=1232500;
test('Setor first: owner request 900k, next shift carries 332.5k without creating revenue',()=>{
  expect(calculateClosingAllocation(obligation,'SETOR','900000','CASH')).toEqual({
    setor:900000,dibawa:332500,method:'CASH',requiresOwnerApproval:true,
  });
});
test('Dibawa first: 332.5k to next session; one Transfer deposit 900k',()=>{
  expect(calculateClosingAllocation(obligation,'DIBAWA','332500','TRANSFER')).toEqual({
    setor:900000,dibawa:332500,method:'TRANSFER',requiresOwnerApproval:true,
  });
});
test('All Cash remitted or all carried; zero obligation never creates a pending deposit',()=>{
  expect(calculateClosingAllocation(obligation,'SETOR',String(obligation),'CASH').dibawa).toBe(0);
  const carry=calculateClosingAllocation(obligation,'DIBAWA',String(obligation),'TRANSFER');
  expect(carry.setor).toBe(0);
  expect(carry.requiresOwnerApproval).toBe(false);
  expect(calculateClosingAllocation(0,'SETOR','0','CASH')).toMatchObject({setor:0,dibawa:0,requiresOwnerApproval:false});
});
test('Fail closed on over-allocation, invalid methods, decimal and negative',()=>{
  expect(()=>calculateClosingAllocation(obligation,'SETOR','1232501','CASH')).toThrow();
  expect(()=>calculateClosingAllocation(obligation,'SETOR','-1','CASH')).toThrow();
  expect(()=>calculateClosingAllocation(obligation,'DIBAWA','1500.5','CASH')).toThrow();
  expect(()=>calculateClosingAllocation(obligation,'SETOR','','CASH')).toThrow();
  expect(()=>calculateClosingAllocation(obligation,'SETOR','NaN','CASH')).toThrow();
  expect(()=>calculateClosingAllocation(obligation,'SETOR','10000','QRIS' as never)).toThrow();
});
test('Read-only ledger records previous Cash balance as opening, not new gross',()=>{
  const server=readFileSync('drizzle/migrations/0016_finance_cash_split_carryforward.sql','utf8');
  const route=readFileSync('src/routes/keuangan.tsx','utf8');
  expect(server).toContain('public.finance_auto_closing_preview(s.id)');
  expect(server).toContain('_setor_amount + _dibawa_amount <> required_amount');
  expect(server).toContain("'DIBAWA','CASH',_dibawa_amount");
  expect(server).toContain("'SETOR',_setor_method,_setor_amount");
  expect(server).toContain("'MENUNGGU_KONFIRMASI_OWNER'");
  expect(server).toContain("'receipt_status',CASE");
  expect(server).toContain("deposit_id");
  expect(server).toContain("SELECT * INTO s");
  expect(server).toContain("FOR UPDATE");
  expect(server).toContain("auth.uid()");
  expect(server).toContain("public.finance_training_is_restricted(actor)");
  expect(server).toContain("REVOKE ALL ON FUNCTION public.close_finance_cash_session_allocated");
  expect(server).not.toContain("INSERT INTO public.payments");
  expect(server).not.toContain("INSERT INTO public.transactions");
  expect(route).toContain("rpc('close_finance_cash_session_allocated'");
  expect(route).not.toContain("rpc('close_finance_cash_session_auto'");
  expect(route).toContain('setAllocationDialog({');
  expect(route).not.toContain('Setor dahulu');
  expect(route).not.toContain('Dibawa dahulu');
  expect(route).toContain("{method==='CASH'?'Setor Cash':'Setor Transfer'}");
  expect(route).toContain('Finalkan & Kirim Permintaan Setor');
  expect(route).toContain('Finalkan & Simpan Saldo Dibawa');
  expect(route).not.toContain("window.confirm(");
});
test('Never show a second auto-deposit action after split FINAL, regardless of Transfer vs Cash',()=>{
 const s=readFileSync('src/routes/keuangan.tsx','utf8');
 expect(s).toContain("const split = snapshot['allocation_mode'] === 'SETOR_DIBAWA'");
 expect(s).toContain("!split && canRequestClosingDeposit && !accepted && !pending");
 expect(s).toContain("d.session_id === session.id && d.status === 'DITERIMA'");
 expect(s).toContain("d.session_id === session.id && d.status === 'MENUNGGU_KONFIRMASI_OWNER'");
 expect(s).toContain("Dibawa saat Closing:");
});


test('New Closing requires full Wajib Setor and legacy carried cash has audited Owner approval',()=>{
 const route=readFileSync('src/routes/keuangan.tsx','utf8');
 const migration=readFileSync('drizzle/migrations/0023_closing_mandatory_setor_legacy_carry_owner.sql','utf8');
 const review=readFileSync('src/lib/finance-deposit-approval-review.ts','utf8');
 expect(route).toContain("allocation.setor !== details.requiredCash || allocation.dibawa !== 0");
 expect(route).toContain("Setor Cash</Button>");
 expect(route).toContain("Setor Transfer</Button>");
 expect(route).toContain("request_finance_carried_deposit");
 expect(route).not.toContain('Seluruhnya dibawa');
 expect(migration).toContain("_setor_amount IS DISTINCT FROM required_amount OR _dibawa_amount <> 0");
 expect(migration).toContain("CREATE TABLE IF NOT EXISTS public.finance_carry_remittance_offsets");
 expect(migration).toContain("next_session.opening_cash-deposit_row.amount");
 expect(migration).toContain("SET status=_status, confirmed_by=actor");
 expect(migration).not.toContain("INSERT INTO public.payments");
 expect(migration).not.toContain("INSERT INTO public.transactions");
 expect(review).toContain("isLegacyAllCarried");
 expect(review).toContain("successor.opening_cash");
});

test('Only operational Receptionist and Supervisor may request Closing deposits; Owner only reviews',()=>{
  for(const role of ['receptionist','supervisor'] as const) {
    expect(canRequestLegacyRemittance(role,false)).toBe(true);
    expect(canRequestLegacyRemittance(role,true)).toBe(false);
  }
  for(const role of ['owner','housekeeping','inspector','investor',null] as const) {
    expect(canRequestLegacyRemittance(role,false)).toBe(false);
    expect(canRequestLegacyRemittance(role,true)).toBe(false);
  }
});

test('Missing LIVE RPC and unauthorized sessions never report a successful remittance',()=>{
  const missing=legacyRemittanceErrorMessage({
    code:'PGRST202',
    message:'Could not find the function public.request_finance_carried_deposit(_idempotency_key, _method, _session_id) in the schema cache',
  });
  expect(missing).toContain('belum aktif di server');
  expect(missing).toContain('belum tercatat');
  expect(missing).not.toContain('schema cache');
  expect(legacyRemittanceErrorMessage({code:'42501'})).toContain('petugas pembuka sesi');
  expect(legacyRemittanceErrorMessage(new Error('Network lost'))).toContain('belum dapat dipastikan');
});

test('Owner review is separate from Receptionist remittance; historical full carry does not create a false audit alert',()=>{
  const route=readFileSync('src/routes/keuangan.tsx','utf8');
  expect(route).toContain('const canRequestClosingDeposit = canRequestLegacyRemittance(posisiKode, isTraining)');
  expect(route).toContain('successor && canRequestClosingDeposit');
  expect(route).toContain('!split && canRequestClosingDeposit');
  expect(route).toContain('if (!canRequestClosingDeposit || busy || autoDepositInFlight.current');
  expect(route).not.toContain('successor && isOwner && (');
  expect(route).toContain("const plannedCash = legacyAllCarried ? requiredCash");
  expect(route).toContain("legacyRemittanceErrorMessage(err)");
  expect(route).toContain("submitted = true;");
  expect(route).toContain("selected={isOwner ? deposits.rows.find");
});
