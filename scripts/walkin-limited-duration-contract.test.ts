import {test,expect} from 'bun:test';
import {readFileSync} from 'node:fs';
const sql=readFileSync('supabase/pending/walkin_limited_duration_REVIEW_ONLY.sql','utf8');
test('new RPC uses opt-in, explicit consent, private audit and existing financial insert path',()=>{
 expect(sql).toContain('values(true,false)');
 expect(sql).toContain('_consent IS DISTINCT FROM true');
 expect(sql).toContain('q.actor IS DISTINCT FROM auth.uid()');
 expect(sql).toContain('current_booking.deadline IS DISTINCT FROM q.deadline');
 expect(sql).toContain('actual_ends_at := q.deadline');
 expect(sql.indexOf('actual_ends_at := q.deadline')).toBeLessThan(sql.indexOf('INSERT INTO public.transactions('));
 expect(sql).toContain('INSERT INTO public.payments(');
 expect(sql).toContain('consumed_transaction_id=selected_transaction');
 expect(sql).toContain('finance_training_is_restricted(auth.uid())');
 expect(sql).not.toContain('CREATE OR REPLACE FUNCTION public.create_reservation');
 expect(sql).not.toContain('set enabled=true');
});

test('form gate remains strict until server readiness and explicitly separates limited commit',()=>{
 const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
 expect(form).toContain("rpc('limited_walkin_ready')");
 expect(form).toContain("rpc('quote_limited_walkin'");
 expect(form).toContain("rpc('commit_limited_walkin',limitedPayload.current)");
 expect(form).toContain('setLimitedUncertain(true)');
 expect(form).toContain('canCancel={!limitedUncertain}');
 expect(form).toContain('limitedPayload.current=null;setLimitedQuote(null)');
 const popup=readFileSync('src/components/check-in-berhasil.tsx','utf8');
 expect(popup).toContain('booking ? t?.scheduled_check_out : t?.ends_at');
});

test('schedule guard preserves adjusted active stays on other schedule changes even after disable',()=>{
 expect(sql).toContain('create trigger b25_limited_walkin_schedule_guard');
 expect(sql).toContain('join b25_limited_walkin.quotes q on q.consumed_transaction_id=t.id');
 expect(sql).toContain('new_start<t.ends_at and t.started_at<new_end');
 expect(sql).toContain('own_limited and new.status=\'check_in\'');
});
