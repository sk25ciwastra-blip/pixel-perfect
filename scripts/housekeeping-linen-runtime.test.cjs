const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {PGlite}=require('/tmp/b25-hk-linen-db/node_modules/@electric-sql/pglite');
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sql=fs.readFileSync('supabase/pending/20261210_housekeeping_sprei_72h_checklist_REVIEW_ONLY.sql','utf8');
const legacy=fs.readFileSync('scripts/fixtures/hk-live-legacy-functions.sql','utf8');
test('72h migration with exact LIVE legacy checklist and maintenance functions',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
 create type public.app_role as enum('owner','employee');
 create type public.employee_position as enum('housekeeping','supervisor','receptionist');
 create type public.room_status as enum('ready','occupied','dirty','cleaning','maintenance');
 create function public.has_role(uuid,public.app_role) returns boolean language sql stable as $$select $1='${uid(4)}'::uuid and $2='owner'$$;
 create function public.has_employee_position(uuid,public.employee_position[]) returns boolean language sql stable as $$select $1 in ('${uid(1)}'::uuid,'${uid(2)}'::uuid) and 'housekeeping'::public.employee_position=any($2)$$;
 create table public.employees(user_id uuid,active boolean,name text,position public.employee_position);
 create table public.rooms(id uuid primary key,room_number text,status public.room_status,active boolean);
 create table public.transactions(id uuid primary key,room_id uuid,status text,started_at timestamptz,checked_out_at timestamptz,demo_archived_at timestamptz);
 create table public.housekeeping_history(id uuid primary key default gen_random_uuid(),room_id uuid,transaction_id uuid,action text,from_status public.room_status,to_status public.room_status,note text,performed_by uuid,performed_by_name text,created_at timestamptz default now(),job_number text,job_id uuid);
 create table public.housekeeping_checklists(id uuid primary key,housekeeping_history_id uuid unique,room_id uuid,transaction_id uuid,towel_ok boolean,mineral_water_ok boolean,tissue_ok boolean,ashtray_ok boolean,tv_remote_ok boolean,fan_ok boolean,exhaust_fan_ok boolean,issue_note text,towel_reason text,mineral_water_reason text,tissue_reason text,ashtray_reason text,tv_remote_reason text,fan_reason text,exhaust_fan_reason text,result text,performed_by uuid,performed_by_name text,created_at timestamptz default now());
 create table public.housekeeping_maintenance(id uuid primary key,work_type text,room_id uuid,location_code text,performed_at timestamptz,operational_date date,performed_by uuid,performed_by_name text,recorded_by uuid,recorded_by_name text,note text,created_at timestamptz default now());
 insert into auth.users values('${uid(1)}'),('${uid(2)}'),('${uid(3)}'),('${uid(4)}');
 insert into public.employees values('${uid(1)}',true,'HK fixture 1','housekeeping'),('${uid(2)}',true,'HK fixture 2','housekeeping'),('${uid(3)}',true,'Reception fixture','receptionist');
 ${legacy}
 `);
 for(const [name,sig,hash] of [
 ['can_housekeeping','uuid','5afe3ee13081581008abb83ef10d04cc'],
 ['complete_housekeeping_checklist','uuid,uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,text','0472f445c458d2496962f11374eefc80'],
 ['record_housekeeping_maintenance','uuid,text,uuid,text,uuid,text','2175f333b7d46960827ac18ec9ecccd3']
 ])assert.equal((await db.query('select md5(pg_get_functiondef($1::regprocedure)) as h',['public.'+name+'('+sig+')'])).rows[0].h,hash);
 await db.exec(sql);
 assert.equal((await db.query('select enforce_ready from public.hk_linen_policy_config')).rows[0].enforce_ready,false);
 for(let n=10;n<=16;n++){
  await db.query("insert into public.rooms values($1,$2,'cleaning',true)",[uid(n),String(n)]);
  await db.query("insert into public.housekeeping_history(id,room_id,action,from_status,to_status,job_number) values($1,$2,'start_cleaning','dirty','cleaning',$3)",[uid(n+100),uid(n),'HK-'+n]);
 }
 for(const [room,age] of [[10,'71 hours 59 minutes'],[11,'72 hours'],[12,'-1 hour'],[14,'1 hour'],[15,'1 hour'],[16,'1 hour']]){
  await db.query("insert into public.housekeeping_maintenance(id,work_type,room_id,location_code,performed_at,performed_by_name) values($1,'linen',$2,$3,clock_timestamp()-$4::interval,'HK fixture')",[uid(room+200),uid(room),String(room),age]);
 }
 await db.exec('update public.hk_linen_policy_config set enforce_ready=true');
 const actor=async n=>db.query("select set_config('test.actor',$1,false)",[uid(n)]);
 const call=async(room,key,choice,ok=true,note='{}')=>(await db.query("select public.complete_housekeeping_checklist_with_linen($1,$2,$3,$4,true,true,true,true,true,true,$5) as id",[uid(room),uid(key),choice,ok,note])).rows[0].id;
 const status=async room=>(await db.query('select status from public.rooms where id=$1',[uid(room)])).rows[0].status;
 const count=async(table,room)=>Number((await db.query('select count(*) as n from public.'+table+' where room_id=$1',[uid(room)])).rows[0].n);
 await db.exec('set role authenticated');await actor(3);
 await assert.rejects(call(10,301,'still_clean'),/Akses ditolak/);
 await actor(1);
 assert.equal(await call(10,301,'still_clean'),uid(301));
 assert.equal(await call(10,301,'still_clean'),uid(301));
 await assert.rejects(call(10,301,'still_clean',false,'{"towel":"rusak"}'),/tindakan berbeda/);
 await actor(2);await assert.rejects(call(10,301,'still_clean'),/tindakan berbeda/);await actor(1);
 for(const n of [11,12,13])await assert.rejects(call(n,310+n,'still_clean'),/Wajib Ganti Sprei/);
 await assert.rejects(call(14,314,'still_clean',false),/wajib memiliki alasan/);
 assert.equal(await call(14,314,'still_clean',false,'{"towel":"rusak"}'),uid(314));
 assert.equal(await call(13,313,'changed'),uid(313));
 await db.exec('reset role');
 assert.equal(await status(10),'ready');assert.equal(await count('housekeeping_maintenance',10),1);assert.equal(await count('hk_linen_inspections',10),1);
 for(const n of [11,12,14])assert.equal(await status(n),'cleaning');
 assert.equal(await status(13),'ready');assert.equal(await count('housekeeping_maintenance',13),1);
 assert.equal(await count('housekeeping_checklists',14),0);
 const failed=(await db.query('select result,answers from public.hk_linen_inspections where id=$1',[uid(314)])).rows[0];
 assert.equal(failed.result,'needs_action');assert.equal(failed.answers.reasons.towel,'rusak');
 await assert.rejects(db.query("update public.rooms set status='ready' where id=$1",[uid(15)]),/wajib lulus/);
 // An older official checklist cannot be adopted by a new inspection.
 await db.query("insert into public.housekeeping_checklists(id,housekeeping_history_id,room_id,result) values($1,$2,$3,'passed')",[uid(316),uid(116),uid(16)]);
 await db.exec('set role authenticated');await actor(1);
 await assert.rejects(call(16,416,'changed'),/belum menyelesaikan siklus/);
 await db.exec('reset role');
 assert.equal(await status(16),'cleaning');assert.equal(await count('housekeeping_maintenance',16),1);assert.equal(await count('hk_linen_inspections',16),0);
 console.log('PASS role, 72-hour boundary, future/missing history, retry, X reasons, replacement, READY guard and atomic rollback');
 }finally{await db.close();}
});
