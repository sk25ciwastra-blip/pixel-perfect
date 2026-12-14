const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const s=fs.readFileSync('supabase/owner-activation/03_closing_REVIEW_ONLY.sql','utf8');
const archive=fs.readFileSync('supabase/pending/finance_0023_archive/0023_closing_mandatory_setor_legacy_carry_owner.sql','utf8');
test('candidate is review-only, guards exact baseline and retains authoritative preview',()=>{
 assert.match(s,/REVIEW ONLY/);
 for(const hash of ['5996b34b12943ec6d752fe1afddad378','722fee61df40e8cc78df2e4bbde71264','fbf99390c062d0d44dec10fb74e19c5c','df0f60ac09108af98c9786f359cd8231'])assert.ok(s.includes(hash));
 assert.ok(s.includes('j := public.finance_auto_closing_preview(s.id)'));
 assert.doesNotMatch(s,/CREATE OR REPLACE FUNCTION public.finance_auto_closing_preview/);
 assert.doesNotMatch(s,/INSERT INTO public\.(payments|transactions)/);
 assert.match(s,/_setor_amount IS DISTINCT FROM required_amount OR _dibawa_amount <> 0/);
 assert.match(s,/ALTER TABLE public.finance_carry_remittance_offsets ENABLE ROW LEVEL SECURITY/);
 assert.ok(!archive.includes('Authenticate and authorize before returning'));
});
test('close role guard precedes replay and all writes',()=>{
 const a=s.indexOf('Authenticate and authorize before returning');
 assert.ok(a>0&&a<s.indexOf('RETURN s.closing_snapshot;')&&a<s.indexOf('INSERT INTO public.finance_session_allocations'));
 assert.match(s,/s.opened_by IS NOT DISTINCT FROM actor AND COALESCE\(public.is_receptionist\(actor\),false\)/);
});
test('legacy carry is never duplicated or auto-approved',()=>{
 assert.match(s,/next_session.opening_cash IS DISTINCT FROM owed/);
 assert.match(s,/next_session.opening_cash IS DISTINCT FROM deposit_row.amount/);
 assert.match(s,/opening_source_session_id=_session_id\)<>1/);
 assert.match(s,/opening_source_session_id=old_session.id\)<>1/);
 assert.match(s,/NOT COALESCE\(public.has_role\(actor,'owner'::public.app_role\),false\)/);
 assert.match(s,/next_session.opening_cash-deposit_row.amount/);
 assert.match(s,/MENUNGGU_KONFIRMASI_OWNER/);
});
