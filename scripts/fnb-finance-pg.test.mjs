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
const password=external?'':randomUUID(), port=external?Number(external):55485;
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
 await sql.unsafe(await readFile('supabase/pending/20261226_fnb_guest_ordering_REVIEW_ONLY.sql','utf8'));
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
 const recep=fn=>as(actors.receptionist,fn),owner=fn=>as(actors.owner,fn);
 const ctx=async()=> (await recep(tx=>tx`select public.fnb_order_context() as d`))[0].d;
 const line={id:item,revision:(await ctx()).menu[0].revision,quantity:2,price:12000};
 const create=async()=> (await recep(tx=>tx`select public.fnb_order_create(${randomUUID()},${stay},${room},${tx.json([line])},'fixture',24000) as id`))[0].id;
 const day=(await sql`select (now() at time zone 'Asia/Jakarta')::date::text as d`)[0].d;
 const order=async(id)=>(await ctx()).orders.find(o=>o.id===id);
 const pay=async(id,method)=>{const o=await order(id);return recep(tx=>tx`select public.fnb_order_advance(${id},${o.revision},'RECEIVED',${method},24000)`);};
 const old=await create();await pay(old,'QRIS');
 await sql.begin(async tx=>tx.unsafe(await readFile('supabase/pending/20261226_fnb_finance_receipts_REVIEW_ONLY.sql','utf8')));
 const report=async()=> (await recep(tx=>tx`select public.fnb_finance_day(${day}::date) as d`))[0].d;
 const id=await create(),unpaid=await create();
 assert.equal((await report()).sales.length,1);assert.equal((await report()).sales[0].method,'QRIS');
 const before=await order(id);await pay(id,'CASH');
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_order_advance(${id},${before.revision},'RECEIVED','CASH',24000)`));
 const o=await order(id);await recep(tx=>tx`select public.fnb_order_advance(${id},${o.revision},'PREPARING',null,null)`);
 let r=await report();assert.equal(r.sales.length,2);assert.equal(r.sales.find(s=>s.order_id===id).number,'BTRDFNB-000002');assert.equal(r.sales.find(s=>s.order_id===id).total,24000);
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_receipt_data(${unpaid})`),/belum tercatat/);
 const b=(await owner(tx=>tx`select public.fnb_bank_add('Bank fixture','123456789') as id`))[0].id;
 assert.equal((await report()).banks[0].number,'••••6789');
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_bank_add('A','123')`),/Akses ditolak/);
 const key=randomUUID();
 const add=async()=> (await recep(tx=>tx`select public.fnb_expense_add(${key},'Bahan',5000,'CASH',null) as id`))[0].id;
 const e=await add();assert.equal(await add(),e);
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_expense_add(${key},'Bahan',6000,'CASH',null)`),/sudah digunakan/);
 await recep(tx=>tx`select public.fnb_expense_add(${randomUUID()},'Bahan transfer',3000,'TRANSFER',${b})`);
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_expense_reverse(${e},'Koreksi')`),/Akses ditolak/);
 await owner(tx=>tx`select public.fnb_expense_reverse(${e},'Koreksi')`);await owner(tx=>tx`select public.fnb_expense_reverse(${e},'Koreksi')`);
 r=await report();assert.equal(r.expenses.length,2);assert.equal(r.reversals.length,1);assert.equal(r.reversals[0].amount,5000);
 await owner(tx=>tx`select public.fnb_bank_active(${b},false)`);
 await assert.rejects(()=>recep(tx=>tx`select public.fnb_expense_add(${randomUUID()},'X',100,'TRANSFER',${b})`),/tidak aktif/);
 const terminal='A'.repeat(43)+'=',request=randomUUID();
 const print=async(kind,k)=> (await recep(tx=>tx`select public.fnb_prepare_receipt(${id},${kind},${k},${terminal}) as d`))[0].d;
 const p=await print('PAYMENT',request);assert.equal(p.print_no,1);assert.equal((await print('PAYMENT',request)).print_no,1);
 await assert.rejects(()=>print('KITCHEN',request),/sudah digunakan/);
 const kitchen=await print('KITCHEN',randomUUID());assert.equal(kitchen.print_no,1);assert.notEqual(p.id,p.kitchen_receipt_id);
 assert.equal((await print('PAYMENT',randomUUID())).print_no,2);
 for(const actor of [actors.housekeeping,actors.trainee,actors.inactive,actors.investor,actors.stranger])await assert.rejects(()=>as(actor,tx=>tx`select public.fnb_finance_day(${day}::date)`),/Akses ditolak/);
 await assert.rejects(()=>as(null,tx=>tx`select public.fnb_finance_day(${day}::date)`,'anon'),/permission denied/i);
 await assert.rejects(()=>recep(tx=>tx`select * from b25_fnb_private.sales`),/permission denied/i);
 assert.equal((await sql`select count(*)::int n from public.transactions`)[0].n,3);
 await sql`update b25_fnb_private.sales set paid_at='2026-12-25 16:59:59+00' where order_id=${id}`;
 assert.ok((await recep(tx=>tx`select public.fnb_finance_day('2026-12-25') as d`))[0].d.sales.some(s=>s.order_id===id));
 await sql`update b25_fnb_private.sales set paid_at='2026-12-25 17:00:00+00' where order_id=${id}`;
 assert.ok((await recep(tx=>tx`select public.fnb_finance_day('2026-12-26') as d`))[0].d.sales.some(s=>s.order_id===id));
 console.log('PASS: paid backfill, new payment once, unpaid excluded, independent ledger, WIB midnight, role restrictions, idempotent expenses/reversal, bank masking, separate print streams');
}finally{
 if(sql)await sql.end();
 if(server){await server.stop();await rm(directory,{recursive:true,force:true});}
}
