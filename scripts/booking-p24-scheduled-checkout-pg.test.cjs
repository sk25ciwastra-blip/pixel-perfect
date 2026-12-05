const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('/tmp/BTRD25-pdf-db-test/node_modules/@electric-sql/pglite');

// Synthetic database only. Never connects to LIVE or STAGING.
const script = fs.readFileSync(path.resolve(__dirname, '../supabase/pending/20261205_booking_p24_follow_scheduled_checkout.sql'), 'utf8');
const ddl = script.match(/CREATE OR REPLACE FUNCTION public\.check_in_booking\(_transaction_id uuid\)[\s\S]*?\$function\$;/)?.[0];
assert(ddl, 'Expected complete reviewed P24 Booking RPC definition');
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const now = Date.now();
const hours = h => new Date(now + h * 3600000);
const setup = [
  'CREATE SCHEMA IF NOT EXISTS auth',
  "CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT ''00000000-0000-4000-8000-000000000011''::uuid'",
  'CREATE TABLE public.rooms (id uuid PRIMARY KEY, status text, active boolean)',
  'CREATE TABLE public.packages (id uuid PRIMARY KEY, name text, time_mode text, duration_minutes integer, active boolean)',
  'CREATE TABLE public.transactions (id uuid PRIMARY KEY, transaction_number text, guest_id uuid, room_id uuid, package_id uuid, status text, price_snapshot numeric, day_mode text, scheduled_check_in timestamptz, scheduled_check_out timestamptz, started_at timestamptz, ends_at timestamptz)',
  'CREATE TABLE public.payments (transaction_id uuid, amount numeric)',
  "CREATE FUNCTION public.finance_is_booking_operator(uuid) RETURNS boolean LANGUAGE sql AS 'SELECT true'",
  'CREATE FUNCTION public.calculate_package_stay_times(_package_id uuid,_started_at timestamptz) RETURNS TABLE(ends_at timestamptz) LANGUAGE sql AS $$ SELECT (_started_at + make_interval(mins => p.duration_minutes))::timestamptz FROM public.packages p WHERE p.id=_package_id $$'
].join(';\n')+';';

test('Booking P24 follows scheduled checkout; P12/P2 retain original timing', async () => {
  const db = new PGlite();
  try {
    await db.exec(setup);
    await db.exec(ddl);
    const packages = [
      { num: 1, name: 'Paket 24 Jam', mode: 'duration', mins: 1440, end: hours(22) },
      { num: 2, name: 'Paket 12 Jam', mode: 'duration', mins: 720, end: hours(10) },
      { num: 3, name: 'Paket 2 Jam', mode: 'duration_midnight_cap', mins: 120, end: hours(1) },
    ];
    for (const p of packages) {
      await db.query('INSERT INTO public.packages VALUES ($1,$2,$3,$4,true)', [uuid(100+p.num),p.name,p.mode,p.mins]);
      await db.query('INSERT INTO public.rooms VALUES ($1,$2,true)', [uuid(200+p.num),'ready']);
      await db.query("INSERT INTO public.transactions (id,transaction_number,guest_id,room_id,package_id,status,price_snapshot,day_mode,scheduled_check_in,scheduled_check_out) VALUES ($1,$2,$3,$4,$5,'booking',120000,'weekend',$6,$7)",
        [uuid(300+p.num),'BTRDTRX-TEST-'+p.num,uuid(400+p.num),uuid(200+p.num),uuid(100+p.num),hours(-2).toISOString(),p.end.toISOString()]);
      await db.query('INSERT INTO public.payments VALUES ($1,120000)', [uuid(300+p.num)]);
      const result=await db.query('SELECT public.check_in_booking($1::uuid) AS number', [uuid(300+p.num)]);
      assert.equal(result.rows[0].number,'BTRDTRX-TEST-'+p.num);
      const saved=await db.query('SELECT EXTRACT(epoch FROM (ends_at - started_at)) AS seconds, ends_at, scheduled_check_out, status FROM public.transactions WHERE id=$1',[uuid(300+p.num)]);
      assert.equal(saved.rows[0].status,'check_in');
      if (p.num===1) {
        assert(Math.abs(Date.parse(saved.rows[0].ends_at)-Date.parse(saved.rows[0].scheduled_check_out))<1000, 'P24 must end at the agreed Booking checkout');
        assert(Number(saved.rows[0].seconds)<86400,'Late P24 arrival must not extend deadline');
      } else if (p.num===2) {
        assert(Math.abs(Number(saved.rows[0].seconds)-43200)<2,'P12 must remain actual+12h');
      } else {
        assert(Number(saved.rows[0].seconds)<=3602,'P2 cannot exceed booked checkout');
      }
    }
  } finally { await db.close(); }
});

test('Migration has strict drift protection, preserves payments and non-P24 rules', () => {
  assert.match(script,/expected a869ffdcfc3057bfb75c3a3c5f18d101/);
  assert.match(script,/selected_package\.name = 'Paket 24 Jam'/);
  assert.match(script,/THEN selected_transaction\.scheduled_check_out/);
  assert.match(script,/WHEN selected_package\.time_mode = 'duration' THEN t\.ends_at/);
  assert.doesNotMatch(script,/UPDATE public\.payments/i);
  assert.doesNotMatch(script,/DELETE FROM public\.transactions/i);
});
