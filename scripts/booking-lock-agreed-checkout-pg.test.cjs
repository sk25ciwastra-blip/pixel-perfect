const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('/tmp/BTRD25-pdf-db-test/node_modules/@electric-sql/pglite');
const read=p=>fs.readFileSync(p,'utf8');
const patch=read('supabase/pending/20261218_booking_lock_agreed_checkout.sql');
const ddl=read('supabase/pending/20261203_booking_actual_duration_p12_p24.sql').match(/CREATE OR REPLACE FUNCTION public\.check_in_booking\(_transaction_id uuid\)[\s\S]*?\$function\$;/)[0];
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
test('deployed fingerprint patch preserves agreed Booking deadline, authorization, payments, expiry and overlap',async()=>{
 const db=new PGlite();
 try {
  await db.exec(read('scripts/booking-dashboard-p24-fixture.sql'));
  await db.exec(read('supabase/migrations/20261003000002_package_time_engine.sql'));
  // The historical fixture declares a differently named argument on its stub.
  await db.exec('DROP FUNCTION public.check_in_booking(uuid);');
  await db.exec(ddl);
  await db.exec('REVOKE ALL ON FUNCTION public.check_in_booking(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.check_in_booking(uuid) TO authenticated;');
  const before=(await db.query("select md5(prosrc) hash,proacl::text acl from pg_proc where oid='public.check_in_booking(uuid)'::regprocedure")).rows[0];
  assert.equal(before.hash,'a869ffdcfc3057bfb75c3a3c5f18d101');
  await db.exec(patch);
  const after=(await db.query("select md5(prosrc) hash,proacl::text acl,pg_get_functiondef(oid) def from pg_proc where oid='public.check_in_booking(uuid)'::regprocedure")).rows[0];
  assert.equal(after.hash,'a4bee780c2c4a63f2811fafb5c22f9a3');
  assert.equal(after.acl,before.acl);
  await db.exec(patch); // idempotent on the verified new version
  await db.exec(read('supabase/pending/20261229_booking_early_duration_REVIEW_ONLY.sql'));
  const fixed=(await db.query("select proacl::text acl,pg_get_functiondef(oid) def from pg_proc where oid='public.check_in_booking(uuid)'::regprocedure")).rows[0];
  assert.equal(fixed.acl,after.acl);
  assert.match(fixed.def,/WHEN selected_package.time_mode = 'duration' THEN LEAST\(t.ends_at, selected_transaction.scheduled_check_out\)/);
  // Substitute only clock on this disposable database, after verifying exact deployed function.
  await db.exec(fixed.def.replace('server_now timestamptz := now();',"server_now timestamptz := current_setting('test.booking_clock')::timestamptz;"));
  const seed=async ({n,mode='duration',mins=720,ci='2026-12-17 18:30+07',co='2026-12-18 06:30+07',actual='2026-12-17 20:09:54+07',payment=160000,windowStart=null,windowEnd=null,checkout=null})=>{
   const room=uuid(100+n),pkg=uuid(200+n),tx=uuid(300+n);
   await db.query('INSERT INTO public.rooms VALUES ($1,true,\'ready\')',[room]);
   await db.query('INSERT INTO public.packages VALUES ($1,$2,true,$3,$4,$5,$6,$7)',[pkg,'Fixture package '+n,mode,mins,windowStart,windowEnd,checkout]);
   await db.query("INSERT INTO public.transactions VALUES ($1,$2,$3,$4,$5,'booking',160000,'weekday',$6,$7,NULL,NULL)",[tx,'FIXTURE-'+n,uuid(400+n),room,pkg,ci,co]);
   await db.query('INSERT INTO public.payments VALUES ($1,$2)',[tx,payment]);
   await db.query("select set_config('test.booking_clock',$1,false)",[actual]);
   return {tx,room,pkg,co,actual};
  };
  const check=async (s,expected=s.co)=>{
   await db.query('SELECT public.check_in_booking($1::uuid)',[s.tx]);
   const t=(await db.query('SELECT * FROM public.transactions WHERE id=$1',[s.tx])).rows[0];
   assert.equal(t.status,'check_in');
   assert.equal(Date.parse(t.started_at),Date.parse(s.actual));
   assert.equal(Date.parse(t.ends_at),Date.parse(expected));
   assert.equal(Date.parse(t.scheduled_check_out),Date.parse(s.co));
   assert.equal((await db.query('SELECT count(*)::int n FROM payments WHERE transaction_id=$1',[s.tx])).rows[0].n,1);
  };
  await check(await seed({n:1})); // Exact Owner P12 regression
  await check(await seed({n:2,mins:1440,co:'2026-12-18 18:30+07'}));
  for(const [n,mins,co] of [[3,120,'2026-12-17 20:30+07'],[4,240,'2026-12-17 22:30+07'],[5,360,'2026-12-18 00:00+07']])
   await check(await seed({n,mode:'duration_midnight_cap',mins,co,windowStart:'06:00',windowEnd:'23:59'}));
  await check(await seed({n:6,mode:'fixed_window',mins:600,ci:'2026-12-17 22:00+07',co:'2026-12-18 08:00+07',actual:'2026-12-17 23:00+07',windowStart:'22:00',windowEnd:'04:00',checkout:'08:00'}));
  await check(await seed({n:7,mode:'fixed_days_checkout',mins:10080,ci:'2026-12-17 13:00+07',co:'2026-12-24 12:00+07',actual:'2026-12-18 15:00+07',checkout:'12:00'}));
  await check(await seed({n:12,mins:1440,ci:'2026-12-29 16:00+07',co:'2026-12-30 16:00+07',actual:'2026-12-29 14:05:57+07'}),'2026-12-30 14:05:57+07');
  await check(await seed({n:13,mins:720,ci:'2026-12-29 16:00+07',co:'2026-12-30 04:00+07',actual:'2026-12-29 14:05:57+07'}),'2026-12-30 02:05:57+07');
  await check(await seed({n:14,mins:1440,ci:'2026-12-29 16:00+07',co:'2026-12-30 16:00+07',actual:'2026-12-29 16:00+07'}));
  const expired=await seed({n:8,actual:'2026-12-18 06:30+07'});
  await assert.rejects(db.query('SELECT public.check_in_booking($1::uuid)',[expired.tx]),/kedaluwarsa/);
  const unpaid=await seed({n:9,payment:80000});
  await assert.rejects(db.query('SELECT public.check_in_booking($1::uuid)',[unpaid.tx]),/dilunasi/);
  const overlap=await seed({n:10});
  await db.query("INSERT INTO public.transactions VALUES ($1,'FIXTURE-NEXT',$2,$3,$4,'booking',160000,'weekday',$5,$6,NULL,NULL)",[uuid(990),uuid(991),overlap.room,overlap.pkg,'2026-12-18 06:00+07','2026-12-18 18:00+07']);
  await assert.rejects(db.query('SELECT public.check_in_booking($1::uuid)',[overlap.tx]),/bentrok/);
  const denied=await seed({n:11});
  await db.exec("CREATE OR REPLACE FUNCTION public.finance_is_booking_operator(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT false'");
  await assert.rejects(db.query('SELECT public.check_in_booking($1::uuid)',[denied.tx]),/Akses ditolak/);
  for(const s of [expired,unpaid,overlap,denied]){
   assert.equal((await db.query('SELECT status FROM transactions WHERE id=$1',[s.tx])).rows[0].status,'booking');
   assert.equal((await db.query('SELECT status FROM rooms WHERE id=$1',[s.room])).rows[0].status,'ready');
  }
  // Walk-in package engine remains unmodified.
  const result=(await db.query("select ends_at from public.calculate_package_stay_times($1::uuid,$2::timestamptz)",[overlap.pkg,'2026-12-17 20:09:54+07'])).rows[0];
  assert.equal(Date.parse(result.ends_at),Date.parse('2026-12-18 08:09:54+07'));
 } finally {await db.close();}
});
