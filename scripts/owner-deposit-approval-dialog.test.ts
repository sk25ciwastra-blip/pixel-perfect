import {test, expect} from 'bun:test';
import {readFileSync} from 'node:fs';
import { reviewOwnerDeposit } from '../src/lib/finance-deposit-approval-review';
import type {Database} from '../src/integrations/supabase/types';

type Deposit = Database['public']['Tables']['finance_deposits']['Row'];
type Session = Database['public']['Tables']['finance_cash_sessions']['Row'];

const one: Deposit = {
  amount:1149500,bank_account_id:null,confirmed_at:null,confirmed_by:null,
  created_at:'2026-12-03T01:45:00+07:00',decision_reason:'',
  id:'request-a',idempotency_key:'key-a',method:'CASH',proof_ref:'',
  session_id:'session-2',status:'MENUNGGU_KONFIRMASI_OWNER',submitted_by:'employee-a',
};
const session: Session = {
  closed_at:'2026-12-02T18:41:00Z',closed_by:'employee-a',closing_reason:'',
  closing_snapshot:{
    allocation_mode:'SETOR_DIBAWA',settlement_mode:'SYSTEM_CALCULATED',
    total_gross:2135000,commission_due:149000,wajib_setor_cash:1232500,
    setoran_terencana:1149500,setor_cash:1149500,setor_transfer:0,dibawa:83000,
  },
  created_at:'2026-12-02T02:00:00Z',id:'session-2',opened_at:'2026-12-02T02:00:00Z',
  opened_by:'employee-a',opening_cash:0,opening_source_session_id:null,
  operational_date:'2026-12-02',status:'FINAL',
};

test('Exact real-style split: Setor 1,149,500, Dibawa 83,000, Wajib 1,232,500 passes',()=>{
  const r=reviewOwnerDeposit(one,session,[one]);
  expect(r.canAccept).toBe(true);
  expect(r.allocated).toBe(1149500);
  expect(r.left).toBe(1149500);
  expect(r.pendingCount).toBe(1);
  expect(r.wajibSetor).toBe(1232500);
  expect(r.dibawa).toBe(83000);
});
test('Duplicate pending submissions halt acceptance but preserve records',()=>{
  const repeated={...one,id:'request-b',idempotency_key:'key-b'};
  const r=reviewOwnerDeposit(one,session,[one,repeated]);
  expect(r.canAccept).toBe(false);
  expect(r.pendingCount).toBe(2);
  expect(r.problems.some(p=>p.includes('beberapa pengajuan'))).toBe(true);
});
test('Owner cannot accept more than remaining allocated Cash',()=>{
  const paid={...one,id:'prior-accepted',status:'DITERIMA',amount:600000};
  const r=reviewOwnerDeposit(one,session,[one,paid]);
  expect(r.canAccept).toBe(false);
  expect(r.acceptedAmount).toBe(600000);
  expect(r.left).toBe(549500);
});
test('New split mode forbids even a smaller one-off request than the official allocation',()=>{
  const r=reviewOwnerDeposit({...one,amount:1100000},session,[{...one,amount:1100000}]);
  expect(r.canAccept).toBe(false);
  expect(r.problems.some(p=>p.includes('tidak sama dengan alokasi'))).toBe(true);
});
test('Transfer remittance compares normalized methods and displays method-specific allocation',()=>{
  const transfer={...one,method:'Transfer'};
  const transferSession={...session,closing_snapshot:{...(session.closing_snapshot as Record<string,unknown>),
    setor_cash:0,setor_transfer:1149500}};
  expect(reviewOwnerDeposit(transfer,transferSession,[transfer]).canAccept).toBe(true);
});
test('Invalid/missing snapshot, non FINAL, mismatched split and already decided are blocked',()=>{
  expect(reviewOwnerDeposit(one,{...session,status:'OPEN'},[one]).canAccept).toBe(false);
  expect(reviewOwnerDeposit(one,{...session,closing_snapshot:null},[one]).canAccept).toBe(false);
  expect(reviewOwnerDeposit(one,{...session,closing_snapshot:{...(session.closing_snapshot as Record<string,unknown>),dibawa:83001}},[one]).canAccept).toBe(false);
  expect(reviewOwnerDeposit({...one,status:'DITERIMA'},session,[{...one,status:'DITERIMA'}]).canAccept).toBe(false);
});
test('The Owner has a premium detailed modal, no inline accept/reject mutators',()=>{
  const route=readFileSync('src/routes/keuangan.tsx','utf8');
  const popup=readFileSync('src/components/owner-deposit-approval-dialog.tsx','utf8');
  const css=readFileSync('src/components/keuangan.css','utf8');
  expect(route).toContain('data-owner-pending-setoran-list');
  expect(route).toContain('Periksa Setoran');
  expect(route).toContain('<OwnerDepositApprovalDialog');
  expect(route).toContain("rpc('decide_finance_deposit'");
  expect(route).not.toContain("onClick={() => void decideDeposit(deposit.id, 'DITERIMA')");
  expect(route).not.toContain("onClick={() => void decideDeposit(deposit.id, 'DITOLAK')");
  expect(popup).toContain('data-owner-setoran-approval-dialog');
  expect(popup).toContain('Rekonsiliasi dengan Closing');
  expect(popup).toContain('Saldo Dibawa ke sesi berikutnya');
  expect(popup).toContain('Nominal Setoran Diajukan');
  expect(popup).toContain('Saya sudah memeriksa dan memastikan uang Cash');
  expect(popup).toContain("review?.canAccept && confirmedReceipt");
  expect(popup).toContain('reason.trim().length >= 8');
  expect(popup).toContain('onEscapeKeyDown={(event) => { if (busy || pending) event.preventDefault(); }}');
  expect(css).toContain('.kf-owner-pending-item');
  expect(css).toContain('.kf-owner-review-dialog');
  expect(css).toContain('.kf-owner-review-ledger');
  expect(css).toContain('.kf-owner-review-choice');
  expect(css).toContain('@media(max-width:450px)');
});

test('Historic entire-carry cash only becomes approvable while successor OPEN still holds the amount',()=>{
  const original={...session,id:'legacy-dec8',operational_date:'2026-12-08',closing_snapshot:{
    ...(session.closing_snapshot as Record<string,unknown>),wajib_setor_cash:105000,
    setoran_terencana:0,setor_cash:0,setor_transfer:0,dibawa:105000,
  }};
  const successor={...session,id:'successor-dec9',operational_date:'2026-12-09',
    status:'OPEN',closed_at:null,closed_by:null,closing_snapshot:null,
    opening_cash:105000,opening_source_session_id:'legacy-dec8'};
  const request={...one,id:'legacy-request',session_id:'legacy-dec8',amount:105000};
  const safe=reviewOwnerDeposit(request,original,[request],[original,successor]);
  expect(safe.isLegacyAllCarried).toBe(true);
  expect(safe.canAccept).toBe(true);
  expect(safe.allocated).toBe(105000);
  expect(safe.successorDate).toBe('2026-12-09');
  const late=reviewOwnerDeposit(request,original,[request],[original,{...successor,status:'FINAL'}]);
  expect(late.canAccept).toBe(false);
  const deficit=reviewOwnerDeposit(request,original,[request],[original,{...successor,opening_cash:104999}]);
  expect(deficit.canAccept).toBe(false);
});
