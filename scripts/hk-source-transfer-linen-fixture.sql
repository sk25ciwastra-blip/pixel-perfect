-- Extend the existing isolated source-transfer fixture ONLY. Never run against LIVE.
CREATE TABLE auth.users(id uuid PRIMARY KEY);
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000004');
ALTER TABLE public.rooms ADD COLUMN room_number text;
ALTER TABLE public.employees ADD COLUMN position public.employee_position;
ALTER TABLE public.transactions ADD COLUMN started_at timestamptz;
CREATE TABLE public.housekeeping_maintenance(
 id uuid PRIMARY KEY,work_type text,room_id uuid,location_code text,performed_at timestamptz,
 operational_date date,performed_by uuid,performed_by_name text,recorded_by uuid,
 recorded_by_name text,note text,created_at timestamptz DEFAULT now()
);
INSERT INTO public.employees(user_id,name,active,position)
VALUES ('00000000-0000-0000-0000-000000000002','HK Simulasi',true,'housekeeping');

-- Only the synthetic stub uses _uid; recreate the exact captured _user_id signature.
DROP FUNCTION public.can_housekeeping(uuid);
