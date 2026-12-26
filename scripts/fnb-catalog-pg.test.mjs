import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postgres from 'postgres';

const require=createRequire(import.meta.url);
const runtime=resolve('node_modules/.fnb-test-tools');
const {default:EmbeddedPostgres}=await import(pathToFileURL(require.resolve('embedded-postgres',{paths:[runtime]})).href);
const directory=await mkdtemp(resolve(runtime,'fnb-pg-'));
const password=randomUUID(), port=55483;
const server=new EmbeddedPostgres({databaseDir:directory,port,password,user:'postgres',authMethod:'scram-sha-256',initdbFlags:['--locale=C','--encoding=UTF8'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='],onLog:()=>{}});
let sql;
try{
 await server.initialise();await server.start();
 sql=postgres({host:'127.0.0.1',port,database:'postgres',username:'postgres',password,max:1});
 await sql.unsafe(`
 create role anon; create role authenticated; create schema auth; create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth,storage to anon,authenticated;
 create type public.app_role as enum('owner','employee');
 create type public.employee_position as enum('receptionist','supervisor','housekeeping','investor');
 create table public.user_roles(user_id uuid,role app_role);
 create table public.employees(user_id uuid,position employee_position,active boolean);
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
 await sql.unsafe(await readFile('supabase/pending/20261226_fnb_catalog_REVIEW_ONLY.sql','utf8'));
 const actors={owner:randomUUID(),receptionist:randomUUID(),supervisor:randomUUID(),housekeeping:randomUUID(),trainee:randomUUID(),inactive:randomUUID(),investor:randomUUID(),stranger:randomUUID()};
 for(const [key,id] of Object.entries(actors)){
  if(key==='stranger')continue;
  await sql`insert into public.user_roles values(${id},${key==='owner'?'owner':'employee'})`;
  if(key!=='owner')await sql`insert into public.employees values(${id},${['trainee','inactive'].includes(key)?'receptionist':key},${key!=='inactive'})`;
 }
 await sql`insert into public.finance_training_assignments(trainee_user_id,status) values(${actors.trainee},'ACTIVE')`;
 const as=(actor,run,role='authenticated')=>sql.begin(async tx=>{
  await tx.unsafe('set local role '+role);
  await tx`select set_config('request.jwt.claim.sub',${actor??''},true)`;
  return run(tx);
 });
 const get=actor=>as(actor,async tx=>(await tx`select public.fnb_catalog_list() as c`)[0].c);
 assert.equal(await get(actors.stranger),null);
 assert.equal(await get(actors.inactive),null);
 assert.equal(await get(actors.investor),null);
 await assert.rejects(()=>as(null,tx=>tx`select public.fnb_catalog_list()`,'anon'),/permission denied/i);
 const cat=await as(actors.owner,async tx=>(await tx`select public.fnb_save_category(null,null,'Makanan') as id`)[0].id);
 const photo=randomUUID()+'.jpg';
 await as(actors.owner,tx=>tx`insert into storage.objects(bucket_id,name) values('fnb-menu-photos',${photo})`);
 const item=await as(actors.owner,async tx=>(await tx`select public.fnb_save_item(null,null,${cat},'Nasi Goreng','',20000,'AVAILABLE',${photo}) as id`)[0].id);
 let c=await get(actors.owner);assert.equal(c.items[0].price,20000);assert.equal(c.can_manage,true);
 for(const actor of [actors.receptionist,actors.supervisor,actors.housekeeping,actors.trainee]){
   const view=await get(actor);assert.equal(view.items.length,1);assert.equal(view.can_manage,false);
   assert.equal(view.can_stock,[actors.receptionist,actors.supervisor].includes(actor));
   assert.equal((await as(actor,tx=>tx`select name from storage.objects`)).length,1);
   await assert.rejects(()=>as(actor,tx=>tx`select public.fnb_save_category(null,null,'Tak Diizinkan')`),/Akses ditolak/);
   await assert.rejects(()=>as(actor,tx=>tx`insert into storage.objects(bucket_id,name) values('fnb-menu-photos',${randomUUID()+'.jpg'})`),/row-level security/i);
 }
 await assert.rejects(()=>as(actors.receptionist,tx=>tx`update public.fnb_menu_items set price=1 where id=${item}`),/Hanya ketersediaan/);
 for(const actor of [actors.housekeeping,actors.trainee])await assert.rejects(()=>as(actor,tx=>tx`select public.fnb_set_availability(${item},${c.items[0].revision},'SOLD_OUT')`),/Akses ditolak/);
 await as(actors.receptionist,tx=>tx`select public.fnb_set_availability(${item},${c.items[0].revision},'SOLD_OUT')`);
 await assert.rejects(()=>as(actors.supervisor,tx=>tx`select public.fnb_set_availability(${item},${c.items[0].revision},'AVAILABLE')`),/Menu berubah/);
 c=await get(actors.owner);assert.equal(c.items[0].status,'SOLD_OUT');assert.equal(c.items[0].price,20000);
 await as(actors.owner,tx=>tx`select public.fnb_save_item(${item},${c.items[0].revision},${cat},'Nasi Goreng','',22000,'INACTIVE',${photo})`);
 assert.equal((await get(actors.housekeeping)).items.length,0);
 assert.equal((await as(actors.receptionist,tx=>tx`select name from storage.objects`)).length,0);
 assert.equal((await get(actors.owner)).items[0].price,22000);
 await assert.rejects(()=>as(actors.owner,tx=>tx`delete from public.fnb_menu_items where id=${item}`),/permission denied/i);
 assert.equal((await sql`select public from storage.buckets where id='fnb-menu-photos'`)[0].public,false);
 console.log('PASS: role isolation, training, photos, owner changes, stock-only changes, stale revision, archive, anon denial.');
}finally{
 if(sql)await sql.end();await server.stop().catch(()=>{});await rm(directory,{recursive:true,force:true});
}
