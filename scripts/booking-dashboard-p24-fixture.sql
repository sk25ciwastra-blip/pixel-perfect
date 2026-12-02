-- Disposable PostgreSQL ONLY: minimum objects for real check_in_booking.
-- Do not run in Lovable Cloud. No financial/operational user data.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT '11111111-1111-4111-8111-111111111111'::uuid $$;
CREATE FUNCTION public.finance_is_booking_operator(uuid) RETURNS boolean LANGUAGE sql AS
  $$ SELECT true $$;
CREATE TABLE public.rooms (id uuid PRIMARY KEY,active boolean,status text);
CREATE TABLE public.packages (
  id uuid PRIMARY KEY,name text,active boolean,time_mode text,
  duration_minutes integer,checkin_start_time time,checkin_end_time time,checkout_time time
);
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY,transaction_number text,guest_id uuid,room_id uuid,package_id uuid,
  status text,price_snapshot numeric,day_mode text,scheduled_check_in timestamptz,
  scheduled_check_out timestamptz,started_at timestamptz,ends_at timestamptz
);
CREATE TABLE public.payments (transaction_id uuid,amount numeric);
CREATE FUNCTION public.check_in_booking(uuid) RETURNS text LANGUAGE sql AS $$ SELECT ''::text $$;
