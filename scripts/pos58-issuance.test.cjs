const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { PGlite } = require(path.join(os.tmpdir(), 'BTRD25-pdf-db-test/node_modules/@electric-sql/pglite'));
const read = file => fs.readFileSync(path.join(__dirname, '../supabase/pending', file), 'utf8');
const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const terminal = Buffer.alloc(32, 2).toString('base64');

test('automatic issuance freezes legitimate payment details and confirms physical output only with owner and spool evidence', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('test.actor', true),'')::uuid$$;
      create function public.can_frontdesk(uuid) returns boolean language sql as
        $$select $1 in ('${uid(1)}'::uuid,'${uid(2)}'::uuid)$$;
      create type public.app_role as enum ('owner','employee');
      create function public.has_role(uuid, public.app_role) returns boolean language sql as
        $$select $1 = '${uid(1)}'::uuid and $2 = 'owner'$$;
      create table public.transactions(id uuid primary key, transaction_number text not null, status text, price_snapshot numeric, scheduled_check_in timestamptz, scheduled_check_out timestamptz, started_at timestamptz, checked_out_at timestamptz, ends_at timestamptz, room_id uuid, package_id uuid);
      create table public.payments(id uuid primary key, transaction_id uuid not null references public.transactions(id), amount numeric, method text, kind text, recorded_by uuid, cash_session_id uuid, created_at timestamptz default now());
      create table public.rooms(id uuid primary key,room_number text,room_type_id uuid); create table public.room_types(id uuid primary key,name text); create table public.packages(id uuid primary key,name text); create table public.employees(user_id uuid primary key,name text); create table public.finance_charge_events(transaction_id uuid); create table public.finance_refunds(id uuid,transaction_id uuid,amount numeric); create table public.finance_refund_allocations(refund_id uuid,payment_id uuid,refunded_amount numeric);
    `);
    await db.exec(read('20261204000000_pos58_receipt_staging_foundation.sql'));
    await db.exec(read('20261205000000_pos58_receipt_rpc_hardening.sql'));
    await db.exec(read('20261206000000_pos58_issue_immutable_snapshot.sql'));
    await db.exec(`
      insert into public.rooms values ('${uid(11)}','DEMO-01','${uid(12)}');
      insert into public.room_types values ('${uid(12)}','DEMO Standard');
      insert into public.packages values ('${uid(13)}','DEMO 2 Jam');
      insert into public.transactions(id,transaction_number,status,price_snapshot,started_at,room_id,package_id)
        values ('${uid(10)}','BTRD-DEMO','check_in',80000,now(),'${uid(11)}','${uid(13)}');
      insert into public.payments(id,transaction_id,amount,method,kind,recorded_by,cash_session_id) values
        ('${uid(30)}','${uid(10)}',50000,'Cash','payment','${uid(1)}','${uid(15)}'),
        ('${uid(31)}','${uid(10)}',30000,'QRIS','payment','${uid(2)}','${uid(15)}');
      insert into b25_receipt_internal.gdi_terminals values ('${uid(1)}','${terminal}'), ('${uid(2)}','${terminal}');
      select set_config('test.actor','${uid(1)}',false);
    `);
    const prepare = async (payment, key) => (await db.query(
      'select public.prepare_receipt_gdi($1,$2,$3) as data', [uid(payment), uid(key), terminal])).rows[0].data;
    await assert.rejects(prepare(30, 40), /Template resmi/);
    await db.exec(`
      insert into public.receipt_template_versions values ('${uid(16)}','WALK_IN','ACTIVE','en',58,
        '[{"key":"header"},{"key":"transaction_details"},{"key":"description"},{"key":"current_payment"},{"key":"totals"},{"key":"footer"}]',
        '{}','{}');
      set role authenticated;
    `);
    const cash = await prepare(30, 40);
    assert.equal(cash.receipt_snapshot.current_payment.method, 'Cash');
    assert.equal(cash.receipt_snapshot.total_paid, 80000);
    assert.deepEqual(await prepare(30, 40), cash);
    await assert.rejects(prepare(31, 40), { code: '22023' });
    await db.exec(`select set_config('test.actor','${uid(2)}',false)`);
    const qris = await prepare(31, 41);
    assert.equal(qris.receipt_snapshot.current_payment.method, 'QRIS');
    assert.equal(qris.receipt_snapshot.payment_history[0].amount, 50000);
    const confirm = (request, event, owner) => db.query(
      'select public.confirm_pos58_owner_evidence($1,$2,$3,$4)', [request,uid(event),uid(61),uid(owner)]);
    await assert.rejects(confirm(cash.print_request_id, 60, 1), { code: '42501' });
    await db.exec(`reset role; update public.transactions set transaction_number='CHANGED',price_snapshot=95000;
      update public.packages set name='CHANGED'; select set_config('test.actor','${uid(1)}',false)`);
    await assert.rejects(db.exec("update public.payment_receipts set template_snapshot='{}'"), { code: '55000' });
    const copy = await prepare(30, 42);
    assert.equal(copy.print_no, 2);
    assert.equal(copy.receipt_id, cash.receipt_id);
    assert.equal(copy.transaction_number, 'BTRD-DEMO');
    assert.deepEqual(copy.receipt_snapshot, cash.receipt_snapshot);
    assert.equal((await db.query('select count(*)::int n from public.payment_receipts')).rows[0].n, 2);
    await db.exec('set role service_role');
    await assert.rejects(confirm(cash.print_request_id, 60, 1), { code: '42501' });
    await db.query('select public.record_receipt_gdi_evidence($1,$2,$3,19,$4,null,$5)',
      [uid(60),cash.print_request_id,terminal,'SPOOL_SUBMITTED','synthetic-board']);
    await assert.rejects(confirm(cash.print_request_id, 60, 2), { code: '42501' });
    await assert.rejects(confirm(qris.print_request_id, 60, 1), { code: '42501' });
    await confirm(cash.print_request_id, 60, 1);
    await confirm(cash.print_request_id, 60, 1);
    await db.exec('reset role');
    assert.equal((await db.query('select status from public.receipt_print_requests where id=$1',
      [cash.print_request_id])).rows[0].status, 'PHYSICAL_CONFIRMED');

    await db.exec(`
      insert into public.receipt_template_versions
      select '${uid(17)}','BOOKING',status,language,paper_width_mm,blocks,header_config,footer_config
      from public.receipt_template_versions where id='${uid(16)}';
      insert into public.transactions(id,transaction_number,status,price_snapshot,scheduled_check_in,
        scheduled_check_out,room_id,package_id) values
        ('${uid(18)}','BOOKING-DEMO','booking',80000,now(),now()+interval '2 hours','${uid(11)}','${uid(13)}');
      insert into public.payments(id,transaction_id,amount,method,kind,recorded_by,cash_session_id) values
        ('${uid(32)}','${uid(18)}',30000,'Transfer','dp','${uid(1)}','${uid(15)}');
      insert into public.finance_refunds values ('${uid(50)}','${uid(18)}',10000);
    `);
    await assert.rejects(prepare(32, 43), /alokasi refund/);
    await db.exec(`insert into public.finance_refund_allocations values ('${uid(50)}','${uid(32)}',10000)`);
    const booking = (await prepare(32, 43)).receipt_snapshot;
    assert.equal(booking.transaction_type, 'BOOKING');
    assert.equal(booking.current_payment.kind, 'DEPOSIT');
    assert.equal(booking.current_payment.amount, 30000);
    assert.equal(booking.refund_total, 10000);
    assert.equal(booking.total_paid, 20000);
    assert.equal(booking.outstanding_balance, 60000);
    await db.exec(`
      insert into public.finance_charge_events values ('${uid(18)}');
      insert into public.payments(id,transaction_id,amount,method,kind,recorded_by,cash_session_id) values
        ('${uid(33)}','${uid(18)}',20000,'Cash','payment','${uid(1)}','${uid(15)}');
    `);
    await assert.rejects(prepare(33, 44), /Ledger pembayaran belum memenuhi/);
    await db.exec(fs.readFileSync(path.join(__dirname, '../supabase/rollback/20261206000000_pos58_staging_snapshot_rollback.sql'), 'utf8'));
    const reverted = (await db.query(`select to_regprocedure('public.confirm_pos58_owner_evidence(uuid,uuid,uuid,uuid)') as audit,
      (select count(*)::int from public.payment_receipts) as receipts`)).rows[0];
    assert.deepEqual(reverted, { audit: null, receipts: 3 });
  } finally {
    await db.close();
  }
});
