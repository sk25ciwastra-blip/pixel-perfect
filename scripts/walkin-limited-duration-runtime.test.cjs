const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {PGlite}=require(path.join(os.tmpdir(),'b25-walkin-db-test/node_modules/@electric-sql/pglite'));
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sql=fs.readFileSync('drizzle/migrations/0030_limited_walkin.sql','utf8');
const rollback=fs.readFileSync('supabase/rollback/walkin_limited_duration_REVIEW_ONLY_rollback.sql','utf8');
const liveCalculator=fs.readFileSync('scripts/fixtures/walkin-live-package-calculator.sql','utf8');
test('isolated quote, consent, payment, audit, retry, role and schedule guards',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; create schema reservation_offer_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create type public.transaction_status as enum ('booking','check_in','check_out','cancelled');
 create table public.rooms(id uuid primary key,active boolean not null,status text not null,room_type_id uuid not null);
 create table public.room_types(id uuid primary key,pricing_group text not null);
 create table public.packages(id uuid primary key,active boolean not null,duration_minutes integer,time_mode text,checkin_start_time time,checkin_end_time time,checkout_time time);
 create table public.package_room_type_prices(package_id uuid,pricing_group text,weekday_price numeric,weekend_price numeric);
 create table public.finance_cash_sessions(id uuid primary key,opened_by uuid,status text);
 create table public.finance_settings(id boolean primary key,minimum_dp_mode text,minimum_dp_value numeric);
 create table public.transactions(id uuid primary key default gen_random_uuid(),transaction_number text default gen_random_uuid()::text,guest_id uuid,room_id uuid,package_id uuid,status public.transaction_status,created_by uuid,price_snapshot numeric,guest_count integer,extra_guest_count integer,extra_guest_unit_price numeric,extra_guest_charge numeric,day_mode text,scheduled_check_in timestamptz,scheduled_check_out timestamptz,started_at timestamptz,ends_at timestamptz);
 create table public.payments(id uuid primary key default gen_random_uuid(),transaction_id uuid,amount numeric,method text,kind text,recorded_by uuid,idempotency_key uuid unique,cash_session_id uuid);
 create table public.finance_payment_batch_idempotency(request_idempotency_key uuid primary key,operation text,request_fingerprint text,created_by uuid,transaction_id uuid,transaction_number text,payment_ids jsonb);
 create function public.finance_training_is_restricted(uuid) returns boolean language sql as $$select $1='${uid(3)}'::uuid$$;
 create function public.finance_is_booking_operator(uuid) returns boolean language sql as $$select $1 in ('${uid(1)}'::uuid,'${uid(2)}'::uuid,'${uid(3)}'::uuid)$$;
 create function public.finance_is_owner_or_supervisor(uuid) returns boolean language sql as $$select false$$;
 create function public.get_operational_day_mode(date) returns text language sql as $$select 'weekend'::text$$;
 ${liveCalculator}
 create function public.calculate_scheduled_booking_times(uuid,timestamptz) returns table(scheduled_check_in timestamptz,scheduled_check_out timestamptz) language sql as $$select $2,$2+interval '2 hours'$$;
 create function reservation_offer_private.resolve_guest(text,text,text) returns uuid language sql as $$select '${uid(99)}'::uuid$$;
 create function public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer) returns jsonb language sql as $$select '{}'::jsonb$$;
 create function public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer) returns text language sql as $$select 'fixture'::text$$;
 insert into public.room_types values('${uid(20)}','Deluxe');
 insert into public.rooms values('${uid(5)}',true,'ready','${uid(20)}');
 insert into public.packages values('${uid(30)}',true,120,'duration',null,null,null),('${uid(31)}',true,120,'duration_midnight_cap','06:00','23:59:59',null),('${uid(32)}',true,600,'fixed_window','22:00','08:00','08:00'),('${uid(33)}',true,1440,'fixed_days_checkout',null,null,'12:00');
 insert into public.package_room_type_prices values('${uid(30)}','Deluxe',90000,100000);
 insert into public.finance_cash_sessions values('${uid(40)}','${uid(1)}','OPEN');
 insert into public.transactions(id,room_id,package_id,status,scheduled_check_in,scheduled_check_out)
 values('${uid(50)}','${uid(5)}','${uid(30)}','booking',now()+interval '95 minutes',now()+interval '215 minutes');
 `);
 const actual=async sig=>(await db.query('select md5(pg_get_functiondef($1::regprocedure)) as hash',[sig])).rows[0].hash;
 let patch=sql.replace('479b331aa696f35f025ef0ab2ccb9ed0',await actual('public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer)')).replace('d9a3a860e7e3671263f684827e95d023',await actual('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)'));
 const calculate=async(id,start)=>(await db.query('select ends_at from public.calculate_package_stay_times($1,$2::timestamptz)',[uid(id),start])).rows[0].ends_at;
 assert.equal(new Date(await calculate(31,'2026-12-13T08:25:00+07:00')).toISOString(),'2026-12-13T03:25:00.000Z');
 assert.equal(new Date(await calculate(31,'2026-12-13T23:15:00+07:00')).toISOString(),'2026-12-13T17:00:00.000Z');
 assert.equal(new Date(await calculate(32,'2026-12-13T22:00:00+07:00')).toISOString(),'2026-12-14T01:00:00.000Z');
 assert.equal(new Date(await calculate(33,'2026-12-13T13:00:00+07:00')).toISOString(),'2026-12-14T05:00:00.000Z');
 await assert.rejects(calculate(31,'2026-12-13T05:59:59+07:00'),/di luar jam/);
 assert.equal(await actual('public.calculate_package_stay_times(uuid,timestamptz)'),'5efe0ad2040594109bd01077983768c2');
 const install=async()=>{
   await db.exec('begin');
   try {
     for(const statement of patch.split('--> statement-breakpoint')) if(statement.trim()) await db.exec(statement);
     await db.exec('commit');
   } catch(error){await db.exec('rollback');throw error;}
 };
 await install();
 await db.exec(rollback); await install();
 const actor=async n=>db.query("select set_config('test.actor',$1,false)",[uid(n)]);
 const quote=async()=>(await db.query('select public.quote_limited_walkin($1,$2,$3,2) as q',[uid(5),uid(30),uid(40)])).rows[0].q;
 const reconcile=async(q,key=60)=>(await db.query('select public.reconcile_limited_walkin($1,$2) as r',[q.quote_id,uid(key)])).rows[0].r;
 const ready=async()=>(await db.query('select public.limited_walkin_ready() as r')).rows[0].r;
 const commit=async(q,consent=true,key=60,amount=100000)=>{
   const payments=[{method:'Cash',amount:amount-40000,idempotency_key:uid(key+100)},{method:'QRIS',amount:40000,idempotency_key:uid(key+101)}];
   return (await db.query("select public.commit_limited_walkin($1,$2,'check_in',$3,$4,'Fixture','081234567890','Bandung',$5::jsonb,'weekend',null,$6,'fixture',$7,2) as result",[q.quote_id,consent,uid(5),uid(30),JSON.stringify(payments),uid(key),uid(40)])).rows[0].result;
 };
 await db.exec('set role authenticated'); await actor(1); assert.equal(await ready(),false); await assert.rejects(quote(),/belum aktif/);
 await db.exec('reset role; update b25_limited_walkin.config set enabled=true; set role authenticated');
 await actor(3); assert.equal(await ready(),false); await assert.rejects(quote());
 await actor(1);assert.equal(await ready(),true);
 const stale=await quote();
 await db.exec("reset role; update public.transactions set scheduled_check_in=scheduled_check_in+interval '1 minute' where id='"+uid(50)+"'; set role authenticated");
 await assert.rejects(commit(stale),/Jadwal atau harga berubah/);
 const expired=await quote();
 assert.equal((await reconcile(expired,80)).status,'PENDING');
 await db.exec("reset role; update b25_limited_walkin.quotes set expires_at=now()-interval '1 second' where id='"+expired.quote_id+"'; set role authenticated");
 assert.equal((await reconcile(expired,80)).status,'EXPIRED_NOT_COMMITTED');
 await assert.rejects(commit(expired,true,80),/kedaluwarsa/);
 const priceQuote=await quote();
 await db.exec("reset role; update public.package_room_type_prices set weekend_price=110000; set role authenticated");
 await assert.rejects(commit(priceQuote,true,85),/melebihi tagihan|dibayar lunas|Jadwal atau harga berubah/);
 await db.exec("reset role; update public.package_room_type_prices set weekend_price=100000; set role authenticated");
 const q=await quote(); await assert.rejects(commit(q,false),/Persetujuan/);
 await actor(2); await assert.rejects(commit(q),/Penawaran durasi/); await assert.rejects(reconcile(q),/Penawaran tidak ditemukan/);
 await actor(1); await assert.rejects(commit(q,true,61,99999),/dibayar lunas/);
 const result=await commit(q);assert.equal(result.payment_ids.length,2);assert.deepEqual(await commit(q),result);
 assert.deepEqual(await reconcile(q),{status:'COMMITTED',transaction_number:result.transaction_number});
 await assert.rejects(reconcile(q,70),/Permintaan tidak cocok/);
 await assert.rejects(commit(q,true,70),/Penawaran durasi/);
 await assert.rejects(db.query('select * from b25_limited_walkin.quotes'),/permission denied/);
 await db.exec('reset role');
 const tr=(await db.query('select * from public.transactions where id=$1',[result.transaction_id])).rows[0];
 assert.equal(new Date(tr.ends_at).toISOString(),new Date(q.deadline).toISOString());assert.equal(Number(tr.price_snapshot),100000);
 assert.equal(Number((await db.query('select sum(amount) as total from public.payments')).rows[0].total),100000);
 const audit=(await db.query('select * from b25_limited_walkin.quotes where consumed_transaction_id=$1',[result.transaction_id])).rows[0];assert.ok(audit.consent_at);assert.equal(audit.actor,uid(1));
 await assert.rejects(db.query("update public.transactions set ends_at=ends_at+interval '1 minute' where id=$1",[result.transaction_id]),/Perubahan hunian bentrok/);
 await db.exec('update b25_limited_walkin.config set enabled=false');
 await assert.rejects(db.query("insert into public.transactions(room_id,status,scheduled_check_in,scheduled_check_out) values($1,'booking',now()+interval '10 minutes',now()+interval '20 minutes')",[uid(5)]),/Jadwal bentrok/);
 await db.exec('set role authenticated'); await actor(1);assert.deepEqual(await commit(q),result);await db.exec('reset role');
 await assert.rejects(db.exec(rollback),/Audit has operational records/);await db.exec('rollback');
 }finally{await db.close();}
});
