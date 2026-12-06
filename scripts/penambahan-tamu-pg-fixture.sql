-- Disposable PostgreSQL fixture for 6 Dec Owner post-booking/check-in extra guest rule.
-- No LIVE database, secrets or Supabase project references.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;

CREATE FUNCTION public.finance_is_booking_operator(uuid) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT $1='11111111-1111-4111-8111-111111111111'::uuid OR $1='22222222-2222-4222-8222-222222222222'::uuid $$;
CREATE FUNCTION public.finance_is_owner_or_supervisor(uuid) RETURNS boolean LANGUAGE sql STABLE AS
  $owner$ SELECT $1='33333333-3333-4333-8333-333333333333'::uuid $owner$;
CREATE FUNCTION public.finance_training_is_restricted(uuid) RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT $1='22222222-2222-4222-8222-222222222222'::uuid $$;
CREATE FUNCTION public.finance_commission_at(timestamptz)
RETURNS TABLE(mode text,rate numeric,per_room_amount numeric,rounding_rule text)
LANGUAGE sql STABLE AS $$ SELECT 'PERCENTAGE'::text,7::numeric,0::numeric,'FLOOR_RP1000'::text $$;

CREATE TABLE public.room_types(id uuid PRIMARY KEY,name text,pricing_group text,active boolean NOT NULL DEFAULT true);
CREATE TABLE public.rooms(
 id uuid PRIMARY KEY,room_number text NOT NULL,room_type_id uuid NOT NULL REFERENCES public.room_types(id),
 active boolean NOT NULL,status text NOT NULL
);
CREATE TABLE public.packages (
 id uuid PRIMARY KEY,active boolean NOT NULL,time_mode text,duration_minutes int
);
CREATE TABLE public.package_room_type_prices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),package_id uuid NOT NULL REFERENCES public.packages(id),
 pricing_group text NOT NULL,weekday_price numeric NOT NULL,weekend_price numeric NOT NULL,
 UNIQUE(package_id,pricing_group)
);
CREATE TABLE public.transactions(
 id uuid PRIMARY KEY,transaction_number text NOT NULL,
 room_id uuid NOT NULL REFERENCES public.rooms(id),status text NOT NULL,
 started_at timestamptz,checked_out_at timestamptz,
 scheduled_check_in timestamptz,scheduled_check_out timestamptz,
 ends_at timestamptz,package_id uuid REFERENCES public.packages(id),
 price_snapshot numeric,day_mode text,
 commission_mode_snapshot text,commission_rate_snapshot numeric,commission_rounding_snapshot text,
 demo_archived_at timestamptz,guest_count int NOT NULL DEFAULT 2,
 extra_guest_count int NOT NULL DEFAULT 0,extra_guest_unit_price numeric NOT NULL DEFAULT 50000,
 extra_guest_charge numeric NOT NULL DEFAULT 0
);
CREATE TABLE public.finance_cash_sessions (
 id uuid PRIMARY KEY,opened_by uuid NOT NULL,status text NOT NULL
);
CREATE TABLE public.finance_charge_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),idempotency_key uuid UNIQUE NOT NULL,
 transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 kind text NOT NULL CONSTRAINT finance_charge_events_kind_check CHECK (kind IN ('extend','overtime')),
 amount numeric NOT NULL CHECK (amount>0),processed_by uuid NOT NULL,
 commission_mode text NOT NULL,commission_rate numeric NOT NULL,commission_per_room_amount numeric NOT NULL,
 commission_rounding text NOT NULL,commission_recipient uuid,created_at timestamptz DEFAULT now()
);
CREATE TABLE public.payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),transaction_id uuid NOT NULL REFERENCES public.transactions(id),
 amount numeric NOT NULL CHECK(amount>0),method text NOT NULL CHECK(method IN ('Cash','QRIS','Transfer')),
 kind text NOT NULL CHECK(kind IN ('payment','dp')),recorded_by uuid NOT NULL,
 idempotency_key uuid UNIQUE,cash_session_id uuid REFERENCES public.finance_cash_sessions(id),
 charge_event_id uuid REFERENCES public.finance_charge_events(id),created_at timestamptz DEFAULT now()
);
CREATE TABLE public.activity_logs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,action text,entity_type text,
 entity_id uuid,description text,created_at timestamptz DEFAULT now()
);
CREATE FUNCTION public.enforce_test_payment_session()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_setting('test.fail_payment',true) = 'yes'
 THEN RAISE EXCEPTION 'INJECTED PAYMENT FAILURE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.finance_cash_sessions s
   WHERE s.id=NEW.cash_session_id AND s.opened_by=NEW.recorded_by AND s.status='OPEN')
 THEN RAISE EXCEPTION 'Sesi kas tidak aktif untuk pembayaran'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER enforce_test_payment_session BEFORE INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.enforce_test_payment_session();

INSERT INTO public.room_types(id,name,pricing_group) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','Standard','standard'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','Superior A','superior'),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','Deluxe','deluxe');
INSERT INTO public.rooms(id,room_number,room_type_id,active,status) VALUES
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb001','01','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb002','02','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb003','03','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb004','04','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb005','05','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',true,'dirty'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb006','06','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',true,'occupied'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb007','07','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb008','08','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',true,'ready'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb009','09','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',true,'ready');
INSERT INTO public.packages VALUES('cccccccc-cccc-4ccc-8ccc-cccccccccccc',true,'duration',1440);
INSERT INTO public.package_room_type_prices(package_id,pricing_group,weekday_price,weekend_price) VALUES
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','standard',120000,150000),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','superior',170000,190000),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','deluxe',240000,260000);
INSERT INTO public.finance_cash_sessions VALUES
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','OPEN');
-- Booking and stay used in separate subtransaction tests.
INSERT INTO public.transactions(
 id,transaction_number,room_id,status,scheduled_check_in,scheduled_check_out,package_id,price_snapshot,day_mode,
 commission_mode_snapshot,commission_rate_snapshot,commission_rounding_snapshot
) VALUES(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1','BTRDTRX-900001',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb001','booking',
 '2035-12-03T09:00:00+07','2035-12-04T09:00:00+07',
 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',120000,'weekday','PERCENTAGE',7,'FLOOR_RP1000'
);
INSERT INTO public.transactions(
 id,transaction_number,room_id,status,started_at,ends_at,package_id,price_snapshot,day_mode,
 commission_mode_snapshot,commission_rate_snapshot,commission_rounding_snapshot
) VALUES(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2','BTRDTRX-900002',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb006','check_in',now()-interval '1 hour',now()+interval '12 hours',
 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',170000,'weekday','PERCENTAGE',7,'FLOOR_RP1000'
);
-- A future booking in target 09 blocks an active stay ending tomorrow.
INSERT INTO public.transactions(
 id,transaction_number,room_id,status,scheduled_check_in,scheduled_check_out,package_id,price_snapshot,day_mode
) VALUES(
 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3','BTRDTRX-900003',
 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbb009','booking',
 now()+interval '2 hours',now()+interval '1 day',
 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',240000,'weekday'
);

-- Initial historical payments. A later add must never overwrite them.
UPDATE public.transactions SET guest_count=3,extra_guest_count=1,extra_guest_charge=50000
 WHERE transaction_number='BTRDTRX-900002';
UPDATE public.transactions SET guest_count=1 WHERE transaction_number='BTRDTRX-900003';
INSERT INTO public.payments(transaction_id,amount,method,kind,recorded_by,cash_session_id)
VALUES
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',60000,'Cash','dp',
  '11111111-1111-4111-8111-111111111111','dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
 ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',170000,'QRIS','payment',
  '11111111-1111-4111-8111-111111111111','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
