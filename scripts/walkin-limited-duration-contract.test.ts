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
