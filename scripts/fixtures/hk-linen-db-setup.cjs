const fs=require('node:fs');
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const legacy=fs.readFileSync('scripts/fixtures/hk-live-legacy-functions.sql','utf8');
const setupSql=`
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
 `;
module.exports={uid,setupSql};
