import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import postgres from 'postgres';
const runtime=resolve('node_modules/.employee-status-test-tools');
const require=createRequire(import.meta.url);
const EmbeddedPostgres=(await import(pathToFileURL(require.resolve('embedded-postgres',{paths:[runtime]})).href)).default;
const directory=await mkdtemp(resolve(runtime,'db-')), password=randomUUID(),port=55487;
const server=new EmbeddedPostgres({databaseDir:directory,port,password,user:'postgres',authMethod:'scram-sha-256',initdbFlags:['--locale=C','--encoding=UTF8'],postgresFlags:['-c','listen_addresses=127.0.0.1','-c','unix_socket_directories='],onLog:()=>{}});
let sql;
try{
 await server.initialise();await server.start();
 sql=postgres({host:'127.0.0.1',port,database:'postgres',username:'postgres',password,max:1});
 await sql.unsafe(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA auth;CREATE SCHEMA storage;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 GRANT USAGE ON SCHEMA auth,storage TO authenticated,anon;
 CREATE TYPE public.app_role AS ENUM('owner','employee');
 CREATE TYPE public.employee_position AS ENUM('receptionist','supervisor','housekeeping','investor','inspector');
 CREATE TABLE public.user_roles(user_id uuid,role app_role);
 CREATE TABLE public.employees(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,employee_id text,name text,position employee_position,active bool,deleted_at timestamptz);
 CREATE TABLE public.finance_training_assignments(id uuid DEFAULT gen_random_uuid(),trainee_user_id uuid,supervisor_user_id uuid,status text,starts_on date,ends_on date,label text,created_at timestamptz DEFAULT now());
 CREATE TABLE public.finance_cash_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),opened_by uuid,status text,opened_at timestamptz DEFAULT now());
 CREATE TABLE public.activity_logs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,action text,entity_type text,entity_id uuid,description text,created_at timestamptz DEFAULT now());
 CREATE TABLE public.synthetic_operational(id int);
 CREATE TABLE storage.objects(id int, bucket_id text);
 CREATE TABLE public.b25_homestay_profile(id boolean, business_name text,address text,phone text,whatsapp text,updated_at timestamptz);
 CREATE TABLE public.finance_commission_configs(mode text,rate numeric,per_room_amount numeric,rounding_rule text,effective_from timestamptz,created_at timestamptz);
 CREATE TABLE public.housekeeping_transaction_resolutions(room_id uuid,transaction_id uuid,checkout_activity_log_id uuid,created_at timestamptz);
 CREATE TABLE public.housekeeping_history(room_id uuid,transaction_id uuid,created_at timestamptz);
 CREATE TABLE public.housekeeping_jobs(transaction_id uuid);
 ALTER TABLE public.synthetic_operational ENABLE ROW LEVEL SECURITY;
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
 CREATE POLICY existing_read ON public.synthetic_operational FOR SELECT TO authenticated USING(true);
 CREATE POLICY existing_guest_storage ON storage.objects FOR SELECT TO anon,authenticated USING(bucket_id='guest');
 `);
 await sql.unsafe(`
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $function$;
 CREATE FUNCTION public.has_employee_position(_user_id uuid,_positions employee_position[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$SELECT public.has_role(_user_id,'employee') AND EXISTS(SELECT 1 FROM employees WHERE user_id=_user_id AND active AND position=any(_positions))$$;
CREATE OR REPLACE FUNCTION public.b25_read_homestay_profile()
 RETURNS TABLE(business_name text, address text, phone text, whatsapp text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN
   RAISE EXCEPTION 'Login diperlukan untuk membaca profil';
 END IF;
 RETURN QUERY SELECT p.business_name,p.address,p.phone,p.whatsapp,p.updated_at
 FROM public.b25_homestay_profile p WHERE p.id=true;
END;
$function$;
CREATE OR REPLACE FUNCTION public.finance_commission_at(_at timestamp with time zone)
 RETURNS TABLE(mode text, rate numeric, per_room_amount numeric, rounding_rule text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT c.mode, c.rate, c.per_room_amount, c.rounding_rule
  FROM public.finance_commission_configs c
  WHERE c.effective_from <= _at
  ORDER BY c.effective_from DESC, c.created_at DESC
  LIMIT 1;
$function$;
CREATE OR REPLACE FUNCTION public.finance_training_session_is_valid(_user_id uuid, _session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.finance_training_assignments a
    JOIN public.finance_cash_sessions s
      ON s.id = _session_id
     AND s.opened_by = a.supervisor_user_id
     AND s.status = 'OPEN'
    WHERE a.trainee_user_id = _user_id
      AND a.status = 'ACTIVE'
      AND ((now() AT TIME ZONE 'Asia/Jakarta')::date BETWEEN a.starts_on AND a.ends_on)
      AND (
        public.has_role(a.supervisor_user_id, 'owner')
        OR public.has_employee_position(
          a.supervisor_user_id,
          ARRAY['supervisor'::public.employee_position]
        )
      )
  );
$function$;
CREATE OR REPLACE FUNCTION public.get_finance_training_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  assignment record;
  operational_date date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  current_session uuid;
  current_status text;
BEGIN
  SELECT *
  INTO assignment
  FROM public.finance_training_assignment_for(auth.uid());

  IF assignment.id IS NULL THEN
    RETURN jsonb_build_object('status', 'NONE', 'is_training', false);
  END IF;

  current_status := CASE
    WHEN assignment.status <> 'ACTIVE' THEN assignment.status
    WHEN operational_date < assignment.starts_on THEN 'PENDING'
    WHEN operational_date > assignment.ends_on THEN 'EXPIRED_PENDING_OWNER'
    ELSE 'ACTIVE'
  END;

  SELECT s.id
  INTO current_session
  FROM public.finance_cash_sessions s
  WHERE s.opened_by = assignment.supervisor_user_id
    AND s.status = 'OPEN'
    AND public.finance_training_session_is_valid(auth.uid(), s.id)
  ORDER BY s.opened_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'status', current_status,
    'is_training', assignment.status <> 'PASSED',
    'can_transact', current_status = 'ACTIVE' AND current_session IS NOT NULL,
    'assignment_id', assignment.id,
    'trainee_user_id', assignment.trainee_user_id,
    'supervisor_user_id', assignment.supervisor_user_id,
    'starts_on', assignment.starts_on,
    'ends_on', assignment.ends_on,
    'label', assignment.label,
    'session_id', current_session
  );
END;
$function$;
CREATE OR REPLACE FUNCTION public.resolve_housekeeping_transaction(_room_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  candidate_count integer;
  candidate_id uuid;
BEGIN
  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.housekeeping_transaction_resolutions r
  WHERE r.room_id = _room_id
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.id = r.checkout_activity_log_id
        AND l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = r.transaction_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = r.transaction_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = r.transaction_id
    );

  IF candidate_count = 1 THEN
    SELECT r.transaction_id
    INTO candidate_id
    FROM public.housekeeping_transaction_resolutions r
    WHERE r.room_id = _room_id
      AND EXISTS (
        SELECT 1
        FROM public.activity_logs l
        WHERE l.id = r.checkout_activity_log_id
          AND l.action IN ('check_out', 'check_out_owner_reconciled')
          AND l.entity_id = r.transaction_id
          AND NOT EXISTS (
            SELECT 1
            FROM public.housekeeping_history h2
            WHERE h2.room_id = _room_id
              AND h2.created_at > l.created_at
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_history h
        WHERE h.transaction_id = r.transaction_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_jobs j
        WHERE j.transaction_id = r.transaction_id
      )
    ORDER BY r.created_at DESC
    LIMIT 1;

    RETURN candidate_id;
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu pengaitan transaksi Housekeeping masih menunggu verifikasi';
  END IF;

  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = t.id
        AND (l.created_at >= t.checked_out_at OR (
          l.action = 'check_out'
          AND l.entity_type = 'transaction'
          AND l.created_at = t.updated_at
          AND l.created_at < t.checked_out_at
          AND t.demo_archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.rooms rm
            WHERE rm.id = t.room_id AND rm.active AND rm.status = 'dirty'
              AND rm.updated_at = l.created_at
          )
          AND EXISTS (
            SELECT 1 FROM public.activity_logs w
            WHERE w.entity_id = t.id AND w.entity_type = 'transaction'
              AND w.action = 'owner_overtime_waiver'
              AND w.created_at = l.created_at AND w.user_id = l.user_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.transactions newer
            WHERE newer.room_id = t.room_id AND newer.id <> t.id
              AND newer.demo_archived_at IS NULL
              AND (newer.status = 'check_in'
                   OR (newer.status = 'check_out' AND newer.checked_out_at >= t.checked_out_at))
          )
        ))
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  IF candidate_count = 0 THEN
    RAISE EXCEPTION
      'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan';
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu transaksi checkout belum terhubung ke Housekeeping';
  END IF;

  SELECT t.id
  INTO candidate_id
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action IN ('check_out', 'check_out_owner_reconciled')
        AND l.entity_id = t.id
        AND (l.created_at >= t.checked_out_at OR (
          l.action = 'check_out'
          AND l.entity_type = 'transaction'
          AND l.created_at = t.updated_at
          AND l.created_at < t.checked_out_at
          AND t.demo_archived_at IS NULL
          AND EXISTS (
            SELECT 1 FROM public.rooms rm
            WHERE rm.id = t.room_id AND rm.active AND rm.status = 'dirty'
              AND rm.updated_at = l.created_at
          )
          AND EXISTS (
            SELECT 1 FROM public.activity_logs w
            WHERE w.entity_id = t.id AND w.entity_type = 'transaction'
              AND w.action = 'owner_overtime_waiver'
              AND w.created_at = l.created_at AND w.user_id = l.user_id
          )
          AND NOT EXISTS (
            SELECT 1 FROM public.transactions newer
            WHERE newer.room_id = t.room_id AND newer.id <> t.id
              AND newer.demo_archived_at IS NULL
              AND (newer.status = 'check_in'
                   OR (newer.status = 'check_out' AND newer.checked_out_at >= t.checked_out_at))
          )
        ))
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  RETURN candidate_id;
END;
$function$;
CREATE OR REPLACE FUNCTION public.finance_training_assignment_for(_user_id uuid)
 RETURNS TABLE(id uuid, trainee_user_id uuid, supervisor_user_id uuid, starts_on date, ends_on date, status text, label text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT a.id, a.trainee_user_id, a.supervisor_user_id,
         a.starts_on, a.ends_on, a.status, a.label
  FROM public.finance_training_assignments a
  WHERE a.trainee_user_id = _user_id
  ORDER BY a.starts_on DESC, a.created_at DESC
  LIMIT 1;
$function$;
 CREATE POLICY existing_staff_storage ON storage.objects FOR SELECT TO authenticated USING(bucket_id='staff' AND public.has_role(auth.uid(),'employee'));
 CREATE POLICY own_read ON public.employees FOR SELECT TO authenticated USING(user_id=auth.uid() OR public.has_role(auth.uid(),'owner'));
 CREATE POLICY owner_update ON public.employees FOR UPDATE TO authenticated USING(public.has_role(auth.uid(),'owner')) WITH CHECK(public.has_role(auth.uid(),'owner'));
 GRANT SELECT,UPDATE ON public.employees TO authenticated;
 GRANT SELECT ON public.synthetic_operational,storage.objects TO authenticated;
 INSERT INTO public.synthetic_operational VALUES(1);INSERT INTO storage.objects VALUES(1,'staff'),(2,'guest');
 INSERT INTO public.b25_homestay_profile VALUES(true,'Synthetic hotel','Synthetic address','000','000',now());
 INSERT INTO public.finance_commission_configs VALUES('RATE',7,0,'NONE',now()-interval '1 day',now());
 `);
 await sql.unsafe(await readFile('supabase/pending/20261229_employee_account_status_REVIEW_ONLY.sql','utf8'));
 const owner=randomUUID(),staff=randomUUID(),id=randomUUID(),other=randomUUID();
 await sql`insert into public.user_roles values(${owner},'owner'),(${staff},'employee'),(${other},'employee')`;
 await sql`insert into public.employees(id,user_id,employee_id,name,position,active) values(${id},${staff},'B25EMP-010','Synthetic','receptionist',true)`;
 async function asActor(actor,action){return sql.begin(async tx=>{await tx.unsafe('set local role authenticated');await tx`select set_config('request.jwt.claim.sub',${actor},true)`;return action(tx);});}
 const toggle=(who,expected,active)=>asActor(who,tx=>tx`select public.set_employee_account_status(${id},${expected},${active}) as event`);
 const count=async(actor)=>asActor(actor,tx=>tx`select count(*)::int as n from public.synthetic_operational`);
 assert.equal((await count(staff))[0].n,1);
 const room=randomUUID(),transaction=randomUUID(),checkout=randomUUID();
 await sql`insert into public.activity_logs(id,action,entity_type,entity_id) values(${checkout},'check_out','transaction',${transaction})`;
 await sql`insert into public.housekeeping_transaction_resolutions values(${room},${transaction},${checkout},now())`;
 assert.equal((await asActor(staff,tx=>tx`select business_name from public.b25_read_homestay_profile()`))[0].business_name,'Synthetic hotel');
 assert.equal((await asActor(staff,tx=>tx`select count(*)::int n from public.finance_commission_at(now())`))[0].n,1);
 assert.equal((await asActor(staff,tx=>tx`select public.resolve_housekeeping_transaction(${room}) id`))[0].id,transaction);
 assert.equal((await asActor(staff,tx=>tx`select count(*)::int n from storage.objects`))[0].n,2);
 await assert.rejects(toggle(staff,true,false),/Akses ditolak/);
 await sql`insert into public.finance_cash_sessions(opened_by,status) values(${staff},'OPEN')`;
 await assert.rejects(toggle(owner,true,false),/Selesaikan sesi kas aktif/);
 await sql`update public.finance_cash_sessions set status='FINAL' where opened_by=${staff}`;
 await assert.rejects(asActor(owner,tx=>tx`update public.employees set active=false where id=${id}`),/Gunakan aksi status/);
 const off=(await toggle(owner,true,false))[0].event;assert.equal(off.active,false);assert.equal(off.email_status,'pending');
 assert.equal((await count(staff))[0].n,0);assert.equal((await count(owner))[0].n,1);
 assert.equal((await asActor(staff,tx=>tx`select count(*)::int n from storage.objects`))[0].n,1);
 assert.equal((await asActor(staff,tx=>tx`select bucket_id from storage.objects`))[0].bucket_id,'guest');
 await assert.rejects(asActor(staff,tx=>tx`select * from public.b25_read_homestay_profile()`),/Login diperlukan/);
 assert.equal((await asActor(staff,tx=>tx`select count(*)::int n from public.finance_commission_at(now())`))[0].n,0);
 await assert.rejects(asActor(staff,tx=>tx`select public.resolve_housekeeping_transaction(${room})`),/nonaktif/);
 assert.equal((await asActor(staff,tx=>tx`select public.get_finance_training_context() ctx`))[0].ctx.status,'NONE');
 await assert.rejects(sql`insert into public.finance_training_assignments(trainee_user_id,supervisor_user_id,status,starts_on,ends_on) values(${staff},${owner},'ACTIVE',current_date,current_date+1)`,/tidak aktif/);
 assert.equal((await asActor(staff,tx=>tx`select active from public.employees where id=${id}`))[0].active,false);
 assert.equal((await sql`select public.has_role(${staff},'employee') ok`)[0].ok,false);
 await assert.rejects(sql`insert into public.finance_cash_sessions(opened_by,status) values(${staff},'OPEN')`,/Akun karyawan nonaktif/);
 await assert.rejects(toggle(owner,true,false),/Status sudah berubah/);
 await assert.rejects(asActor(staff,tx=>tx`select public.read_employee_account_status_event(${id})`),/Akses ditolak/);
 await assert.rejects(asActor(owner,tx=>tx`select public.record_employee_account_status_email(${off.id},'accepted')`),/permission denied/);
 await sql.begin(async tx=>{await tx.unsafe('set local role service_role');await tx`select public.record_employee_account_status_email(${off.id},'accepted')`;});
 assert.equal((await asActor(owner,tx=>tx`select public.read_employee_account_status_event(${id}) event`))[0].event.email_status,'accepted');
 const on=(await toggle(owner,false,true))[0].event;assert.notEqual(on.id,off.id);assert.equal((await count(staff))[0].n,1);
 assert.equal((await sql`select count(*)::int n from public.employee_account_status_events`)[0].n,2);
 assert.equal((await sql`select count(*)::int n from public.activity_logs where entity_type='employees'`)[0].n,2);
 console.log('PASS: Owner status changes, finance guard, RLS denial, legacy RPCs, staff/public storage, training guard, audit, notice ACL and reactivation');
}finally{if(sql)await sql.end();await server.stop().catch(()=>{});await rm(directory,{recursive:true,force:true});}
