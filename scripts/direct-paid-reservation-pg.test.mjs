import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { withOfferFixture } from './fixtures/issue-140-offers-pg.mjs';

await withOfferFixture(async ({db, act, quote, transition, owner, reception, supervisor, hk, trainee, room, room2, pack, cash}) => {
  await db.unsafe(await readFile('supabase/pending/20261226_reservation_guest_request.sql','utf8'));
  await db.unsafe(await readFile('supabase/pending/20261226_direct_paid_reservation.sql','utf8'));
  const start = '2099-12-01T15:00:00+07:00';
  const base = {id:randomUUID(), room, phone:'081200012345', start,
    end:new Date(Date.parse(start)+7200000).toISOString(), total:100001,
    count:2, payments:[{method:'Cash',amount:50001}], cash, request:' Lantai bawah '};
  const day = async date => (await db`select public.get_operational_day_mode((${date}::timestamptz at time zone 'Asia/Jakarta')::date) as day`)[0].day;
  const book = async (actor, args, role='authenticated') => {
    const a={...base,...args};
    const season=await day(a.start);
    return (await act(actor,tx=>tx`select public.create_direct_paid_reservation(
      ${a.id},${a.room},${pack},'Tamu Uji',${a.phone},'Alamat Uji',
      ${a.start},${a.end},${season},${a.total},${a.count},${tx.json(a.payments)}::jsonb,${a.cash},${a.request}) as result`,role))[0].result;
  };
  const read = (actor,id) => act(actor,tx=>tx`select public.read_reservation_guest_request(null,${id}) as result`);
  assert.equal((await act(reception,tx=>tx`select public.direct_paid_reservation_ready() ready`))[0].ready,true);
  assert.equal((await act(trainee,tx=>tx`select public.direct_paid_reservation_ready() ready`))[0].ready,false);
  const initial=await book(reception,{});
  assert.deepEqual(await book(reception,{}),initial);
  assert.equal((await read(owner,initial.transaction_id))[0].result.guest_request,'Lantai bawah');
  assert.equal((await db`select count(*)::int n from public.payments where transaction_id=${initial.transaction_id}`)[0].n,1);
  assert.equal((await db`select count(*)::int n from public.reservation_offers`)[0].n,0);
  await assert.rejects(book(reception,{request:'Berubah'}),/sudah dipakai/);
  await assert.rejects(book(supervisor,{}),/sudah dipakai/);
  await assert.rejects(book(reception,{id:randomUUID(),phone:'081200012346'}),/bentrok/);
  console.log('PASS direct single DP, official booking, replay, no offer and request read');
  const full={id:randomUUID(),room:room2,phone:'081200012347',request:null,
    payments:[{method:'QRIS',amount:60000},{method:'Transfer',amount:40001}]};
  const combined=await book(reception,full);
  assert.deepEqual(await book(reception,full),combined);
  assert.equal((await db`select count(*)::int n from public.payments where transaction_id=${combined.transaction_id}`)[0].n,2);
  assert.equal((await read(reception,combined.transaction_id))[0].result.guest_request,null);
  console.log('PASS full combined payment and replay');
  const nextStart='2099-12-03T15:00:00+07:00', nextEnd=new Date(Date.parse(nextStart)+7200000).toISOString();
  const next={start:nextStart,end:nextEnd,phone:'081200012348'};
  for (const [bad,error] of [
    [{payments:[{method:'Cash',amount:50000}]},/minimum DP/],
    [{payments:[{method:'Cash',amount:100002}]},/nominal/],
    [{cash:null},/tidak valid/],
    [{cash:randomUUID()},/foreign key/],
    [{total:100000},/Tarif atau jadwal/],
    [{request:'x'.repeat(101)},/maksimal 100/],
  ]) {
    const id=randomUUID();
    await assert.rejects(book(reception,{...next,id,...bad}),error);
    assert.equal((await db`select count(*)::int n from reservation_offer_private.direct_booking_requests where id=${id}`)[0].n,0);
  }
  assert.equal((await db`select count(*)::int n from public.transactions`)[0].n,2);
  assert.equal((await db`select count(*)::int n from public.payments`)[0].n,3);
  for (const [actor,role] of [[hk,'authenticated'],[trainee,'authenticated'],['','anon']]) {
    await assert.rejects(book(actor,{...next,id:randomUUID()},role),{code:'42501'});
  }
  await assert.rejects(act(reception,tx=>tx`select * from reservation_offer_private.direct_booking_requests`),{code:'42501'});
  console.log('PASS invalid amount/session/price/request rollback and ACL');
  const old=randomUUID();
  await act(reception,tx=>quote(tx,old,'081200012349','2099-12-04T15:00:00+07:00'));
  const oldConverted=(await act(reception,tx=>transition(tx,old)))[0].result;
  assert.equal(oldConverted.status,'CONVERTED');
  assert.equal((await act(owner,tx=>tx`select public.read_reservation_guest_request(${old},null) as result`))[0].result.reservation_id,old);
  console.log('PASS historical offer conversion and reader preserved');
  const racingStart='2099-12-05T15:00:00+07:00';
  const racing={id:randomUUID(),start:racingStart,end:new Date(Date.parse(racingStart)+7200000).toISOString(),
    phone:'081200012350',request:'Uji retry'};
  const race=await Promise.all([book(reception,racing),book(reception,racing)]);
  assert.deepEqual(race[0],race[1]);
  assert.equal((await db`select count(*)::int n from public.payments where transaction_id=${race[0].transaction_id}`)[0].n,1);
  const conflictStart='2099-12-06T15:00:00+07:00';
  const conflict={start:conflictStart,end:new Date(Date.parse(conflictStart)+7200000).toISOString(),room:room2};
  const collision=await Promise.allSettled([book(reception,{...conflict,id:randomUUID(),phone:'081200012351'}),
    book(supervisor,{...conflict,id:randomUUID(),phone:'081200012352'})]);
  assert.equal(collision.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(collision.filter(r=>r.status==='rejected').length,1);
  console.log('PASS concurrent retry and competing room booking');

}, {combined:true});
