// Disposable embedded PostgreSQL only; never touches Lovable Cloud.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { withOfferFixture } from './fixtures/issue-140-offers-pg.mjs';

await withOfferFixture(async ({ db, act, quote, transition, owner, reception, supervisor, hk, trainee, room, room2, pack }) => {
  const sql = await readFile('supabase/pending/20261226_reservation_guest_request.sql', 'utf8');
  assert.doesNotMatch(sql, /^\s*(begin|commit)\s*;/im);
  const before = randomUUID();
  await act(reception, tx => quote(tx, before, '081200000001', '2099-10-01T15:00:00+07:00'));
  await db.unsafe(sql);
  await assert.rejects(db.unsafe(sql), /sudah terpasang/);

  const create = (tx, id, request, { phone = '081234567890', start = '2099-11-28T15:00:00+07:00', where = room } = {}) => tx`
    select public.create_reservation_offer_with_request(${id},'Tamu Baru',${phone},'Alamat Form',${where},${pack},${start},${request}) as result`;
  const read = (tx, { reservation = null, transaction = null }) => tx`
    select public.read_reservation_guest_request(${reservation},${transaction}) as result`;

  // Old frontend path is unchanged and stores no request.
  const [legacy] = await act(reception, tx => quote(tx, before, '081200000001', '2099-10-01T15:00:00+07:00'));
  assert.equal(legacy.result.status, 'DRAFT');
  assert.equal('guest_request' in legacy.result, false);
  assert.equal((await act(reception, tx => read(tx, { reservation: before })))[0].result.guest_request, null);
  console.log('PASS legacy create_reservation_offer unchanged; existing rows read as null');

  // Atomic create + normalisation + idempotent replay.
  const id = randomUUID();
  const [made] = await act(reception, tx => create(tx, id, '  Kasur tambahan\r\nLantai bawah  '));
  assert.equal(made.result.status, 'DRAFT');
  assert.equal(made.result.guest_request, 'Kasur tambahan\nLantai bawah');
  const [again] = await act(reception, tx => create(tx, id, 'Kasur tambahan\nLantai bawah'));
  assert.deepEqual(again.result, made.result);
  assert.equal((await db`select count(*)::int as n from public.reservation_offers where id=${id}`)[0].n, 1);
  await assert.rejects(act(reception, tx => create(tx, id, 'Permintaan lain')), /sudah dipakai untuk data lain/);
  await assert.rejects(act(reception, tx => create(tx, id, null)), /sudah dipakai untuk data lain/);
  await assert.rejects(act(supervisor, tx => create(tx, id, 'Kasur tambahan\nLantai bawah')), /sudah dipakai untuk data lain/);
  assert.equal((await db`select guest_request from public.reservation_offers where id=${id}`)[0].guest_request, 'Kasur tambahan\nLantai bawah');
  console.log('PASS atomic create, normalisation, replay and conflicting retry');

  // Optional: empty or blank is stored as NULL; legacy replay of a request-bearing offer still works.
  const blank = randomUUID();
  const [empty] = await act(reception, tx => create(tx, blank, '   ', { phone: '081200000002', start: '2099-11-29T15:00:00+07:00' }));
  assert.equal(empty.result.guest_request, null);
  assert.equal((await db`select guest_request from public.reservation_offers where id=${blank}`)[0].guest_request, null);
  assert.equal((await act(reception, tx => quote(tx, id)))[0].result.id, id);

  // Validation failures roll back the whole creation.
  for (const [bad, pattern] of [['x'.repeat(501), /maksimal 500/], ['a\u0007b', /tidak didukung/]]) {
    const rejected = randomUUID();
    await assert.rejects(act(reception, tx => create(tx, rejected, bad, { phone: '081200000003', start: '2099-11-30T15:00:00+07:00' })), pattern);
    assert.equal((await db`select 1 from public.reservation_offers where id=${rejected}`).length, 0);
  }
  assert.equal((await db`select 1 from public.guests where phone like '%81200000003'`).length, 0);
  const full = randomUUID();
  assert.equal((await act(reception, tx => create(tx, full, 'y'.repeat(500), { phone: '081200000004', start: '2099-12-02T15:00:00+07:00' })))[0].result.guest_request.length, 500);
  await assert.rejects(act(reception, tx => create(tx, randomUUID(), 'ok', { phone: '12345' })), /Periksa nama/);
  await assert.rejects(act(reception, tx => create(tx, randomUUID(), 'ok', { start: '2001-01-01T00:00:00+07:00' })), /masa depan/);
  await assert.rejects(db`update public.reservation_offers set guest_request=' spasi ' where id=${id}`, { code: '23514' });
  console.log('PASS optional value, validation rollback and column constraint');

  // Separate from guest profile and internal notes.
  const [guest] = await db`select g.* from public.guests g join public.reservation_offers q on q.guest_id=g.id where q.id=${id}`;
  assert.equal(JSON.stringify(guest).includes('Kasur tambahan'), false);

  // Conversion keeps the link; transaction and payments are produced by the official path only.
  const txBefore = (await db`select count(*)::int as n from public.transactions`)[0].n;
  const [converted] = await act(reception, tx => transition(tx, id));
  assert.equal(converted.result.status, 'CONVERTED');
  const [row] = await db`select q.transaction_id, q.guest_request, t.transaction_number from public.reservation_offers q
    join public.transactions t on t.id=q.transaction_id where q.id=${id}`;
  assert.equal(row.guest_request, 'Kasur tambahan\nLantai bawah');
  assert.equal((await db`select count(*)::int as n from public.transactions`)[0].n, txBefore + 1);
  assert.equal((await db`select count(*)::int as n from public.payments where transaction_id=${row.transaction_id}`)[0].n, 1);
  const expected = { reservation_id: id, transaction_id: row.transaction_id, transaction_number: row.transaction_number,
    status: 'CONVERTED', guest_request: 'Kasur tambahan\nLantai bawah' };
  for (const actor of [owner, reception, supervisor]) {
    assert.deepEqual((await act(actor, tx => read(tx, { transaction: row.transaction_id })))[0].result, expected);
    assert.deepEqual((await act(actor, tx => read(tx, { reservation: id })))[0].result, expected);
  }
  const stray = randomUUID();
  assert.deepEqual((await act(owner, tx => read(tx, { transaction: stray })))[0].result,
    { reservation_id: null, transaction_id: stray, transaction_number: null, status: null, guest_request: null });
  await assert.rejects(act(owner, tx => read(tx, {})), { code: '22023' });
  await assert.rejects(act(owner, tx => read(tx, { reservation: id, transaction: row.transaction_id })), { code: '22023' });
  // Replay after conversion returns the converted Reservasi with the same request.
  const [late] = await act(reception, tx => create(tx, id, 'Kasur tambahan\nLantai bawah'));
  assert.equal(late.result.status, 'CONVERTED');
  assert.equal(late.result.transaction_number, row.transaction_number);
  console.log('PASS conversion keeps the request linked to the Booking; safe reads by reservation and transaction');

  // Access: housekeeping, anon and banned users are refused; private tables stay closed.
  for (const [actor, role] of [[hk, 'authenticated'], ['', 'anon']]) {
    await assert.rejects(act(actor, tx => read(tx, { reservation: id }), role), { code: '42501' });
    await assert.rejects(act(actor, tx => create(tx, randomUUID(), 'x', { where: room2 }), role), { code: '42501' });
    await assert.rejects(act(actor, tx => tx`select guest_request from public.reservation_offers`, role), { code: '42501' });
  }
  await assert.rejects(act(reception, tx => tx`select reservation_offer_private.guest_request_text('x')`), { code: '42501' });
  await assert.rejects(act(reception, tx => tx`update public.reservation_offers set guest_request='x'`), { code: '42501' });
  await db`update auth.users set banned_until='2999-01-01' where id=${supervisor}`;
  await assert.rejects(act(supervisor, tx => read(tx, { reservation: id })), { code: '42501' });
  void trainee;
  console.log('PASS access control for both RPCs');
}, { combined: true });
console.log('PASS reservation guest request backend');
