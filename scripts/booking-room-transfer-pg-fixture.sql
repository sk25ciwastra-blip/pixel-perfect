-- Isolated PostgreSQL fixture. NOT for LIVE. All data are synthetic.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
CREATE FUNCTION public.finance_is_booking_operator(uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT $1='11111111-1111-4111-8111-111111111111'::uuid $$;
CREATE FUNCTION public.finance_training_is_restricted(uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT $1='99999999-9999-4999-8999-999999999999'::uuid $$;
CREATE TABLE public.rooms (
 id uuid PRIMARY KEY,room_number text NOT NULL,room_type_id uuid NOT NULL,
 active boolean NOT NULL,status text NOT NULL
);
CREATE TABLE public.packages (id uuid PRIMARY KEY,active boolean NOT NULL,time_mode text,duration_minutes integer);
CREATE TABLE public.transactions (
 id uuid PRIMARY KEY,transaction_number text NOT NULL,room_id uuid NOT NULL,
 status text NOT NULL,started_at timestamptz,checked_out_at timestamptz,
 scheduled_check_in timestamptz,scheduled_check_out timestamptz,
 package_id uuid,price_snapshot numeric
);
CREATE TABLE public.payments (transaction_id uuid NOT NULL,amount numeric NOT NULL);
CREATE TABLE public.activity_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid,action text NOT NULL,entity_type text NOT NULL,entity_id uuid,description text,
 created_at timestamptz DEFAULT now()
);
