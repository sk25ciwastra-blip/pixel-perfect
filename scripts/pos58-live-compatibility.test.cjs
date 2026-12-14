const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { PGlite } = require(path.join(os.tmpdir(), 'BTRD25-pdf-db-test/node_modules/@electric-sql/pglite'));
const read = file => fs.readFileSync(path.join(__dirname, '../supabase/pending', file), 'utf8');
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const terminal = Buffer.alloc(32, 2).toString('base64');
const another = Buffer.alloc(32, 3).toString('base64');


test('LIVE compatibility review preserves legacy issuance and receipt records, rejects cross-route and fake GDI evidence', async () => {
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create schema auth;");
    await db.exec(`
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.actor',true),'')::uuid$$;
      create function public.can_frontdesk(uuid) returns boolean language sql as $$select $1 in ('${uid(1)}'::uuid,'${uid(2)}'::uuid)$$;
      create type public.app_role as enum ('owner','employee');
      create function public.has_role(uuid,public.app_role) returns boolean language sql as $$select $1='${uid(1)}'::uuid and $2='owner'$$;
      create table public.transactions(id uuid primary key,transaction_number text not null);
      create table public.payments(id uuid primary key,transaction_id uuid not null references public.transactions(id));
    `);
    await db.exec(read('20261204000000_pos58_receipt_staging_foundation.sql'));
    await db.exec(`
      alter table public.receipt_print_requests drop constraint receipt_print_requests_status_check;
      alter table public.receipt_print_requests drop constraint receipt_print_requests_check;
      alter table public.receipt_print_requests add constraint receipt_print_requests_status_check check(status in ('REQUESTED','PRINT_DIALOG_OPENED','CONFIRMED','FAILED','UNKNOWN'));
      create or replace function public.issue_payment_receipt(_payment_id uuid) returns uuid
      language plpgsql security definer set search_path=pg_catalog,public as $$
      declare payment_row record; v_template_kind text := 'WALK_IN'; snapshot jsonb; receipt uuid;
      begin
        if not coalesce(public.can_frontdesk(auth.uid()),false) then raise exception 'Access denied' using errcode='42501'; end if;
        select null::timestamptz as checked_out_at,'2026-12-11T16:00:00+07:00'::timestamptz as ends_at into payment_row;
        snapshot := jsonb_build_object(
          'actual_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.checked_out_at ELSE NULL END,
          'fixture',true);
        select id into receipt from public.payment_receipts where payment_id=_payment_id;
        if receipt is null then raise exception 'Missing fixture' using errcode='22023'; end if;
        return receipt;
      end;
      $$;
      grant execute on function public.issue_payment_receipt(uuid) to authenticated;
      grant execute on function public.request_receipt_print(uuid,uuid) to authenticated;
      grant execute on function public.record_receipt_print_result(uuid,text,text,text,boolean) to authenticated;
      insert into public.transactions values ('${uid(10)}','BTRD-SYNTHETIC');
      insert into public.payments values ('${uid(30)}','${uid(10)}'),('${uid(31)}','${uid(10)}');
      insert into public.payment_receipts(id,payment_id,transaction_id,payment_amount,total_paid_at_issue,outstanding_at_issue,payment_status_at_issue,receipt_kind,receipt_snapshot,template_snapshot,served_by)
      values ('${uid(20)}','${uid(30)}','${uid(10)}',50000,80000,0,'PAID IN FULL','FINAL_PAYMENT',
      '{"registration_number":"BTRD-SYNTHETIC","payment_reference":"${uid(30)}","current_payment":{"method":"Cash","amount":50000}}','{}','${uid(1)}'),
      ('${uid(21)}','${uid(31)}','${uid(10)}',30000,80000,0,'PAID IN FULL','FINAL_PAYMENT',
      '{"registration_number":"BTRD-SYNTHETIC","payment_reference":"${uid(31)}","current_payment":{"method":"QRIS","amount":30000}}','{}','${uid(1)}');
    `);
    await db.exec(fs.readFileSync(path.join(__dirname,'fixtures/pos58-live-issuer.sql'),'utf8'));
    assert.equal((await db.query("select md5(pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure)) as hash")).rows[0].hash,'1eeb33688214987a20063522725b593d');
    const signatures=['issue_payment_receipt(uuid)','request_receipt_print(uuid,uuid)','record_receipt_print_result(uuid,text,text,text,boolean)'];
    let patch=read('pos58_live_compatibility_REVIEW.sql');
    const hashes=['1eeb33688214987a20063522725b593d','717e5feb976d69d619c7a34706ad8477','600b9d6fe8145f2044a745deb73a27c1'];
    const before=(await db.query('select * from public.payment_receipts order by id')).rows;
    for(let i=0;i<signatures.length;i++){
      const actual=(await db.query("select md5(pg_get_functiondef($1::regprocedure)) as hash",['public.'+signatures[i]])).rows[0].hash;
      assert.ok(patch.includes(hashes[i])); patch=patch.replace(hashes[i],actual);
    }
    const originalIssuer=(await db.query("select pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) as body")).rows[0].body;
    await db.exec(patch);
    const patchedIssuer=(await db.query("select pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) as body")).rows[0].body;
    assert.ok(patchedIssuer.includes("'estimated_check_out',CASE WHEN v_template_kind='WALK_IN' THEN payment_row.ends_at ELSE NULL END"));
    assert.deepEqual((await db.query('select * from public.payment_receipts order by id')).rows,before);
    await db.exec(fs.readFileSync(path.join(__dirname,'../supabase/rollback/pos58_live_compatibility_REVIEW_rollback.sql'),'utf8'));
    assert.equal((await db.query("select pg_get_functiondef('public.issue_payment_receipt(uuid)'::regprocedure) as body")).rows[0].body,originalIssuer);
    assert.deepEqual((await db.query('select * from public.payment_receipts order by id')).rows,before);
    await db.exec(patch);
    await db.query('insert into b25_receipt_internal.gdi_terminals values ($1,$2),($3,$2),($1,$4)',[uid(1),terminal,uid(2),another]);
    await db.exec('set role authenticated');
    const actor=n=>db.query('select set_config($1,$2,false)',['test.actor',uid(n)]);
    const prep=async(p,k,t=terminal)=>(await db.query('select public.prepare_receipt_gdi($1,$2,$3) as data',[uid(p),uid(k),t])).rows[0].data;
    await actor(3); await assert.rejects(prep(30,40),{code:'42501'});
    await actor(1);
    const browser=(await db.query('select public.request_receipt_print($1,$2) as data',[uid(20),uid(40)])).rows[0].data;
    await assert.rejects(prep(30,40),{code:'22023'});
    const gdi=await prep(30,41);assert.equal(gdi.print_no,2);
    assert.equal(gdi.receipt_snapshot.total_paid_basis,'gross');
    assert.equal(before[0].receipt_snapshot.total_paid_basis,undefined);
    assert.deepEqual(await prep(30,41),gdi);
    await assert.rejects(prep(31,41),{code:'22023'});
    await assert.rejects(prep(30,41,another),{code:'22023'});
    await assert.rejects(db.query('select public.request_receipt_print($1,$2)',[uid(20),uid(41)]),{code:'42501'});
    await assert.rejects(db.query("select public.record_receipt_print_result($1,'CONFIRMED',null,null,true)",[gdi.print_request_id]),{code:'42501'});
    await db.query("select public.record_receipt_print_result($1,'PRINT_DIALOG_OPENED',null,null,false)",[browser.print_request_id]);
    await actor(2); await assert.rejects(prep(30,41),{code:'22023'});
    await db.exec('reset role; set role service_role');
    await db.query("select public.record_receipt_gdi_evidence($1,$2,$3,17,'SPOOL_SUBMITTED',null,'test')",[uid(61),gdi.print_request_id,terminal]);
    const queue=(await db.query('select public.list_pos58_pending_owner_confirmation($1,25) as data',[uid(1)])).rows[0].data;
    assert.equal(queue[0].transaction_number,'BTRD-SYNTHETIC');
    await assert.rejects(db.query('select public.confirm_pos58_owner_evidence($1,$2,$3,$4)',[gdi.print_request_id,uid(61),uid(62),uid(2)]),{code:'42501'});
    await db.query('select public.confirm_pos58_owner_evidence($1,$2,$3,$4)',[gdi.print_request_id,uid(61),uid(62),uid(1)]);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select * from public.payment_receipts order by id')).rows,before);
    assert.equal((await db.query('select status from public.receipt_print_requests where id=$1',[gdi.print_request_id])).rows[0].status,'PHYSICAL_CONFIRMED');
    // A fresh shortened Walk-in is issued by the exact captured LIVE issuer.
    // Old receipts above were not backfilled; this tests only a new snapshot.
    await db.exec(`
      insert into public.guests values ('${uid(80)}','Fixture guest','081234567890');
      insert into public.room_types values ('${uid(81)}','Standard');
      insert into public.rooms values ('${uid(82)}','02','${uid(81)}');
      insert into public.packages values ('${uid(83)}','2 Jam');
      insert into public.employees values ('${uid(1)}','Original operator');
      insert into public.receipt_template_versions(template_kind,status,language,paper_width_mm,blocks,version,preset)
        values ('WALK_IN','ACTIVE','en',58,'[]',1,'fixture');
      insert into public.transactions(id,transaction_number,guest_id,room_id,package_id,status,price_snapshot,base_price_snapshot,started_at,ends_at,guest_count,extra_guest_count,extra_guest_charge)
        values ('${uid(84)}','BTRD-SHORT-FIXTURE','${uid(80)}','${uid(82)}','${uid(83)}','check_in',100000,100000,'2026-12-14T08:25:00+07:00','2026-12-14T10:00:00+07:00',2,0,0);
      insert into public.payments(id,transaction_id,amount,method,kind,created_at,recorded_by,cash_session_id)
        values ('${uid(85)}','${uid(84)}',100000,'Cash','payment',now(),'${uid(1)}','${uid(86)}');
    `);
    await db.exec('set role authenticated');await actor(1);
    const newGdi=await prep(85,87);
    assert.equal(new Date(newGdi.receipt_snapshot.estimated_check_out).toISOString(),'2026-12-14T03:00:00.000Z');
    assert.equal(newGdi.receipt_snapshot.actual_check_out,null);
    assert.equal(newGdi.receipt_snapshot.total_bill,100000);
    assert.equal(newGdi.receipt_snapshot.served_by.name,'Original operator');
    await db.exec('reset role');
    await db.query("update public.transactions set ends_at='2026-12-14T11:00:00+07:00' where id=$1",[uid(84)]);
    await db.exec('set role authenticated');await actor(2);
    const copy=await prep(85,88);
    assert.equal(copy.print_no,2);
    assert.deepEqual(copy.receipt_snapshot,newGdi.receipt_snapshot);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::int as n from public.payment_receipts where payment_id=$1',[uid(85)])).rows[0].n,1);
    assert.deepEqual((await db.query('select * from public.payment_receipts where payment_id in ($1,$2) order by id',[uid(30),uid(31)])).rows,before);
    console.log('PASS captured LIVE issuer: shortened deadline, immutable reprint, original operator, unchanged old snapshots');
  } finally { await db.close(); }
});
