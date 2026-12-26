import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postgres from 'postgres';

const require=createRequire(import.meta.url);
const runtime=resolve('node_modules/.fnb-test-tools');
const external=process.env.FNB_TEST_PORT;
const EmbeddedPostgres=external?null:(await import(pathToFileURL(require.resolve('embedded-postgres',{paths:[runtime]})).href)).default;
const directory=external?null:await mkdtemp(resolve(runtime,'fnb-orders-pg-'));
const password=external?'':randomUUID(), port=external?Number(external):55484;
const server=external?null:new EmbeddedPostgres({databaseDir:directory,port,password,user:'postgres',authMethod:'scram-sha-256',initdbFlags:['--locale=C','--encoding=UTF8'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='],onLog:()=>{}});
let sql;
try{
 if(server){await server.initialise();await server.start();}
 sql=postgres({host:'127.0.0.1',port,database:'postgres',username:process.env.FNB_TEST_USER??'postgres',password,max:1});
 await sql.unsafe(`
 create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,storage to anon,authenticated;
 create type public.app_role as enum('owner','employee');
 create type public.employee_position as enum('receptionist','supervisor','housekeeping','investor');
 create table public.user_roles(user_id uuid,role app_role);
 create table public.employees(user_id uuid,position employee_position,active boolean,name text default 'Petugas');
 create table public.finance_training_assignments(trainee_user_id uuid,status text,starts_on date default current_date,created_at timestamptz default now());
 create function public.has_role(actor uuid,wanted app_role) returns boolean language sql stable security definer set search_path=public as $$select exists(select 1 from user_roles where user_id=actor and role=wanted)$$;
 create function public.has_employee_position(actor uuid,positions employee_position[]) returns boolean language sql stable security definer set search_path=public as $$select public.has_role(actor,'employee') and exists(select 1 from employees where user_id=actor and active and position=any(positions))$$;
 create function public.finance_training_is_restricted(actor uuid) returns boolean language sql stable security definer set search_path=public as $$select coalesce((select status<>'PASSED' from finance_training_assignments where trainee_user_id=actor order by starts_on desc,created_at desc limit 1),false)$$;
 revoke all on function public.finance_training_is_restricted(uuid) from public,anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated,anon;
 `);
 await sql.unsafe(await readFile('drizzle/migrations/0042_fnb_catalog.sql','utf8'));
 await sql.unsafe(`
 create table public.rooms(id uuid primary key,room_number text,active boolean);
 create table public.guests(id uuid primary key,full_name text);
 create type public.transaction_status as enum('booking','check_in','check_out','cancelled');
 create table public.transactions(id uuid primary key,room_id uuid references public.rooms(id),guest_id uuid references public.guests(id),status public.transaction_status,started_at timestamptz,checked_out_at timestamptz,demo_archived_at timestamptz,transaction_number text);
 `);
 await sql.unsafe(await readFile('supabase/pending/20261226_fnb_internal_orders_REVIEW_ONLY.sql','utf8'));
 const actors={owner:randomUUID(),receptionist:randomUUID(),supervisor:randomUUID(),housekeeping:randomUUID(),trainee:randomUUID(),inactive:randomUUID(),investor:randomUUID(),stranger:randomUUID()};
 for(const [key,id] of Object.entries(actors)){
  if(key==='stranger')continue;
  await sql`insert into public.user_roles values(${id},${key==='owner'?'owner':'employee'})`;
  if(key!=='owner')await sql`insert into public.employees(user_id,position,active) values(${id},${['trainee','inactive'].includes(key)?'receptionist':key},${key!=='inactive'})`;
 }
 await sql`insert into public.finance_training_assignments(trainee_user_id,status) values(${actors.trainee},'ACTIVE')`;
 const as=(actor,run,role='authenticated')=>sql.begin(async tx=>{
  await tx.unsafe('set local role '+role);
  await tx`select set_config('request.jwt.claim.sub',${actor??''},true)`;
  return run(tx);
 });
 const room=randomUUID(),guest=randomUUID(),stay=randomUUID(),booking=randomUUID(),archived=randomUUID();
 await sql`insert into public.rooms values(${room},'09',true)`;
 await sql`insert into public.guests values(${guest},'Fixture')`;
 await sql`insert into public.transactions values(${stay},${room},${guest},'check_in',now(),null,null,'fixture-1'),(${booking},${room},${guest},'booking',null,null,null,'fixture-2'),(${archived},${room},${guest},'check_in',now(),null,now(),'fixture-3')`;
 const cat=await as(actors.owner,async tx=>(await tx`select public.fnb_save_category(null,null,'Makanan') as id`)[0].id);
 const item=await as(actors.owner,async tx=>(await tx`select public.fnb_save_item(null,null,${cat},'Menu fixture','',12000,'AVAILABLE',null) as id`)[0].id);
 const context=actor=>as(actor,async tx=>(await tx`select public.fnb_order_context() as data`)[0].data);
 const initial=await context(actors.receptionist);
 assert.deepEqual(initial.stays.map(s=>s.id),[stay]);
 const line={id:item,revision:initial.menu[0].revision,quantity:2,price:12000};
 const key=randomUUID();
 const create=(actor,key,stayId,lines=[line],total=24000)=>as(actor,async tx=>(await tx`select public.fnb_order_create(${key},${stayId},${room},${tx.json(lines)},'fixture',${total}) as id`)[0].id);
 for(const actor of ['housekeeping','trainee','inactive','investor','stranger']){
   await assert.rejects(()=>context(actors[actor]),/Akses ditolak/);
   await assert.rejects(()=>create(actors[actor],randomUUID(),stay),/Akses ditolak/);
 }
 await assert.rejects(()=>as(null,tx=>tx`select public.fnb_order_context()`,'anon'),/permission denied/i);
 await assert.rejects(()=>as(actors.owner,tx=>tx`select * from b25_fnb_private.orders`),/permission denied/i);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),booking),/status menginap berubah/);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),archived),/status menginap berubah/);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),stay,[{...line,price:1}],2),/Menu atau harga berubah/);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),stay,[line,line],48000),/Menu ganda/);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),stay,[line],1),/Total pesanan berubah/);
 const id=await create(actors.receptionist,key,stay);
 assert.equal(await create(actors.receptionist,key,stay),id);
 await assert.rejects(()=>create(actors.receptionist,key,stay,[{...line,quantity:3}],36000),/ID pesanan sudah digunakan/);
 const order=async()=> (await context(actors.receptionist)).orders.find(o=>o.id===id);
 const advance=(o,next,method=null,amount=null,actor=actors.supervisor)=>as(actor,tx=>tx`select public.fnb_order_advance(${o.id},${o.revision},${next},${method},${amount})`);
 const waiting=await order();assert.equal(waiting.status,'WAITING_PAYMENT');assert.equal(waiting.total,24000);assert.equal(waiting.payment_method,null);
 await assert.rejects(()=>advance(waiting,'PREPARING'),/Urutan status/);
 await assert.rejects(()=>advance(waiting,'RECEIVED','QRIS',1),/nominal pembayaran/);
 await assert.rejects(()=>advance(waiting,'RECEIVED','QRIS',24000,actors.housekeeping),/Akses ditolak/);
 await advance(waiting,'RECEIVED','QRIS',24000);
 await assert.rejects(()=>advance(waiting,'RECEIVED','QRIS',24000),/sudah berubah/);
 for(const state of ['PREPARING','READY','COMPLETE'])await advance(await order(),state);
 const done=await order();assert.equal(done.payment_method,'QRIS');assert.equal(done.status,'COMPLETE');assert.deepEqual(done.events.map(e=>e.status),['WAITING_PAYMENT','RECEIVED','PREPARING','READY','COMPLETE']);
 const other=await create(actors.receptionist,randomUUID(),stay);
 const unpaid=(await context(actors.owner)).orders.find(o=>o.id===other);
 await as(actors.owner,tx=>tx`select public.fnb_set_availability(${item},${line.revision},'SOLD_OUT')`);
 await assert.rejects(()=>advance(unpaid,'RECEIVED','CASH',24000),/Menu berubah/);
 await assert.rejects(()=>create(actors.receptionist,randomUUID(),stay),/Menu atau harga berubah/);
 await advance(unpaid,'CANCELLED');
 assert.equal((await context(actors.owner)).orders.find(o=>o.id===other).status,'CANCELLED');
 assert.equal((await sql`select count(*)::int as n from public.transactions`)[0].n,3);
 assert.equal((await sql`select status from public.transactions where id=${stay}`)[0].status,'check_in');
 console.log('PASS: internal F&B role access, active stay only, price and stock guards, exact payment, replay, kitchen sequence, cancellation, audit, no stay writes');
}finally{
 if(sql)await sql.end();
 if(server){await server.stop();await rm(directory,{recursive:true,force:true});}
}
