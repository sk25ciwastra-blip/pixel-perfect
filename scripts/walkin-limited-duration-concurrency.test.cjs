const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {Client}=require('/tmp/b25-walkin-pg/node_modules/pg');
// This suite is intentionally restricted to a throwaway CI service.
// No external URL, app credentials, or configurable production host.
const connection={host:'127.0.0.1',port:55437,user:'postgres',password:'local-fixture-only',database:'walkin_ci'};
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sql=fs.readFileSync('drizzle/migrations/0030_limited_walkin.sql','utf8');
const liveCalculator=fs.readFileSync('scripts/fixtures/walkin-live-package-calculator.sql','utf8');
const liveFinance=fs.readFileSync('scripts/fixtures/walkin-live-finance-triggers.sql','utf8');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function connect(){const c=new Client(connection);await c.connect();await c.query("set statement_timeout='15s'; set lock_timeout='10s'");return c;}
async function actor(c,n){await c.query('set role authenticated');await c.query("select set_config('test.actor',$1,false)",[uid(n)]);}
async function quote(c,room=5,session=40){return (await c.query('select public.quote_limited_walkin($1,$2,$3,2) as q',[uid(room),uid(30),uid(session)])).rows[0].q;}
async function commit(c,q,key=60,session=40,room=5){
 const payments=[{method:'Cash',amount:60000,idempotency_key:uid(key+1000)},{method:'QRIS',amount:40000,idempotency_key:uid(key+1001)}];
 return (await c.query("select public.commit_limited_walkin($1,true,'check_in',$2,$3,'Fixture','081234567890','Bandung',$4::jsonb,'weekend',null,$5,'fixture',$6,2) as r",[q.quote_id,uid(room),uid(30),JSON.stringify(payments),uid(key),uid(session)])).rows[0].r;
}
async function waitLocked(admin,c){
 for(let i=0;i<100;i++){
  const r=await admin.query('select wait_event_type from pg_stat_activity where pid=$1',[c.processID]);
  if(r.rows[0]?.wait_event_type==='Lock')return;
  await delay(30);
 }
 throw Error('Expected concurrent connection to wait on a PostgreSQL lock');
}
async function ledger(admin,room){
 const r=await admin.query("select count(distinct t.id)::int as stays,count(p.id)::int as payments,coalesce(sum(p.amount),0)::int as amount,coalesce(sum(p.commission_amount),0)::int as commission from public.transactions t left join public.payments p on p.transaction_id=t.id where t.room_id=$1 and t.status='check_in'",[uid(room)]);
 return r.rows[0];
}
test('PostgreSQL 17 concurrency, exact LIVE payment triggers, rollback and 7 percent commission', {timeout:90000},async()=>{
 const admin=await connect(),a=await connect(),b=await connect(),c=await connect();
 try{
  assert.equal((await admin.query('select current_database() as n')).rows[0].n,'walkin_ci');
  assert.equal((await admin.query("select to_regclass('public.transactions') as t")).rows[0].t,null,'fresh disposable DB required');
  await admin.query(`
 create role anon; create role authenticated;
 create schema auth; create schema reservation_offer_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create type public.transaction_status as enum ('booking','check_in','check_out','cancelled');
 create table public.rooms(id uuid primary key,active boolean not null,status text not null,room_type_id uuid not null);
 create table public.room_types(id uuid primary key,pricing_group text not null);
 create table public.packages(id uuid primary key,active boolean not null,duration_minutes integer,time_mode text,checkin_start_time time,checkin_end_time time,checkout_time time);
 create table public.package_room_type_prices(package_id uuid,pricing_group text,weekday_price numeric,weekend_price numeric);
 create table public.finance_cash_sessions(id uuid primary key,opened_by uuid,status text,opened_at timestamptz default now());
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
 alter table public.transactions add column created_at timestamptz not null default now(),add column minimum_dp_amount_snapshot numeric,add column commission_mode_snapshot text,add column commission_rate_snapshot numeric,add column commission_per_room_amount_snapshot numeric,add column commission_rounding_snapshot text;
 alter table public.payments add column charge_event_id uuid,add column commission_mode text,add column commission_rate numeric,add column commission_per_room_amount numeric,add column commission_rounding text,add column commission_recipient uuid,add column commission_amount numeric;
 create table public.finance_charge_events(id uuid primary key,commission_mode text,commission_rate numeric,commission_per_room_amount numeric,commission_rounding text,commission_recipient uuid);
 create function public.finance_training_context_matches_session(uuid,uuid) returns boolean language sql as $$select false$$;
 create function public.finance_commission_at(timestamptz) returns table(mode text,rate numeric,per_room_amount numeric,rounding_rule text) language sql as $$select 'PERCENTAGE'::text,7::numeric,0::numeric,'FLOOR_RP1000'::text$$;
 ${liveFinance}
 create trigger finance_prepare_payment_trigger before insert on public.payments for each row execute function public.finance_prepare_payment();
 create trigger payments_transaction_state_guard_trigger before insert or delete or update on public.payments for each row execute function public.guard_payment_transaction_state();
 create constraint trigger finance_booking_payment_guard_trigger after insert or update of status,price_snapshot on public.transactions deferrable initially deferred for each row execute function public.finance_booking_payment_guard();
 insert into public.room_types values('${uid(20)}','Deluxe');
 insert into public.rooms values('${uid(5)}',true,'ready','${uid(20)}');
 insert into public.packages values('${uid(30)}',true,120,'duration',null,null,null),('${uid(31)}',true,120,'duration_midnight_cap','06:00','23:59:59',null),('${uid(32)}',true,600,'fixed_window','22:00','08:00','08:00'),('${uid(33)}',true,1440,'fixed_days_checkout',null,null,'12:00');
 insert into public.package_room_type_prices values('${uid(30)}','Deluxe',90000,100000);
 insert into public.finance_cash_sessions(id,opened_by,status) values('${uid(40)}','${uid(1)}','OPEN'),('${uid(41)}','${uid(2)}','OPEN');
 insert into public.transactions(id,room_id,package_id,status,price_snapshot,scheduled_check_in,scheduled_check_out)
 values('${uid(50)}','${uid(5)}','${uid(30)}','booking',100000,now()+interval '95 minutes',now()+interval '215 minutes');`);
  const actual=async sig=>(await admin.query('select md5(pg_get_functiondef($1::regprocedure)) as hash',[sig])).rows[0].hash;
  assert.equal(await actual('public.finance_booking_payment_guard()'),'41dda505e2ac5ab69ee01ca0aa2a9c9b');
  assert.equal(await actual('public.finance_prepare_payment()'),'85ac60f724bdc70aeade63c2cff59094');
  assert.equal(await actual('public.guard_payment_transaction_state()'),'26a29ce63a506beb9864512cab599832');
  const patch=sql.replace('479b331aa696f35f025ef0ab2ccb9ed0',await actual('public.create_reservation_combined(text,uuid,uuid,text,text,text,jsonb,text,timestamptz,uuid,text,uuid,integer)')).replace('d9a3a860e7e3671263f684827e95d023',await actual('public.create_reservation(text,uuid,uuid,text,text,text,numeric,text,text,timestamptz,uuid,uuid,integer)'));
  // Exercise the exact tracked native migration in the same transaction sequence as Drizzle.
  await admin.query('begin');
  try {
    for(const statement of patch.split('--> statement-breakpoint')) if(statement.trim()) await admin.query(statement);
    await admin.query('commit');
  } catch(error){await admin.query('rollback');throw error;}
  assert.equal((await admin.query('select enabled from b25_limited_walkin.config where id')).rows[0].enabled,false);
  await admin.query('update b25_limited_walkin.config set enabled=true');
  // Additional synthetic rooms share identical package and future booking.
  for(const room of [6,7,8,9]){
   await admin.query("insert into public.rooms values($1,true,'ready',$2)",[uid(room),uid(20)]);
   await admin.query("insert into public.transactions(room_id,package_id,status,price_snapshot,scheduled_check_in,scheduled_check_out) values($1,$2,'booking',100000,now()+interval '95 minutes',now()+interval '215 minutes')",[uid(room),uid(30)]);
  }
  await actor(a,1);await actor(b,1);
  const q=await quote(a);
  await a.query('begin');
  const first=await commit(a,q);
  const retry=commit(b,q).then(value=>({value}),error=>({error}));
  await waitLocked(admin,b);
  await a.query('commit');
  const repeated=await retry;assert.ifError(repeated.error);assert.deepEqual(repeated.value,first);
  assert.deepEqual(await ledger(admin,5),{stays:1,payments:2,amount:100000,commission:7000});
  console.log('PASS concurrent identical request: one stay, two components, exact 7%');
  // Two separate operators/quotes target the same room.
  await actor(b,2);
  const qa=await quote(a,6),qb=await quote(b,6,41);
  await a.query('begin');await commit(a,qa,70,40,6);
  const rival=commit(b,qb,80,41,6).then(value=>({value}),error=>({error}));
  await waitLocked(admin,b);
  await a.query('commit');
  const rejected=await rival;assert.match(rejected.error?.message??'',/hunian aktif|tidak tersedia/);
  assert.deepEqual(await ledger(admin,6),{stays:1,payments:2,amount:100000,commission:7000});
  console.log('PASS two operators: second occupancy rejected');
  // Booking insertion blocked on room lock while shortened stay commits.
  const qc=await quote(a,7);
  await a.query('begin');await commit(a,qc,90,40,7);
  const conflict=c.query("insert into public.transactions(room_id,status,price_snapshot,scheduled_check_in,scheduled_check_out) values($1,'booking',100000,now()+interval '10 minutes',now()+interval '20 minutes')",[uid(7)]).then(value=>({value}),error=>({error}));
  await waitLocked(admin,c);await a.query('commit');
  assert.match((await conflict).error?.message??'',/Jadwal bentrok/);
  assert.deepEqual(await ledger(admin,7),{stays:1,payments:2,amount:100000,commission:7000});
  console.log('PASS concurrent Booking rejected after locked stay commits');
  // Quote is not a reservation; closing the cash session before commit
  // must roll back transaction, payment, audit and room status.
  const qd=await quote(a,8);
  await admin.query("update public.finance_cash_sessions set status='CLOSED' where id=$1",[uid(40)]);
  await assert.rejects(commit(a,qd,100,40,8),/Sesi kas aktif/);
  assert.deepEqual(await ledger(admin,8),{stays:0,payments:0,amount:0,commission:0});
  assert.equal((await admin.query('select status from public.rooms where id=$1',[uid(8)])).rows[0].status,'ready');
  assert.equal((await admin.query('select consumed_transaction_id from b25_limited_walkin.quotes where id=$1',[qd.quote_id])).rows[0].consumed_transaction_id,null);
  assert.equal((await admin.query('select count(*)::int as n from public.finance_payment_batch_idempotency where request_idempotency_key=$1',[uid(100)])).rows[0].n,0);
  console.log('PASS closed cash session rolls back all writes');
  // Pricing update commits while a consented request is waiting on the room lock.
  await admin.query("update public.finance_cash_sessions set status='OPEN' where id=$1",[uid(40)]);
  const priceQuote=await quote(a,9);
  await c.query('begin');
  await c.query('select id from public.rooms where id=$1 for update',[uid(9)]);
  await c.query('update public.package_room_type_prices set weekend_price=110000 where package_id=$1',[uid(30)]);
  const changedPrice=commit(a,priceQuote,120,40,9).then(value=>({value}),error=>({error}));
  await waitLocked(admin,a);
  await c.query('commit');
  assert.match((await changedPrice).error?.message??'',/Jadwal atau harga berubah/);
  assert.deepEqual(await ledger(admin,9),{stays:0,payments:0,amount:0,commission:0});
  assert.equal((await admin.query('select status from public.rooms where id=$1',[uid(9)])).rows[0].status,'ready');
  assert.equal((await admin.query('select consumed_transaction_id from b25_limited_walkin.quotes where id=$1',[priceQuote.quote_id])).rows[0].consumed_transaction_id,null);
  assert.equal((await admin.query('select count(*)::int as n from public.finance_payment_batch_idempotency where request_idempotency_key=$1',[uid(120)])).rows[0].n,0);
  await admin.query('update public.package_room_type_prices set weekend_price=100000 where package_id=$1',[uid(30)]);
  console.log('PASS price change while waiting on room lock: no stale consent or payment');
  // Explicit synthetic failure on the second component, after first insert.
  const qe=await quote(a,8);
  await admin.query("create function public.test_second_payment_failure() returns trigger language plpgsql as $$begin if new.method='QRIS' then raise exception 'Injected second component failure'; end if; return new; end$$; create trigger zz_test_second_payment_failure before insert on public.payments for each row execute function public.test_second_payment_failure()");
  await assert.rejects(commit(a,qe,110,40,8),/Injected second component failure/);
  assert.deepEqual(await ledger(admin,8),{stays:0,payments:0,amount:0,commission:0});
  assert.equal((await admin.query('select status from public.rooms where id=$1',[uid(8)])).rows[0].status,'ready');
  assert.equal((await admin.query('select count(*)::int as n from public.finance_payment_batch_idempotency where request_idempotency_key=$1',[uid(110)])).rows[0].n,0);
  console.log('PASS second-component failure rolls back first payment and stay');
 }finally{
  await Promise.allSettled([a.query('rollback'),b.query('rollback'),c.query('rollback')]);
  await Promise.allSettled([a.end(),b.end(),c.end(),admin.end()]);
 }
});
