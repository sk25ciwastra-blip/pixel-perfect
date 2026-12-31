"""Isolated PostgreSQL release gate. No production connections or credentials."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = {k:v for k,v in os.environ.items() if not k.startswith("PG")}
ENV["PGPASSWORD"] = "disposable-local-only"
CMD = ["psql","-X","-h","127.0.0.1","-p","55440","-U","postgres",
       "-d","commission_schedule_test","-Atq","-v","ON_ERROR_STOP=1"]
A="aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"
O="cccccccc-cccc-4ccc-cccc-cccccccccccc"
T="22222222-2222-4222-8222-222222222222"
S="11111111-1111-4111-8111-111111111111"
OLD="33333333-3333-4333-8333-333333333333"
P="55555555-5555-4555-8555-555555555555"
Q="66666666-6666-4666-8666-666666666666"
R="77777777-7777-4777-8777-777777777777"
C="88888888-8888-4888-8888-888888888888"

def sql(q, error=None):
    result=subprocess.run(CMD,input=q,text=True,capture_output=True,env=ENV)
    if error is None:
        assert result.returncode==0,result.stderr
    else:
        assert result.returncode!=0 and error in result.stderr,result.stderr
    return result.stdout.strip()

def scalar(q, expected):
    assert sql(q).splitlines()[-1]==str(expected),(q,expected)

def actor(who,role=True):
    return f"SELECT set_config('request.jwt.claim.sub','{who}',false);" + ("SET ROLE authenticated;" if role else "")

sql((ROOT/"scripts/fixtures/finance-auto-closing-disposable.sql").read_text()+f"""
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('{A}'),('{O}');
CREATE FUNCTION public.b25_account_not_disabled() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
CREATE FUNCTION public.finance_training_context_matches_session(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
ALTER TABLE public.transactions ADD COLUMN created_at timestamptz, ADD COLUMN created_by uuid,
 ADD COLUMN price_snapshot numeric, ADD COLUMN commission_mode_snapshot text,
 ADD COLUMN commission_rate_snapshot numeric, ADD COLUMN commission_per_room_amount_snapshot numeric,
 ADD COLUMN commission_rounding_snapshot text;
ALTER TABLE public.payments ADD COLUMN commission_rate numeric, ADD COLUMN commission_recipient uuid,
 ADD COLUMN commission_per_room_amount numeric, ADD COLUMN commission_rounding text,
 ADD COLUMN idempotency_key uuid, ADD COLUMN recorded_by uuid, ADD COLUMN created_at timestamptz DEFAULT now(),
 ADD COLUMN charge_event_id uuid;
ALTER TABLE public.finance_refunds ADD COLUMN idempotency_key uuid UNIQUE, ADD COLUMN reason text,
 ADD COLUMN original_payment_total numeric, ADD COLUMN created_by uuid, ADD COLUMN commission_adjustment numeric;
ALTER TABLE public.finance_refund_allocations ADD COLUMN original_commission numeric, ADD COLUMN adjusted_commission numeric;
CREATE TABLE public.finance_drawer_handoffs(source_session_id uuid,status text,actual_amount numeric);
CREATE TABLE public.finance_charge_events(id uuid PRIMARY KEY,commission_mode text,commission_rate numeric,
 commission_per_room_amount numeric,commission_rounding text,commission_recipient uuid);
CREATE TABLE public.finance_commission_configs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mode text,
 rate numeric,per_room_amount numeric,rounding_rule text,effective_from timestamptz,
 created_by uuid,created_at timestamptz DEFAULT now());
INSERT INTO public.finance_commission_configs(mode,rate,per_room_amount,rounding_rule,effective_from,created_by)
VALUES ('PERCENTAGE',7,0,'FLOOR_RP1000','2026-12-01 00:00+07','{O}');
DROP TABLE public.finance_commission_retro_adjustments;
""")
sql((ROOT/"supabase/migrations/20261201100000_finance_retro_commission_adjustments.sql").read_text())
sql((ROOT/"scripts/fixtures/finance-commission-schedule-live-functions.sql").read_text())
sql(f"""
CREATE TRIGGER finance_prepare_payment BEFORE INSERT ON public.payments FOR EACH ROW EXECUTE FUNCTION public.finance_prepare_payment();
INSERT INTO public.finance_cash_sessions(id,opened_by,status,operational_date,opening_cash)
VALUES ('{OLD}','{A}','OPEN','2026-12-30',0),('{S}','{A}','OPEN','2026-12-31',0);
INSERT INTO public.transactions(id,created_at,created_by,price_snapshot,commission_mode_snapshot,
 commission_rate_snapshot,commission_per_room_amount_snapshot,commission_rounding_snapshot)
VALUES ('{T}','2026-12-29T00:00Z','{A}',600000,'PERCENTAGE',7,0,'FLOOR_RP1000');
INSERT INTO public.finance_charge_events VALUES ('{C}','PERCENTAGE',7,0,'FLOOR_RP1000','{A}');
INSERT INTO public.payments(id,transaction_id,cash_session_id,amount,method,recorded_by,created_at)
VALUES ('{P}','{T}','{OLD}',100000,'Cash','{A}','2026-12-30 04:00Z'),
 ('{Q}','{T}','{S}',200000,'QRIS','{A}','2026-12-31 04:00Z');
UPDATE public.finance_cash_sessions SET status='FINAL' WHERE id='{OLD}';
""")
migration=(ROOT/"supabase/pending/20261231_finance_closing_commission_schedule.sql").read_text()
# Keep the production fingerprint gate and all logic unchanged; substitute only the
# two explicit wall-clock reads, allowing this fixture to be run on any future CI day.
needle="(now() AT TIME ZONE 'Asia/Jakarta')::date <> DATE '2026-12-31'"
assert migration.count(needle)==1
migration=migration.replace(needle,"(TIMESTAMPTZ '2026-12-31 12:00+07' AT TIME ZONE 'Asia/Jakarta')::date <> DATE '2026-12-31'")
needle="public.finance_receipt_config_time(selected_session.operational_date,now())"
assert migration.count(needle)==1
migration=migration.replace(needle,"public.finance_receipt_config_time(selected_session.operational_date,TIMESTAMPTZ '2027-01-02 01:00+07')")
sql(migration)
scalar("SELECT count(*) FROM public.finance_commission_configs",1)
call="SELECT public.apply_finance_percentage_schedule_20261231(1,200000,14000)->>'status';"
sql(actor(A)+call,"Akses Owner")
sql("SET ROLE anon;"+call,"permission denied")
sql(actor(O)+"SELECT public.apply_finance_percentage_schedule_20261231(2,200000,14000);","Buku komisi berubah")
scalar("SELECT count(*) FROM public.finance_commission_configs",1)
scalar(actor(O)+call,"APPLIED")
scalar(actor(O)+call,"ALREADY_APPLIED")
scalar("SELECT sum(commission_delta) FROM public.finance_commission_retro_adjustments","6000.00")
scalar("SELECT commission_amount FROM public.payments WHERE id='"+Q+"'","14000.00")
for d,rate in [("2026-12-30 23:59:59+07",7),("2026-12-31 00:00+07",10),("2027-01-01 23:59:59+07",10),("2027-01-02 00:00+07",8)]:
    scalar(actor(O,False)+f"SELECT rate::integer FROM public.finance_commission_at('{d}')",rate)
scalar("SELECT public.finance_receipt_config_time('2027-01-01','2027-01-02 01:00+07') = TIMESTAMPTZ '2027-01-01 23:59:59.999999+07'","t")
# Late payment uses Dec31, not Jan2; old booking and old charge snapshots remain 7%.
sql(actor(A,False)+f"""
INSERT INTO public.payments(id,transaction_id,cash_session_id,amount,method,recorded_by,created_at,charge_event_id)
VALUES ('{R}','{T}','{S}',100000,'Cash','{A}','2026-12-31 05:00Z','{C}');
""")
scalar(f"SELECT commission_rate::integer FROM public.payments WHERE id='{R}'",10)
scalar(f"SELECT commission_rate_snapshot FROM public.transactions WHERE id='{T}'",7)
# FIFO spans 7% original + 10% corrected + 10% new. Repeated partial refund must
# consume exactly the credited amount at each payment (no cross-session leakage).
def refund(key,amount):
    return actor(O)+f"SELECT public.create_finance_refund('{key}','{T}',{amount},'CASH','OWNER_FUNDS',NULL,'synthetic');"
K1="99999999-9999-4999-8999-999999999999"
K2="10101010-1010-4010-8010-101010101010"
K3="12121212-1212-4212-8212-121212121212"
first=sql(refund(K1,150000)).splitlines()[-1]
assert sql(refund(K1,150000)).splitlines()[-1]==first
scalar(f"SELECT sum(commission_delta)::integer FROM public.finance_refund_allocations WHERE payment_id='{P}'",-7000)
scalar(f"SELECT sum(commission_delta)::integer FROM public.finance_refund_allocations WHERE payment_id='{Q}'",-5000)
scalar(actor(O)+f"SELECT (public.read_finance_retro_commission('{S}')->>'raw_total')::numeric::integer",25000)
sql(refund(K2,250000))
scalar("SELECT sum(commission_adjustment)::integer FROM public.finance_refunds",-37000)
scalar(actor(O)+f"SELECT (public.read_finance_retro_commission('{S}')->>'payable_total')::numeric::integer",0)
sql(refund(K3,1),"Nominal refund melebihi")
# New Jan2 payment follows 8%, then Owner configurable percentages still work.
sql(actor(A,False)+f"""
UPDATE public.finance_cash_sessions SET operational_date='2027-01-02' WHERE id='{S}';
INSERT INTO public.payments(transaction_id,cash_session_id,amount,method,recorded_by)
VALUES ('{T}','{S}',10000,'Cash','{A}');
""")
scalar(f"SELECT commission_rate::integer FROM public.payments WHERE transaction_id='{T}' AND amount=10000",8)
sql(f"INSERT INTO public.finance_commission_configs(mode,rate,per_room_amount,rounding_rule,effective_from,created_by) VALUES ('PERCENTAGE',9,0,'FLOOR_RP1000','2027-01-02 00:30+07','{O}');")
sql(actor(A,False)+f"INSERT INTO public.payments(transaction_id,cash_session_id,amount,method,recorded_by) VALUES ('{T}','{S}',11000,'QRIS','{A}');")
scalar(f"SELECT commission_rate::integer FROM public.payments WHERE transaction_id='{T}' AND amount=11000",9)
print("PASS: fingerprinted backend, guarded schedule, immutable evidence, late-session/old booking/charge, mixed-rate refund, future configurable rate")
