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

import {limitedRecoveryKey,readLimitedRecovery,rememberLimitedRecovery,clearLimitedRecovery} from '../src/lib/limited-walkin-recovery';
test('recovery survives remount without storing guest data and refuses overwrite',()=>{
 const m=new Map<string,string>();const store={getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v)},removeItem:(k:string)=>{m.delete(k)}};
 const actor='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
 const r={quoteId:'00000000-0000-4000-8000-000000000003',requestKey:'00000000-0000-4000-8000-000000000004'};
 rememberLimitedRecovery(store,actor,r);expect(readLimitedRecovery(store,actor)).toEqual(r);
 expect(readLimitedRecovery(store,other)).toBeNull();
 expect(Object.keys(JSON.parse(m.get(limitedRecoveryKey(actor))!)).sort()).toEqual(['quoteId','requestKey']);
 expect(()=>rememberLimitedRecovery(store,actor,{...r,requestKey:other})).toThrow();
 clearLimitedRecovery(store,actor,{...r,requestKey:other});expect(readLimitedRecovery(store,actor)).toEqual(r);
 clearLimitedRecovery(store,actor,r);expect(readLimitedRecovery(store,actor)).toBeNull();
});
test('server reconciliation shares quote row lock; only definitive outcomes clear marker',()=>{
 expect(sql).toContain('where id=_quote_id and actor=auth.uid() for update');
 expect(sql).toContain("jsonb_build_object('status','EXPIRED_NOT_COMMITTED')");
 const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
 expect(form.indexOf('rememberLimitedRecovery(window.localStorage')).toBeLessThan(form.indexOf("rpc('commit_limited_walkin'"));
 expect(form).toContain("rpc('reconcile_limited_walkin'");
 expect(form).toContain("r.data?.status==='EXPIRED_NOT_COMMITTED'");
});

test('installation pins financial function hashes and enabled trigger shape before feature DDL',()=>{
 for(const hash of ['85ac60f724bdc70aeade63c2cff59094','41dda505e2ac5ab69ee01ca0aa2a9c9b','26a29ce63a506beb9864512cab599832'])expect(sql).toContain(hash);
 expect(sql.indexOf('LIVE finance trigger contract drift')).toBeLessThan(sql.indexOf('create schema b25_limited_walkin'));
 expect(sql).toContain("t.tgenabled='O'");
 expect(sql).toContain('t.tgdeferrable and t.tginitdeferred');
});
