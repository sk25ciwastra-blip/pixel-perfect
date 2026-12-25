import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
const form=readFileSync('src/components/formulir-pemesanan.tsx','utf8');
const sql=readFileSync('supabase/pending/20261226_direct_paid_reservation.sql','utf8');

test('new paid reservation uses one form and readiness-gated atomic RPC',()=>{
  expect(form).toContain("supabase.rpc('direct_paid_reservation_ready')");
  expect(form).toContain("error.code !== 'PGRST202'");
  expect(form).toContain("const mode = isDirect ? 'booking' : requestedMode");
  expect(form).toContain("supabase.rpc('create_direct_paid_reservation', payload)");
  expect(form).toContain("await submitDirect(directRequest.current.payload)");
  expect(form).toContain("!isOffer && !isDirect && !saving && <BookingQuote");
  expect(form).toContain("paymentTotal === total ? 'LUNAS' : 'DP'");
  expect(form).toContain("setSavedNumber(result.transaction_number)");
  // Preserve old offers but new submissions never create one.
  expect(form).toContain("supabase.rpc('create_reservation_offer_with_request'");
  const direct=form.slice(form.indexOf('    if (isDirect) {\n      const canonical'),form.indexOf('    const requestFingerprint'));
  expect(direct).not.toContain('create_reservation_offer');
  expect(direct).not.toContain('transition_reservation_offer');
  expect(direct).not.toContain('window.open');
});
test('uncertain response replays frozen request before availability validation',()=>{
  expect(form).toContain('directRequest.current = {key, payload: {...payload, _id: crypto.randomUUID()}}');
  expect(form).toContain('if (directUncertain && directRequest.current) return');
  expect(form).toContain('void submitDirect(directRequest.current.payload)');
});
test('SQL delegates official writers, verifies real terms and does not modify payment mechanisms',()=>{
  expect(sql).toContain('public.create_reservation(');
  expect(sql).toContain('public.create_reservation_combined(');
  expect(sql).toContain('booking_quote_private.schedule(');
  expect(sql).toContain('public.finance_is_booking_operator(auth.uid())');
  expect(sql).toContain('txn.price_snapshot is distinct from _total');
  expect(sql).not.toMatch(/\b(insert into|update|delete from)\s+public\.(payments|transactions|reservation_offers)\b/i);
  expect(sql).toContain('prior.actor is distinct from auth.uid()');
  expect(sql).toContain('prior.fingerprint is distinct from fingerprint');
});

// The backend activation must preserve the reviewed migration byte-for-byte.
test('registered 0041 matches the reviewed SQL and generated RPC contract',()=>{
  const active=readFileSync('drizzle/migrations/0041_direct_paid_reservation.sql','utf8');
  expect(active).toBe(sql);
  const journal=JSON.parse(readFileSync('drizzle/migrations/meta/_journal.json','utf8'));
  expect(journal.entries.filter((entry:{idx:number;tag:string})=>entry.idx===41 && entry.tag==='0041_direct_paid_reservation')).toHaveLength(1);
  const types=readFileSync('src/integrations/supabase/types.ts','utf8');
  expect(types).toContain('direct_paid_reservation_ready:');
  expect(types).toContain('create_direct_paid_reservation:');
});
