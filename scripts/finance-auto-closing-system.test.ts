import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import {parseClosingAutoPreview} from '../src/lib/finance-auto-closing';

const fp='0123456789abcdef0123456789abcdef';
const base={
 status:'OPEN',fingerprint:fp,
 total_gross:2000000,cash:1840000,qris:160000,transfer:0,
 commission_due:140000,commission_paid_cash:0,commission_reserved:140000,
 expenses_cash_total:200000,expenses_cash_noncommission:200000,
 refunds_total:0,refunds_cash:0,opening_cash:0,
 owner_net:1860000,cash_expected:1500000,wajib_setor_cash:1500000,deficit:0,
 payment_counts:{cash:15,qris:2,transfer:0,total:17},expense_cash_count:3,
};
test('Owner example: gross 2m -> net 1.86m -> cash 1.7m -> wajib setor 1.5m',()=>{
 const p=parseClosingAutoPreview(base);
 expect(p.owner_net).toBe(1860000);
 expect(p.total_gross-p.commission_due-p.qris-p.transfer).toBe(1700000);
 expect(p.wajib_setor_cash).toBe(1500000);
});
test('LIVE 2 Dec 2026: gross 2,135m 149k commission, QRIS 510k, cash expenses 243,500',()=>{
 const p=parseClosingAutoPreview({...base,total_gross:2135000,cash:1625000,qris:510000,
   commission_due:149000,commission_reserved:149000,owner_net:1986000,
   cash_expected:1232500,wajib_setor_cash:1232500,
   expenses_cash_total:243500,expenses_cash_noncommission:243500,
   payment_counts:{cash:17,qris:4,transfer:0,total:21},expense_cash_count:12});
 expect(p.wajib_setor_cash).toBe(1232500);
});
test('LIVE SQL returns canonical flat counts and cash_expenses_ keys',()=>{
 const {status,payment_counts,expense_cash_count,expenses_cash_total,expenses_cash_noncommission,...rest}=base;
 const p=parseClosingAutoPreview({
   ...rest, session_status:status,
   cash_count:payment_counts.cash,qris_count:payment_counts.qris,
   transfer_count:payment_counts.transfer,gross_count:payment_counts.total,
   cash_expenses_count:expense_cash_count,
   cash_expenses_total:expenses_cash_total,
   cash_expenses_noncommission:expenses_cash_noncommission,
 });
 expect(p.wajib_setor_cash).toBe(1500000);
 expect(p.payment_counts.total).toBe(17);
 expect(p.expense_cash_count).toBe(3);
});
test('Cash-paid commission already in expense ledger must not be deducted twice',()=>{
 const p=parseClosingAutoPreview({...base,commission_paid_cash:140000,commission_reserved:0,
   expenses_cash_total:340000,expenses_cash_noncommission:200000});
 expect(p.cash_expected).toBe(1500000);
});
test('Cash refund affects cash owed; Owner funds refund affects only net owner',()=>{
 const p=parseClosingAutoPreview({...base,refunds_total:50000,refunds_cash:20000,
   owner_net:1810000,cash_expected:1480000,wajib_setor_cash:1480000});
 expect(p.wajib_setor_cash).toBe(1480000);
});
test('Transfer and QRIS both excluded from employee cash',()=>{
 const p=parseClosingAutoPreview({...base,cash:1540000,qris:160000,transfer:300000,
   cash_expected:1200000,wajib_setor_cash:1200000,
   payment_counts:{cash:12,qris:2,transfer:3,total:17}});
 expect(p.cash_expected).toBe(1200000);
});
test('Negative session has no deposit obligation; deficit remains visible',()=>{
 const p=parseClosingAutoPreview({...base,total_gross:100000,cash:100000,qris:0,
   commission_due:7000,commission_reserved:7000,
   expenses_cash_total:200000,expenses_cash_noncommission:200000,
   owner_net:93000,cash_expected:-107000,wajib_setor_cash:0,deficit:107000,
   payment_counts:{cash:1,qris:0,transfer:0,total:1}});
 expect(p.deficit).toBe(107000);
});
test('Reject duplicate commission, unknown/stale fields, inflated Cash, and fabricated fingerprint',()=>{
 expect(()=>parseClosingAutoPreview({...base,expenses_cash_total:340000})).toThrow();
 expect(()=>parseClosingAutoPreview({...base,commission_reserved:0})).toThrow();
 expect(()=>parseClosingAutoPreview({...base,cash:2000000})).toThrow();
 expect(()=>parseClosingAutoPreview({...base,fingerprint:''})).toThrow();
 expect(()=>parseClosingAutoPreview({...base,wajib_setor_cash:'1500000.5'})).toThrow();
 expect(()=>parseClosingAutoPreview({...base,status:'FINAL'})).toThrow();
});
test('Operator cannot edit any money field on Closing',()=>{
 const src=readFileSync('src/routes/keuangan.tsx','utf8');
 const closing=src.slice(src.indexOf("{tab === 'Closing' && selectedSession"),src.indexOf("{selectedSession && tab === 'Riwayat'"));
 expect(closing).not.toContain('<RpInput');
 expect(closing).not.toContain('setPhysicalCashCount');
 expect(closing).not.toContain('setSetorCash');
 expect(closing).not.toContain('onChange={setClosingReason}');
 expect(closing).not.toContain('Konfirmasi Pembayaran Komisi Cash');
 expect(closing).toContain('autoClosing.data.wajib_setor_cash');
 expect(closing).toContain('Finalkan Closing Otomatis');
 expect(src).toContain("rpc('close_finance_cash_session_allocated'");
});

test('Finalized automatic Cash deposits cannot be edited or submitted with a client amount',()=>{
 const src=readFileSync('src/routes/keuangan.tsx','utf8');
 const start=src.indexOf('  async function submitAutoDeposit(sessionId: string)');
 const end=src.indexOf('  async function submitDeposit()',start);
 const action=src.slice(start,end);
 expect(start).toBeGreaterThan(0);
 expect(action).toContain("rpc('create_finance_auto_deposit'");
 expect(action).toContain('_session_id: sessionId');
 expect(action).toContain('_idempotency_key: autoDepositAttempt.current.key');
 expect(action).not.toContain('_amount:');
 expect(action).not.toContain('_method:');
 expect(action).toContain("['DITERIMA','MENUNGGU_KONFIRMASI_OWNER']");
 expect(src).toContain('systemFinalDepositSessions.length > 0');
 expect(src).toContain('Ajukan Setoran Wajib');
 expect(src).toContain("{isTraining && selectedSession && <>{pendingDepositForSession");
});
