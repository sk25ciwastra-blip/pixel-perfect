"""Exact pending closing SQL on a fresh local synthetic database only.
No production credentials, network, identities, or writes. The one pinned
session UUID and fingerprint are substituted with synthetic test identifiers.
"""
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
ENV["PGPASSWORD"] = "disposable-local-only"
CMD = ["psql", "-X", "-h", "127.0.0.1", "-p", "55439", "-U", "postgres",
       "-d", "closing_history_test", "-Atq", "-v", "ON_ERROR_STOP=1"]
S = "11111111-1111-4111-8111-111111111111"
T = "22222222-2222-4222-8222-222222222222"
A = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa"
B = "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb"
OWNER = "cccccccc-cccc-4ccc-cccc-cccccccccccc"
FP = "a" * 64

def sql(query, error=None):
    result = subprocess.run(CMD, input=query, text=True, capture_output=True, env=ENV)
    if error is None:
        assert result.returncode == 0, result.stderr
    else:
        assert result.returncode != 0 and error in result.stderr, result.stderr
    return result.stdout.strip()

def actor(who):
    return f"SELECT set_config('request.jwt.claim.sub','{who}',false); SET ROLE authenticated;"

def scalar(query, expected):
    out = sql(query).splitlines()[-1]
    assert out == str(expected), (out, expected)

fixture = (ROOT / "scripts/fixtures/finance-auto-closing-disposable.sql").read_text()
sql(fixture + f"""
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('{OWNER}'),('{A}'),('{B}');
CREATE FUNCTION public.b25_account_not_disabled() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
CREATE FUNCTION public.finance_training_context_matches_session(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT false$$;
ALTER TABLE public.payments ADD COLUMN commission_rate numeric, ADD COLUMN commission_recipient uuid;
DROP TABLE public.finance_commission_retro_adjustments;
""")
retro = (ROOT / "supabase/migrations/20261201100000_finance_retro_commission_adjustments.sql").read_text()
sql(retro)
sql(f"""
INSERT INTO public.finance_cash_sessions(id,opened_by,operational_date,status,closed_at,opening_cash,closing_snapshot)
VALUES ('{S}','{A}','2026-12-30','FINAL','2026-12-30 17:00:00Z',0,
jsonb_build_object('fingerprint','{FP}','settlement_mode','SYSTEM_CALCULATED',
 'commission_due',130000,'wajib_setor_cash',656000,'commission_paid_cash',0,'dibawa',0,
 'total_gross',1865000,'cash',1075000,'qris',790000,'setor_cash',656000)),
 ('{T}','{B}','2026-12-31','OPEN',NULL,0,NULL);
INSERT INTO public.transactions(id) VALUES ('{T}');
INSERT INTO public.payments(transaction_id,cash_session_id,method,amount,commission_mode,commission_amount,commission_rate,commission_recipient)
 SELECT '{T}','{S}',CASE WHEN i<=8 THEN 'Cash' ELSE 'QRIS' END,
 amount,'PERCENTAGE', round(amount*0.07,2),7,'{A}' FROM (SELECT i, CASE WHEN i=8 THEN 200000 WHEN i<=7 THEN 125000 WHEN i=15 THEN 115000 ELSE 112500 END AS amount FROM generate_series(1,15) i) synthetic;
INSERT INTO public.finance_session_allocations(session_id,allocation_type,method,amount,created_by) VALUES ('{S}','SETOR','CASH',656000,'{A}');
INSERT INTO public.finance_deposits(idempotency_key,session_id,method,amount,submitted_by)
 VALUES ('99999999-9999-4999-8999-999999999999','{S}','CASH',656000,'{A}');
""")
identifiers = (ROOT / "supabase/pending/20261231_finance_closing_identifiers.sql").read_text()
correction = (ROOT / "supabase/pending/20261231_finance_closing_correction_30dec.sql").read_text()
correction, n1 = re.subn(r"WHERE id='[0-9a-f-]{36}' FOR UPDATE", f"WHERE id='{S}' FOR UPDATE", correction, count=1)
correction, n2 = re.subn(r"IS DISTINCT FROM '[0-9a-f]{64}'", f"IS DISTINCT FROM '{FP}'", correction, count=1)
assert n1 == n2 == 1
sql(identifiers + correction)
scalar(f"SELECT closing_number FROM public.finance_closing_identifiers WHERE session_id='{S}'", "BTRDCLS-000001")
scalar(actor(B) + "SELECT count(*) FROM public.finance_closing_identifiers",0)
scalar(actor(A) + "SELECT count(*) FROM public.finance_closing_identifiers",1)
sql(actor(A) + "INSERT INTO public.finance_closing_identifiers(session_id) VALUES ('"+T+"');", "permission denied")
sql(f"UPDATE public.finance_cash_sessions SET status='FINAL' WHERE id='{T}';")
scalar(f"SELECT closing_number FROM public.finance_closing_identifiers WHERE session_id='{T}'", "BTRDCLS-000002")
sql(f"UPDATE public.finance_cash_sessions SET status='FINAL' WHERE id='{T}';")
scalar("SELECT count(*) FROM public.finance_closing_identifiers",2)
call = "SELECT public.apply_finance_closing_correction_20261230()->>'status';"
sql(actor(A)+call,"Akses Owner")
sql("SET ROLE anon;"+call,"permission denied")
# Reject accepted deposits without mutating any ledger.
sql(f"UPDATE public.finance_deposits SET status='DITERIMA' WHERE session_id='{S}';")
sql(actor(OWNER)+call,"Setoran/alokasi berubah")
scalar("SELECT count(*) FROM public.finance_closing_corrections",0)
scalar("SELECT count(*) FROM public.finance_commission_retro_adjustments",0)
sql(f"UPDATE public.finance_deposits SET status='MENUNGGU_KONFIRMASI_OWNER' WHERE session_id='{S}';")
scalar(actor(OWNER)+call,"APPLIED")
scalar(actor(OWNER)+call,"ALREADY_APPLIED")
scalar(f"SELECT closing_snapshot->>'commission_due' FROM public.finance_cash_sessions WHERE id='{S}'",130000)
scalar(f"SELECT corrected_snapshot->>'commission_due' FROM public.finance_closing_corrections WHERE session_id='{S}'",149000)
scalar(f"SELECT amount FROM public.finance_deposits WHERE session_id='{S}'", "637000.00")
scalar(f"SELECT amount FROM public.finance_session_allocations WHERE session_id='{S}'",637000)
scalar("SELECT count(*) FROM public.finance_commission_retro_adjustments",15)
scalar("SELECT sum(commission_delta) FROM public.finance_commission_retro_adjustments","18650.00")
scalar(actor(B)+"SELECT count(*) FROM public.finance_closing_corrections",0)
scalar(actor(A)+f"SELECT public.get_finance_session_summary('{S}')->'snapshot'->>'wajib_setor_cash'",637000)
sql(actor(B)+f"SELECT public.get_finance_session_summary('{S}');", 'Akses sesi ditolak')
sql(f"SELECT public.get_finance_session_summary('{S}');", 'Akses sesi ditolak')
# Original payment amounts and recorded commission still intact.
scalar(f"SELECT sum(commission_amount) = 130550::numeric FROM public.payments WHERE cash_session_id='{S}'","t")
# Rejected pending deposit can be resubmitted at corrected amount only.
sql(f"UPDATE public.finance_deposits SET status='DITOLAK' WHERE session_id='{S}';")
sql(actor(A)+f"SELECT public.create_finance_auto_deposit('{S}','88888888-8888-4888-8888-888888888888');")
scalar(f"SELECT amount FROM public.finance_deposits WHERE session_id='{S}' AND status='MENUNGGU_KONFIRMASI_OWNER'","637000.00")
print("PASS: closing IDs, RLS, correction guard/idempotency, original snapshots and payments, corrected deposit retry")
