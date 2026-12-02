"""Run only against a new local PostgreSQL cluster, never managed PG env vars.
Fixture roles represent JWT identities; no claim of real Cloud login/UAT.
Uses exact new migration and exact existing commission function from source.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
import uuid

ROOT = Path(__file__).resolve().parent.parent
A = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'
B = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb'
OWNER = 'cccccccc-cccc-4ccc-cccc-cccccccccccc'
SPV = 'dddddddd-dddd-4ddd-dddd-dddddddddddd'
S = '11111111-1111-4111-8111-111111111111'
OTHER = '22222222-2222-4222-8222-222222222222'
T = '33333333-3333-4333-8333-333333333333'
P = '44444444-4444-4444-8444-444444444444'
F = '55555555-5555-4555-8555-555555555555'
PORT = '55439'
DATABASE = 'auto_closing_test_' + uuid.uuid4().hex
# Explicit arguments override every managed connection variable; remove them too.
ENV = {k:v for k,v in os.environ.items() if not k.startswith('PG')}
CMD = ['psql','-X','-h','127.0.0.1','-p',PORT,'-U','nobody','-d',DATABASE,'-Atq','-v','ON_ERROR_STOP=1']

def sql(text):
    return subprocess.run(CMD,input=text,text=True,capture_output=True,env=ENV)

def actor(who=A):
    return f"SELECT set_config('request.jwt.claim.sub','{who}',true); SET LOCAL ROLE authenticated;"

def seed(cash=100000, opening=0, commission=7000):
    return f"""INSERT INTO public.finance_cash_sessions(id,opened_by,opening_cash) VALUES
 ('{S}','{A}',{opening}),('{OTHER}','{B}',0);
 INSERT INTO public.transactions(id) VALUES ('{T}');
 INSERT INTO public.payments(id,transaction_id,cash_session_id,method,amount,commission_mode,commission_amount)
 VALUES ('{P}','{T}','{S}','Cash',{cash},'PERCENTAGE',{commission});"""

def preview():
    return f"SELECT public.finance_auto_closing_preview('{S}');"

def close(fingerprint=None):
    fp = f"'{fingerprint}'" if fingerprint is not None else f"public.finance_auto_closing_preview('{S}')->>'fingerprint'"
    return f"SELECT public.close_finance_cash_session_auto('{S}',{fp});"

def expense(amount, category='OPERASIONAL'):
    return f"INSERT INTO public.finance_expenses(session_id,amount,category) VALUES ('{S}',{amount},'{category}');"

def refund(amount=10000, source='OWNER_FUNDS', method='CASH', allocation=True):
    source_id = 'NULL' if source=='OWNER_FUNDS' else f"'{S}'"
    stmt=f"INSERT INTO public.finance_refunds(id,transaction_id,amount,refund_method,source_type,source_session_id) VALUES ('{F}','{T}',{amount},'{method}','{source}',{source_id});"
    if allocation:
        stmt+=f"INSERT INTO public.finance_refund_allocations(refund_id,payment_id,refunded_amount,commission_delta) VALUES ('{F}','{P}',{amount},-{amount}*0.07);"
    return stmt

class Contract(unittest.TestCase):
    def run_case(self, setup='', action=None, who=A, base=None):
        result=sql('BEGIN;'+(seed() if base is None else base)+setup+actor(who)+(preview() if action is None else action)+'ROLLBACK;')
        self.assertEqual(result.returncode,0,result.stderr)
        return [json.loads(line) for line in result.stdout.splitlines() if line.startswith('{')]
    def reject(self, setup='', action=None, who=A, base=None, contains=''):
        result=sql('BEGIN;'+(seed() if base is None else base)+setup+actor(who)+(preview() if action is None else action)+'ROLLBACK;')
        self.assertNotEqual(result.returncode,0,'Expected rejection')
        self.assertIn(contains,result.stderr)
    def test_01_preview_commission_reserved(self):
        j=self.run_case()[0]
        for k,v in {'total_gross':100000,'gross_count':1,'cash_count':1,'qris_count':0,'transfer_count':0,'commission_due':7000,'commission_reserved':7000,'owner_net':93000,'cash_expected':93000,'wajib_setor_cash':93000,'deficit':0}.items():self.assertEqual(j[k],v,k)
        self.assertEqual(len(j['fingerprint']),64)
    def test_02_partial_commission_already_paid(self):
        j=self.run_case(expense(3000,'KOMISI')+expense(5000))[0]
        for k,v in {'commission_paid_cash':3000,'commission_reserved':4000,'cash_expenses_total':8000,'cash_expenses_noncommission':5000,'cash_expected':88000,'owner_net':93000}.items():self.assertEqual(j[k],v,k)
    def test_03_fully_paid_not_deducted_twice(self):
        j=self.run_case(expense(7000,'KOMISI'))[0]
        self.assertEqual(j['cash_expected'],93000);self.assertEqual(j['commission_reserved'],0)
    def test_04_paid_exceeds_due(self):self.reject(expense(7001,'KOMISI'),contains='melebihi kewajiban')
    def test_05_deficit_preserved_zero_allocation(self):
        j=self.run_case(expense(150000),close())[0]
        self.assertEqual(j['cash_expected'],-57000);self.assertEqual(j['deficit'],57000);self.assertEqual(j['setor_cash'],0)
    def test_06_combined_methods_counts_no_double_count(self):
        extra=f"INSERT INTO public.payments(transaction_id,cash_session_id,method,amount,commission_mode,commission_amount) VALUES ('{T}','{S}','QRIS',40000,'PERCENTAGE',2800),('{T}','{S}','Transfer',20000,'PERCENTAGE',1400);"
        j=self.run_case(extra)[0]
        self.assertEqual(j['total_gross'],160000);self.assertEqual(j['gross_count'],3)
        self.assertEqual([j['cash_count'],j['qris_count'],j['transfer_count']],[1,1,1])
        self.assertEqual(j['commission_due'],11000)
    def test_07_owner_funds_refund_not_cash_out(self):
        j=self.run_case(refund())[0]
        self.assertEqual(j['refunds_total'],10000);self.assertEqual(j['refunds_cash'],0)
        self.assertEqual(j['commission_due'],6000);self.assertEqual(j['owner_net'],84000);self.assertEqual(j['cash_expected'],94000)
    def test_08_session_cash_refund(self):
        j=self.run_case(refund(source='SHIFT_CASH'))[0]
        self.assertEqual(j['refunds_cash'],10000);self.assertEqual(j['refunds_cash_count'],1);self.assertEqual(j['cash_expected'],84000)
    def test_09_qris_and_transfer_refunds(self):
        for method,key in [('QRIS','refunds_qris'),('Transfer','refunds_transfer')]:
            j=self.run_case(refund(method=method))[0]
            self.assertEqual(j[key],10000);self.assertEqual(j['refunds_cash'],0)
    def test_10_refund_allocation_incomplete(self):self.reject(refund(allocation=False),contains='refund tidak lengkap')
    def test_11_unknown_payment_method(self):self.reject(f"UPDATE public.payments SET method='Crypto';",contains='metode/nominal')
    def test_12_negative_fractional_nonfinite(self):
        for value in ['-1','1.5',"'NaN'","'Infinity'"]:
            self.reject(f'UPDATE public.payments SET amount={value};',contains='metode/nominal')
    def test_13_missing_money_and_commission(self):
        for column in ['amount','commission_amount','commission_mode']:
            self.reject(f'UPDATE public.payments SET {column}=NULL;',contains='metode/nominal')
    def test_14_expense_invalid(self):
        for field,value in [('method',"'QRIS'"),('amount','-1'),('amount','0.5'),('category',"''")]:
            self.reject(expense(100)+f'UPDATE public.finance_expenses SET {field}={value};',contains='pengeluaran tidak lengkap')
    def test_15_opening_cash_invalid(self):
        for value in ['-1','0.5','NULL']:
            self.reject(f'UPDATE public.finance_cash_sessions SET opening_cash={value};',contains='Saldo awal')
    def test_16_stale_fingerprint(self):self.reject(action=close('stale'),contains='Fingerprint Closing berubah')
    def test_17_other_receptionist_rejected(self):
        self.reject(who=B,contains='Tidak berwenang');self.reject(who=B,action=close('bad'),contains='Tidak berwenang')
    def test_18_owner_supervisor_allowed(self):
        for who in [OWNER,SPV]:
            self.assertEqual(self.run_case(who=who)[0]['total_gross'],100000)
            self.assertEqual(self.run_case(who=who,action=close())[0]['closed_by'],who)
    def test_19_rls_and_no_direct_mutation(self):
        result=sql('BEGIN;'+seed()+actor()+f"SELECT count(*) FROM public.finance_cash_sessions;ROLLBACK;")
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout.splitlines()[-1],'1')
        self.reject(action=f"UPDATE public.finance_cash_sessions SET status='FINAL' WHERE id='{S}';",contains='permission denied')
    def test_20_anon_grants_and_version(self):
        result=sql("BEGIN;SET LOCAL ROLE anon;SELECT public.finance_auto_closing_contract_version();ROLLBACK;")
        self.assertNotEqual(result.returncode,0);self.assertIn('permission denied',result.stderr)
        result=sql('BEGIN;'+actor()+"SELECT public.finance_auto_closing_contract_version();ROLLBACK;")
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout.splitlines()[-1],'1')
    def test_21_training_denied(self):
        self.reject(f"INSERT INTO public.finance_training_assignments VALUES ('{A}','ACTIVE','2026-12-02',now());",contains='Training')
        self.reject("SELECT set_config('app.finance_training_session_id','11111111-1111-4111-8111-111111111111',true);",action=close(),contains='Training')
    def test_22_atomic_snapshot_allocations_and_no_real_commission(self):
        extra=f"INSERT INTO public.payments(transaction_id,cash_session_id,method,amount) VALUES ('{T}','{S}','Transfer',20000);"
        action=close()+f"RESET ROLE; SELECT jsonb_build_object('allocations',(SELECT jsonb_agg(jsonb_build_object('type',allocation_type,'method',method,'amount',amount) ORDER BY method) FROM public.finance_session_allocations WHERE session_id='{S}'),'expenses',(SELECT count(*) FROM public.finance_expenses),'audit',(SELECT count(*) FROM public.finance_closing_count_audit),'deposits',(SELECT count(*) FROM public.finance_deposits));"
        j,proof=self.run_case(extra,action)
        self.assertEqual(j['settlement_mode'],'SYSTEM_CALCULATED');self.assertEqual(j['session_status'],'FINAL')
        self.assertIsNone(j['physical_cash_count']);self.assertIsNone(j['cash_difference'])
        self.assertEqual(j['receipt_status'],'BELUM_DIAJUKAN')
        self.assertEqual(proof,{'allocations':[{'type':'SETOR','method':'CASH','amount':93000},{'type':'SETOR','method':'TRANSFER','amount':20000}],'expenses':0,'audit':0,'deposits':0})
    def test_23_final_replay_rejected(self):self.reject(action=close()+close(),contains='Sesi kas tidak OPEN')
    def test_24_preexisting_allocation_rejected(self):self.reject(f"INSERT INTO public.finance_session_allocations(session_id,allocation_type,method,amount) VALUES ('{S}','SETOR','CASH',1);",contains='sudah memiliki alokasi')
    def test_25_rounding_historical_remainder(self):
        j=self.run_case(f"INSERT INTO public.finance_commission_session_reconciliation VALUES ('{S}',6400);",base=seed(cash=1920000,commission=128000))[0]
        self.assertEqual(j['commission_due'],134000);self.assertEqual(j['cash_expected'],1786000)
    def test_26_rollback_on_snapshot_failure(self):
        setup="CREATE FUNCTION public.test_fail_final() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='FINAL' THEN RAISE EXCEPTION 'synthetic update failure';END IF;RETURN NEW;END $$;CREATE TRIGGER test_fail_final BEFORE UPDATE ON public.finance_cash_sessions FOR EACH ROW EXECUTE FUNCTION public.test_fail_final();"
        action=f"""DO $$ BEGIN BEGIN PERFORM public.close_finance_cash_session_auto('{S}',public.finance_auto_closing_preview('{S}')->>'fingerprint');RAISE EXCEPTION 'must fail';EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'synthetic update failure' THEN RAISE;END IF;END;END $$;
 SELECT jsonb_build_object('status',(SELECT status FROM public.finance_cash_sessions WHERE id='{S}'),'allocations',(SELECT count(*) FROM public.finance_session_allocations));"""
        self.assertEqual(self.run_case(setup,action)[0],{'status':'OPEN','allocations':0})
    def test_27_delayed_expense_rejected_after_auto_final(self):
        self.reject(action=close()+"RESET ROLE;"+expense(100),contains='Closing otomatis sudah FINAL')
    def test_28_refund_exceeds_original(self):self.reject(refund(amount=100001),contains='Refund melebihi pembayaran')
    def test_29_fingerprint_changes_counts_amounts_and_session(self):
        first=self.run_case()[0]['fingerprint']
        for setup in [expense(1),f"UPDATE public.finance_cash_sessions SET opening_cash=1;",f"INSERT INTO public.payments(transaction_id,cash_session_id,method,amount) VALUES ('{T}','{S}','Cash',0);"]:
            self.assertNotEqual(first,self.run_case(setup)[0]['fingerprint'])
    def test_30_refund_different_revenue_session_cash_source(self):
        setup=f"UPDATE public.payments SET cash_session_id='{OTHER}';"+refund(source='SHIFT_CASH')
        j=self.run_case(setup)[0]
        self.assertEqual(j['refunds_total'],0);self.assertEqual(j['refunds_cash'],10000);self.assertEqual(j['cash_expected'],-10000)
    def test_31_missing_authenticated_identity(self):
        self.reject(who='',contains='Login diperlukan')
    def test_32_owner_cannot_close_training_operator_session(self):
        self.reject(f"INSERT INTO public.finance_training_assignments VALUES ('{A}','ACTIVE','2026-12-02',now());",who=OWNER,contains='Sesi Training')
    def test_33_legacy_final_expense_behavior_not_replaced(self):
        result=sql('BEGIN;'+seed()+f"UPDATE public.finance_cash_sessions SET status='FINAL',closing_snapshot='{{}}'::jsonb;"+expense(1)+"SELECT count(*) FROM public.finance_expenses;ROLLBACK;")
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout.splitlines()[-1],'1')
    def test_34_concurrent_delayed_expense_after_closing(self):
        # Both connections target the synthetic local DB only. Seed is committed
        # so the second connection sees the row and really waits on its lock.
        seeded=sql(seed());self.assertEqual(seeded.returncode,0,seeded.stderr)
        proc=subprocess.Popen(CMD,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
        try:
            if proc.stdin is None or proc.stdout is None:raise AssertionError('Missing local process pipes')
            proc.stdin.write('BEGIN;'+actor()+close()+"SELECT 'closing_locked';SELECT pg_sleep(1);COMMIT;")
            proc.stdin.close()
            for line in proc.stdout:
                if line.strip()=='closing_locked':break
            delayed=sql(expense(100))
            self.assertNotEqual(delayed.returncode,0);self.assertIn('Closing otomatis sudah FINAL',delayed.stderr)
            proc.wait(timeout=10)
            self.assertEqual(proc.returncode,0,proc.stderr.read() if proc.stderr is not None else '')
            proof=sql(f"SELECT jsonb_build_object('status',(SELECT status FROM public.finance_cash_sessions WHERE id='{S}'),'expenses',(SELECT count(*) FROM public.finance_expenses));")
            self.assertEqual(json.loads(proof.stdout),{'status':'FINAL','expenses':0})
        finally:
            if proc.poll() is None:proc.kill();proc.wait()
            if proc.stdout is not None:proc.stdout.close()
            if proc.stderr is not None:proc.stderr.close()
            sql('DELETE FROM public.finance_session_allocations;DELETE FROM public.finance_expenses;DELETE FROM public.payments;DELETE FROM public.transactions;DELETE FROM public.finance_cash_sessions;')
    def test_35_fingerprint_repeated_read_is_stable(self):
        j1,j2=self.run_case(action=preview()+preview())
        self.assertEqual(j1['fingerprint'],j2['fingerprint'])
    def test_36_commission_due_must_be_integer(self):
        self.reject("UPDATE public.payments SET commission_mode='PER_ROOM',commission_amount=0.5;",contains='Komisi resmi tidak valid')
    def test_37_refund_allocated_across_payment_sessions(self):
        setup=f"INSERT INTO public.payments(id,transaction_id,cash_session_id,method,amount) VALUES ('66666666-6666-4666-8666-666666666666','{T}','{OTHER}','Cash',100000);"+refund(amount=20000,allocation=False)+f"INSERT INTO public.finance_refund_allocations(refund_id,payment_id,refunded_amount,commission_delta) VALUES ('{F}','{P}',10000,-700),('{F}','66666666-6666-4666-8666-666666666666',10000,0);"
        j=self.run_case(setup)[0]
        self.assertEqual(j['refunds_total'],10000);self.assertEqual(j['refund_allocation_count'],1);self.assertEqual(j['refunds_cash'],0)
    def test_38_real_fingerprint_invalidated_by_new_expense(self):
        result=sql('BEGIN;'+seed()+actor()+f"SELECT public.finance_auto_closing_preview('{S}')->>'fingerprint' AS old_fp\n\\gset\nRESET ROLE;"+expense(1)+f"SET LOCAL ROLE authenticated;SELECT public.close_finance_cash_session_auto('{S}',:'old_fp');ROLLBACK;")
        self.assertNotEqual(result.returncode,0)
        self.assertIn('Fingerprint Closing berubah',result.stderr)
    def test_39_preview_required_top_level_keys_and_types(self):
        j=self.run_case()[0]
        self.assertIsInstance(j['fingerprint'],str)
        self.assertEqual(j['status'],'OPEN')
        for key in ['total_gross','cash','qris','transfer','commission_due','commission_paid_cash',
                    'commission_reserved','expenses_cash_total','expenses_cash_noncommission',
                    'refunds_total','refunds_cash','opening_cash','owner_net','cash_expected',
                    'wajib_setor_cash','deficit','expense_cash_count']:
            self.assertIn(type(j[key]),(int,float),key)
        self.assertEqual(j['payment_counts'],{'cash':1,'qris':0,'transfer':0,'total':1})
        for key,value in j['payment_counts'].items():self.assertEqual(type(value),int,key)
    def test_40_preview_cash_expense_contract_values(self):
        j=self.run_case(expense(3000,'KOMISI')+expense(5000))[0]
        self.assertEqual(j['expenses_cash_total'],8000)
        self.assertEqual(j['expenses_cash_noncommission'],5000)
        self.assertEqual(j['expense_cash_count'],2)
        self.assertEqual(j['expenses_cash_total'],j['cash_expenses_total'])
        self.assertEqual(j['expenses_cash_noncommission'],j['cash_expenses_noncommission'])
    def test_41_preview_nested_payment_counts_all_methods(self):
        setup=f"INSERT INTO public.payments(transaction_id,cash_session_id,method,amount) VALUES ('{T}','{S}','QRIS',40000),('{T}','{S}','Transfer',20000);"
        j=self.run_case(setup)[0]
        self.assertEqual(j['payment_counts'],{'cash':1,'qris':1,'transfer':1,'total':3})
    def test_42_preview_empty_ledger_numeric_zero_counts(self):
        j=self.run_case('DELETE FROM public.payments;')[0]
        self.assertEqual(j['payment_counts'],{'cash':0,'qris':0,'transfer':0,'total':0})
        self.assertEqual(j['expense_cash_count'],0)
        self.assertEqual(j['expenses_cash_total'],0)
        self.assertEqual(j['expenses_cash_noncommission'],0)
        self.assertEqual(j['status'],'OPEN')

    def deposit(self,key='77777777-7777-4777-8777-777777777777',session=S):
        return f"SELECT public.create_finance_auto_deposit('{session}',{('NULL' if key is None else chr(39)+key+chr(39))});"
    def finalized(self):return actor()+close()+"RESET ROLE;"
    def stored_deposit(self):return "SELECT to_jsonb(d) FROM public.finance_deposits d;"
    def old_deposit(self,status='MENUNGGU_KONFIRMASI_OWNER',method='CASH',amount=93000,session=S):
        return f"INSERT INTO public.finance_deposits(idempotency_key,session_id,method,amount,status,submitted_by) VALUES ('88888888-8888-4888-8888-888888888888','{session}','{method}',{amount},'{status}','{A}');"
    def test_43_auto_deposit_exact_snapshot_amount_and_defaults(self):
        j=self.run_case(self.finalized(),self.deposit()+self.stored_deposit())[-1]
        self.assertEqual(j['amount'],93000);self.assertEqual(j['method'],'CASH')
        self.assertEqual(j['status'],'MENUNGGU_KONFIRMASI_OWNER');self.assertEqual(j['submitted_by'],A)
        self.assertIsNone(j['confirmed_by']);self.assertIsNone(j['confirmed_at'])
    def test_44_auto_deposit_does_not_update_final_snapshot(self):
        action=f"SELECT to_jsonb(s) FROM public.finance_cash_sessions s WHERE id='{S}';"+self.deposit()+f"SELECT to_jsonb(s) FROM public.finance_cash_sessions s WHERE id='{S}';"
        rows=self.run_case(self.finalized(),action)
        self.assertEqual(rows[-2],rows[-1]);self.assertEqual(rows[-1]['closing_snapshot']['receipt_status'],'BELUM_DIAJUKAN')
    def test_45_auto_deposit_idempotent_same_uuid(self):
        rows=self.run_case(self.finalized(),self.deposit()+self.deposit()+self.stored_deposit())
        self.assertEqual(len(rows),2);self.assertEqual(rows[-1]['amount'],93000)
    def test_46_auto_deposit_effective_cash_blocks_new_uuid(self):
        for status in ['MENUNGGU_KONFIRMASI_OWNER','DITERIMA']:
            self.reject(self.finalized()+self.old_deposit(status),self.deposit(),contains='efektif sudah ada')
    def test_47_auto_deposit_rejected_retry_preserves_history(self):
        for status in ['DITOLAK','BELUM_DITERIMA']:
            action="SELECT to_jsonb(d) FROM public.finance_deposits d;"+self.deposit()+"SELECT to_jsonb(d) FROM public.finance_deposits d WHERE idempotency_key='88888888-8888-4888-8888-888888888888';"+"SELECT jsonb_build_object('count',count(*)) FROM public.finance_deposits;"
            rows=self.run_case(self.finalized()+self.old_deposit(status),action)
            self.assertEqual(rows[-3],rows[-2]);self.assertEqual(rows[-1]['count'],2)
    def test_48_auto_deposit_same_rejected_uuid_returns_old_record(self):
        rows=self.run_case(self.finalized()+self.old_deposit('DITOLAK'),self.deposit('88888888-8888-4888-8888-888888888888')+self.stored_deposit())
        self.assertEqual(rows[-1]['status'],'DITOLAK');self.assertEqual(len(rows),2)
    def test_49_auto_deposit_idempotency_session_amount_method_mismatch(self):
        for setup in [self.old_deposit('DITOLAK',amount=1),self.old_deposit('DITOLAK',method='Transfer'),self.old_deposit('DITOLAK',session=OTHER)]:
            self.reject(self.finalized()+setup,self.deposit('88888888-8888-4888-8888-888888888888'),contains='idempotensi tidak cocok')
    def test_50_auto_deposit_open_legacy_missing_sessions_rejected(self):
        self.reject(action=self.deposit(),contains='FINAL SYSTEM_CALCULATED')
        self.reject(self.finalized()+f"UPDATE public.finance_cash_sessions SET closing_snapshot='{{}}' WHERE id='{S}';",self.deposit(),contains='FINAL SYSTEM_CALCULATED')
        self.reject(action=self.deposit(session='99999999-9999-4999-8999-999999999999'),contains='tidak ditemukan')
    def test_51_auto_deposit_invalid_snapshot_amounts_rejected(self):
        for value in ['null','"93000"','0','-1','0.5']:
            setup=self.finalized()+f"UPDATE public.finance_cash_sessions SET closing_snapshot=jsonb_set(closing_snapshot,'{{wajib_setor_cash}}','{value}'::jsonb) WHERE id='{S}';"
            self.reject(setup,self.deposit(),contains='Nominal wajib setor')
        self.reject(self.finalized()+f"UPDATE public.finance_cash_sessions SET closing_snapshot=closing_snapshot-'wajib_setor_cash' WHERE id='{S}';",self.deposit(),contains='Nominal wajib setor')
    def test_52_auto_deposit_permission_owner_supervisor_opener_only(self):
        self.reject(self.finalized(),self.deposit(),who=B,contains='Tidak berwenang')
        for who in [A,OWNER,SPV]:
            self.assertEqual(self.run_case(self.finalized(),self.deposit()+self.stored_deposit(),who=who)[-1]['submitted_by'],who)
    def test_53_auto_deposit_training_actor_context_session_denied(self):
        training=f"INSERT INTO public.finance_training_assignments VALUES ('{A}','ACTIVE','2026-12-02',now());"
        self.reject(self.finalized()+training,self.deposit(),contains='Training')
        self.reject(self.finalized()+training,self.deposit(),who=OWNER,contains='Sesi Training')
        self.reject(self.finalized()+"SELECT set_config('app.finance_training_session_id','11111111-1111-4111-8111-111111111111',true);",self.deposit(),contains='Training')
    def test_54_auto_deposit_null_key_identity_and_anon(self):
        self.reject(self.finalized(),self.deposit(None),contains='idempotensi wajib')
        self.reject(self.finalized(),self.deposit(),who='',contains='Login diperlukan')
        self.reject(self.finalized(),"SET LOCAL ROLE anon;"+self.deposit(),contains='permission denied')
    def test_55_auto_deposit_rls_readback_and_no_direct_writes(self):
        setup=self.finalized()+actor()+self.deposit()+"RESET ROLE;"
        for who,count in [(A,1),(B,0),(OWNER,1),(SPV,1)]:
            self.assertEqual(self.run_case(setup,"SELECT jsonb_build_object('count',count(*)) FROM public.finance_deposits;",who=who)[-1]['count'],count)
        self.reject(self.finalized(),self.old_deposit(),contains='permission denied')
    def test_56_preview_effective_cash_preflight_rejected(self):
        for status in ['MENUNGGU_KONFIRMASI_OWNER','DITERIMA']:
            self.reject(self.old_deposit(status),contains='belum direkonsiliasi')
            self.reject(self.old_deposit(status),close(),contains='belum direkonsiliasi')
    def test_57_preview_rejected_or_transfer_not_cash_preflight(self):
        for setup in [self.old_deposit('DITOLAK'),self.old_deposit('BELUM_DITERIMA'),self.old_deposit(method='Transfer')]:
            self.assertEqual(self.run_case(setup)[0]['wajib_setor_cash'],93000)
    def test_58_auto_deposit_transaction_rollback(self):
        self.run_case(self.finalized(),self.deposit()+self.stored_deposit())
        result=sql("SELECT count(*) FROM public.finance_deposits;")
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout.strip(),'0')

    def race_case(self,same_key=False,other_session=False,preflight=False):
        seeded=sql(seed());self.assertEqual(seeded.returncode,0,seeded.stderr)
        proc=None
        try:
            if not preflight:
                prepared=sql('BEGIN;'+actor()+close()+"RESET ROLE;"+f"UPDATE public.finance_cash_sessions SET status='FINAL',closing_snapshot=jsonb_build_object('settlement_mode','SYSTEM_CALCULATED','wajib_setor_cash',93000) WHERE id='{OTHER}';COMMIT;")
                self.assertEqual(prepared.returncode,0,prepared.stderr)
            proc=subprocess.Popen(CMD,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=ENV)
            if proc.stdin is None or proc.stdout is None:raise AssertionError('Missing local process pipes')
            first=self.old_deposit() if preflight else actor()+self.deposit()
            proc.stdin.write('BEGIN;'+first+"SELECT 'deposit_locked';SELECT pg_sleep(1);COMMIT;")
            proc.stdin.close()
            for line in proc.stdout:
                if line.strip()=='deposit_locked':break
            key='77777777-7777-4777-8777-777777777777' if same_key or other_session else '99999999-9999-4999-8999-999999999999'
            action=close() if preflight else self.deposit(key,OTHER if other_session else S)
            second=sql('BEGIN;'+actor(OWNER)+action+'COMMIT;')
            proc.wait(timeout=10)
            self.assertEqual(proc.returncode,0,proc.stderr.read() if proc.stderr is not None else '')
            if same_key and not other_session:self.assertEqual(second.returncode,0,second.stderr)
            else:
                self.assertNotEqual(second.returncode,0)
                self.assertIn('belum direkonsiliasi' if preflight else 'idempotensi tidak cocok' if other_session else 'efektif sudah ada',second.stderr)
            proof=sql("SELECT count(*) FROM public.finance_deposits;")
            self.assertEqual(proof.stdout.strip(),'1')
        finally:
            if proc is not None:
                if proc.poll() is None:proc.kill();proc.wait()
                if proc.stdout is not None:proc.stdout.close()
                if proc.stderr is not None:proc.stderr.close()
            sql('DELETE FROM public.finance_deposits;DELETE FROM public.finance_session_allocations;DELETE FROM public.payments;DELETE FROM public.transactions;DELETE FROM public.finance_cash_sessions;')
    def test_59_race_different_keys_same_session(self):self.race_case()
    def test_60_race_same_key_same_session(self):self.race_case(same_key=True)
    def test_61_race_same_key_different_sessions(self):self.race_case(other_session=True)
    def test_62_race_pending_deposit_blocks_closing(self):self.race_case(preflight=True)

if __name__=='__main__':
    if len(sys.argv)<2:
        raise SystemExit('Usage: python3 scripts/finance-auto-closing-disposable.test.py <migration.sql> [followup.sql ...] (fresh localhost:55439 only)')
    migrations=[Path(arg).resolve() for arg in sys.argv[1:]]
    sys.argv=sys.argv[:1]
    bootstrap=CMD.copy();bootstrap[bootstrap.index('-d')+1]='postgres'
    created=subprocess.run(bootstrap,input=f'CREATE DATABASE {DATABASE};',text=True,capture_output=True,env=ENV)
    if created.returncode:raise SystemExit(created.stderr)
    fixture=(ROOT/'scripts/fixtures/finance-auto-closing-disposable.sql').read_text()
    legacy=(ROOT/'supabase/migrations/20261201120000_commission_session_total_rounding.sql').read_text()
    start=legacy.index('create or replace function public.read_finance_retro_commission(')
    end=legacy.index('$commission$;',start)+len('$commission$;')
    result=sql(fixture+legacy[start:end]+''.join(migration.read_text() for migration in migrations))
    if result.returncode:raise SystemExit(result.stderr)
    try:
        unittest.main(verbosity=2)
    finally:
        subprocess.run(bootstrap,input=f'DROP DATABASE {DATABASE};',text=True,capture_output=True,env=ENV)
