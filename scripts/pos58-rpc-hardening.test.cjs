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

test('staging-shaped foundation and hardening enforce snapshot binding and verified print evidence', async () => {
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
      create table public.transactions(id uuid primary key, transaction_number text not null);
      create table public.payments(id uuid primary key, transaction_id uuid not null references public.transactions(id));
    `);
    await db.exec(read('20261204000000_pos58_receipt_staging_foundation.sql'));
    await db.exec(read('20261205000000_pos58_receipt_rpc_hardening.sql'));
    await db.exec(fs.readFileSync(path.join(__dirname, '../supabase/rollback/20261205000000_pos58_staging_receipt_rollback.sql'), 'utf8'));
    const reverted = (await db.query(`select to_regclass('public.payment_receipts') as receipts,
      to_regprocedure('public.prepare_receipt_gdi(uuid,uuid,text)') as rpc,
      (select count(*)::int from pg_constraint where conname = 'pos58_payment_transaction_identity') as composite`)).rows[0];
    assert.deepEqual(reverted, { receipts: null, rpc: null, composite: 0 });
    await db.exec(read('20261204000000_pos58_receipt_staging_foundation.sql'));
    await db.exec(read('20261205000000_pos58_receipt_rpc_hardening.sql'));
    await db.exec(`
      insert into public.transactions values ('${uid(10)}','BTRD-SYNTHETIC');
      insert into public.payments values ('${uid(30)}','${uid(10)}'), ('${uid(31)}','${uid(10)}'), ('${uid(32)}','${uid(10)}');
      insert into public.payment_receipts
        (id,payment_id,transaction_id,payment_amount,total_paid_at_issue,outstanding_at_issue,payment_status_at_issue,receipt_kind,receipt_snapshot,template_snapshot,served_by)
      values ('${uid(20)}','${uid(30)}','${uid(10)}',50000,80000,0,'PAID IN FULL','PAYMENT',
              '{"total_bill":80000,"current_payment":{"method":"Cash","amount":50000}}','{}','${uid(1)}'),
             ('${uid(21)}','${uid(31)}','${uid(10)}',30000,80000,0,'PAID IN FULL','PAYMENT',
              '{"total_bill":80000,"current_payment":{"method":"QRIS","amount":30000}}','{}','${uid(1)}');
      insert into b25_receipt_internal.gdi_terminals values ('${uid(1)}','${terminal}'),
        ('${uid(1)}','${another}'), ('${uid(2)}','${terminal}');
      set role authenticated;
    `);
    const actor = n => db.query('select set_config($1,$2,false)', ['test.actor', uid(n)]);
    const prepare = async (payment, key, target = terminal) => (await db.query(
      'select public.prepare_receipt_gdi($1,$2,$3) as data', [uid(payment), uid(key), target],
    )).rows[0].data;
    const update = (id, status, physical) => db.query(
      'select public.record_receipt_print_result($1,$2,null,null,$3)', [id, status, physical],
    );
    const evidence = (id, event, status, job, confirmer = null, target = terminal) => db.query(
      'select public.record_receipt_gdi_evidence($1,$2,$3,$4,$5,$6,$7)',
      [uid(event), id, target, job, status, confirmer, 'synthetic-observation'],
    );
    await actor(3);
    await assert.rejects(prepare(30, 40), { code: '42501' });
    await actor(1);
    await assert.rejects(prepare(32, 40), { code: '22023' });
    const first = await prepare(30, 40);
    assert.equal(first.actor_id, uid(1));
    assert.equal(first.payment_id, uid(30));
    assert.equal(first.receipt_id, uid(20));
    assert.equal(first.transaction_number, 'BTRD-SYNTHETIC');
    assert.equal(first.receipt_snapshot.current_payment.method, 'Cash');
    assert.equal(first.print_no, 1);
    assert.deepEqual(await prepare(30, 40), first);
    await assert.rejects(prepare(31, 40), { code: '22023' });
    await assert.rejects(prepare(30, 40, another), { code: '22023' });
    await actor(2);
    await assert.rejects(prepare(30, 40), { code: '22023' });
    const secondMethod = await prepare(31, 42);
    assert.equal(secondMethod.print_no, 1);
    assert.equal(secondMethod.receipt_snapshot.current_payment.method, 'QRIS');
    await actor(1);
    await assert.rejects(update(first.print_request_id, 'PRINT_DIALOG_OPENED', true), { code: '42501' });
    await assert.rejects(update(first.print_request_id, 'SPOOL_SUBMITTED', false), { code: '42501' });
    await assert.rejects(update(first.print_request_id, 'PHYSICAL_CONFIRMED', true), { code: '42501' });
    await assert.rejects(evidence(first.print_request_id, 61, 'PHYSICAL_CONFIRMED', 18, uid(1)), { code: '42501' });
    const copy = await prepare(30, 41);
    assert.equal(copy.print_no, 2);
    assert.notEqual(copy.print_request_id, first.print_request_id);
    await db.exec('reset role; set role service_role;');
    await assert.rejects(evidence(first.print_request_id, 61, 'SPOOL_SUBMITTED', 18, null, another), { code: '42501' });
    await evidence(first.print_request_id, 62, 'SPOOL_SUBMITTED', 18);
    await evidence(first.print_request_id, 62, 'SPOOL_SUBMITTED', 18);
    await assert.rejects(evidence(first.print_request_id, 62, 'SPOOL_SUBMITTED', 19), { code: '22023' });
    await assert.rejects(evidence(first.print_request_id, 63, 'PHYSICAL_CONFIRMED', 18, uid(2)), { code: '42501' });
    await assert.rejects(evidence(first.print_request_id, 63, 'PHYSICAL_CONFIRMED', 19, uid(1)), { code: '42501' });
    await evidence(first.print_request_id, 63, 'PHYSICAL_CONFIRMED', 18, uid(1));
    await evidence(copy.print_request_id, 64, 'SUBMISSION_UNCERTAIN', null);
    await assert.rejects(evidence(copy.print_request_id, 65, 'SPOOL_SUBMITTED', 19), { code: '22023' });
    await db.exec('reset role;');
    const audit = (await db.query('select status, confirmed_by, job_id from b25_receipt_internal.gdi_evidence order by recorded_at')).rows;
    assert.deepEqual(audit.map(row => [row.status, row.confirmed_by, row.job_id]), [
      ['SPOOL_SUBMITTED', null, 18], ['PHYSICAL_CONFIRMED', uid(1), 18], ['SUBMISSION_UNCERTAIN', null, null],
    ]);
    const acl = (await db.query(`select has_function_privilege('anon', 'public.prepare_receipt_gdi(uuid,uuid,text)', 'execute') as anon,
      has_function_privilege('authenticated', 'b25_receipt_internal.request_receipt_print(uuid,uuid)', 'execute') as bypass`)).rows[0];
    assert.deepEqual(acl, { anon: false, bypass: false });
  } finally { await db.close(); }
});
