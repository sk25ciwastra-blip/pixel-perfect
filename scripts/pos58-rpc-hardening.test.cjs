const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { PGlite } = require(path.join(os.tmpdir(), 'BTRD25-pdf-db-test/node_modules/@electric-sql/pglite'));
const sql = fs.readFileSync(path.join(__dirname, '../supabase/pending/20261205000000_pos58_receipt_rpc_hardening.sql'), 'utf8');
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('receipt RPC hardening rejects replay across actor/receipt and validates print audit transitions in disposable PostgreSQL', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('test.actor', true),'')::uuid$$;
      create function public.can_frontdesk(uuid) returns boolean language sql as
        $$select $1 in ('${uid(1)}'::uuid,'${uid(2)}'::uuid)$$;
      create table public.transactions(id uuid primary key, transaction_number text not null);
      create table public.payment_receipts(id uuid primary key, payment_id uuid unique, transaction_id uuid, receipt_snapshot jsonb);
      create table public.receipt_print_requests(
        id uuid primary key default gen_random_uuid(), receipt_id uuid not null, requested_by uuid not null,
        idempotency_key uuid not null unique, print_no int not null, status text default 'REQUESTED',
        physical_confirmed_at timestamptz, error_code text, error_message text, unique(receipt_id,print_no)
      );
      insert into public.transactions values ('${uid(10)}','BTRD-SYNTHETIC');
      insert into public.payment_receipts values
        ('${uid(20)}','${uid(30)}','${uid(10)}','{"total_bill":80000}'),
        ('${uid(21)}','${uid(31)}','${uid(10)}','{"total_bill":90000}');
      create function public.issue_payment_receipt(uuid) returns uuid language sql as
        $$select id from public.payment_receipts where payment_id=$1$$;
      create function public.request_receipt_print(uuid, uuid) returns jsonb language plpgsql as $$
      declare row public.receipt_print_requests%rowtype;
      begin
        perform id from public.payment_receipts where id=$1 for update;
        select * into row from public.receipt_print_requests where idempotency_key=$2;
        if not found then
          insert into public.receipt_print_requests(receipt_id,requested_by,idempotency_key,print_no)
          select $1,auth.uid(),$2,coalesce(max(print_no),0)+1 from public.receipt_print_requests where receipt_id=$1
          returning * into row;
        end if;
        return jsonb_build_object('print_request_id', row.id, 'print_no', row.print_no);
      end; $$;
      create function public.record_receipt_print_result(uuid,text,text,text,boolean) returns void language sql as $$
        update public.receipt_print_requests set status=$2, error_code=$3, error_message=$4,
          physical_confirmed_at=case when $5 then now() else physical_confirmed_at end where id=$1
      $$;
    `);
    await db.exec(sql);
    const actor = n => db.query('select set_config($1,$2,false)', ['test.actor', uid(n)]);
    const prepare = async (payment, key) => (await db.query(
      'select public.prepare_receipt_gdi($1,$2) as data', [uid(payment), uid(key)],
    )).rows[0].data;
    const update = (id, status, physical) => db.query(
      'select public.record_receipt_print_result($1,$2,null,null,$3)', [id, status, physical],
    );
    await actor(3);
    await assert.rejects(prepare(30, 40), { code: '42501' });
    await actor(1);
    const first = await prepare(30, 40);
    assert.equal(first.actor_id, uid(1));
    assert.equal(first.payment_id, uid(30));
    assert.equal(first.receipt_id, uid(20));
    assert.equal(first.transaction_number, 'BTRD-SYNTHETIC');
    assert.equal(first.receipt_snapshot.total_bill, 80000);
    assert.equal(first.print_no, 1);
    assert.deepEqual(await prepare(30, 40), first);
    await assert.rejects(prepare(31, 40), { code: '22023' });
    await actor(2);
    await assert.rejects(prepare(30, 40), { code: '22023' });
    await assert.rejects(update(first.print_request_id, 'PRINT_DIALOG_OPENED', false), { code: '42501' });
    await actor(1);
    await assert.rejects(update(first.print_request_id, 'PRINT_DIALOG_OPENED', true), { code: '22023' });
    await assert.rejects(update(first.print_request_id, 'PHYSICAL_CONFIRMED', true), { code: '22023' });
    await update(first.print_request_id, 'SPOOL_SUBMITTED', false);
    await update(first.print_request_id, 'SPOOL_SUBMITTED', false);
    const spool = (await db.query('select status, physical_confirmed_at from public.receipt_print_requests where id=$1',
      [first.print_request_id])).rows[0];
    assert.deepEqual(spool, { status: 'SPOOL_SUBMITTED', physical_confirmed_at: null });
    await update(first.print_request_id, 'PHYSICAL_CONFIRMED', true);
    await assert.rejects(update(first.print_request_id, 'PRINT_DIALOG_OPENED', false), { code: '22023' });
    const copy = await prepare(30, 41);
    assert.equal(copy.print_no, 2);
    assert.notEqual(copy.print_request_id, first.print_request_id);
    await update(copy.print_request_id, 'SUBMISSION_UNCERTAIN', false);
    await assert.rejects(update(copy.print_request_id, 'SPOOL_SUBMITTED', false), { code: '22023' });
    const acl = (await db.query(`select has_function_privilege('anon', 'public.prepare_receipt_gdi(uuid,uuid)', 'execute') as anon,
      has_function_privilege('authenticated', 'b25_receipt_internal.request_receipt_print(uuid,uuid)', 'execute') as bypass`)).rows[0];
    assert.deepEqual(acl, { anon: false, bypass: false });
  } finally { await db.close(); }
});
