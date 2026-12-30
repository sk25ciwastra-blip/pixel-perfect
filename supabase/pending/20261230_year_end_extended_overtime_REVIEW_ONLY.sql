-- OWNER APPROVAL REQUIRED. No historical DML. Apply only through the migration
-- workflow after backup, restore readiness, CI review and explicit approval.
-- Current LIVE function bodies audited read-only 30 Dec 2026.
BEGIN;
DO $patch$
DECLARE
  target regprocedure;
  old_body text;
  new_body text;
  definition text;
  metadata_before jsonb;
  metadata_after jsonb;
  item record;
  edit record;
  found_count integer;
BEGIN
  -- Preflight ALL signatures before any DDL, rejecting any drift.
  FOR item IN SELECT * FROM (VALUES
    ('booking_revision_private.revise(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)', 'f4f5b155edff2f813fcf2b7c72ab1127', 'b065d90abf3a83ee669d9e58f559fbe0'),
    ('booking_revision_private.revise_owner(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)', '5cf1d22cf07a8822b397daf3b32df18a', 'cbac533e4892d6ed0583d709327305d5'),
    ('public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)', '42aeee538019d33501304ef283a90cd7', '96f7015fe2f0911d4d78a831f3699e8b'),
    ('public.quote_stay_time_action(uuid,text,uuid)', '4605e45f1d84ab437ba5b5d65c6c20fe', '1e92fa95daff05d33f1c1cf563aa59a4'),
    ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '9d0851e731a67e02d638df53d985c70f', '94e8f67675d972db337fe34c77063063'),
    ('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)', 'bb9d0db4dc136b38c3864ecc0da6282a', '37cf3ae40e6bc820bb4ce9d0de76e760'),
    ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '9cdf795a88ee3f281f1b1aa8e08affcb', '886957ed5d0831da495cc881817f4c5d')
  ) AS p(signature,before_hash,after_hash) LOOP
    target := to_regprocedure(item.signature);
    IF target IS NULL OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=target) IS DISTINCT FROM item.before_hash THEN
      RAISE EXCEPTION 'Year-end pricing preflight mismatch: %', item.signature;
    END IF;
  END LOOP;
  FOR item IN SELECT * FROM (VALUES
    ('booking_revision_private.revise(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)', 'b065d90abf3a83ee669d9e58f559fbe0', $edits$[{"old":"2027-01-01 05:00:00+07","newval":"2027-01-02 00:00:00+07","count":2}]$edits$::jsonb),
    ('booking_revision_private.revise_owner(uuid,uuid,uuid,timestamp with time zone,jsonb,text,text)', 'cbac533e4892d6ed0583d709327305d5', $edits$[{"old":"2027-01-01 05:00:00+07","newval":"2027-01-02 00:00:00+07","count":2}]$edits$::jsonb),
    ('public.commit_limited_walkin(uuid,boolean,text,uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,uuid,text,uuid,integer)', '96f7015fe2f0911d4d78a831f3699e8b', $edits$[{"old":"2027-01-01 05:00:00+07","newval":"2027-01-02 00:00:00+07","count":2}]$edits$::jsonb),
    ('public.quote_stay_time_action(uuid,text,uuid)', '1e92fa95daff05d33f1c1cf563aa59a4', $edits$[{"old":"GREATEST(required_hours-paid_hours,0)*50000","newval":"GREATEST(required_hours-paid_hours,0)*(CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END)","count":1},{"old":"SELECT CASE stay.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END","newval":"SELECT reservation_offer_private.year_end_room_price(priced.duration_minutes, pr.pricing_group, stay.ends_at, CASE stay.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END)","count":1}]$edits$::jsonb),
    ('public.resolve_stay_time_action(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '94e8f67675d972db337fe34c77063063', $edits$[{"old":"additional_hours * 50000","newval":"additional_hours * (CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END)","count":1},{"old":"'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'replayed',true","newval":"'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'hours_billed',existing.hours_billed,'replayed',true","count":1},{"old":"SELECT CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END","newval":"SELECT reservation_offer_private.year_end_room_price(package_record.duration_minutes, pr.pricing_group, stay.ends_at, CASE WHEN stay.day_mode='weekday' THEN pr.weekday_price ELSE pr.weekend_price END)","count":1}]$edits$::jsonb),
    ('reservation_offer_private.year_end_room_price(integer,text,timestamp with time zone,numeric)', '37cf3ae40e6bc820bb4ce9d0de76e760', $edits$[{"old":"2027-01-01 05:00:00+07","newval":"2027-01-02 00:00:00+07","count":1}]$edits$::jsonb),
    ('stay_actions_private.extend_stay(uuid,text,uuid,numeric,jsonb,uuid,uuid)', '886957ed5d0831da495cc881817f4c5d', $edits$[{"old":"additional_hours * 50000","newval":"additional_hours * (CASE WHEN stay.ends_at + interval '15 minutes' >= timestamptz '2026-12-31 00:00:00+07' AND stay.ends_at + interval '15 minutes' < timestamptz '2027-01-02 00:00:00+07' THEN 70000 ELSE 50000 END)","count":1},{"old":"'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'replayed',true","newval":"'new_deadline',existing.deadline_after,'payment_ids',existing.payment_ids,'hours_billed',existing.hours_billed,'replayed',true","count":1}]$edits$::jsonb)
  ) AS p(signature,after_hash,edits) LOOP
    target := to_regprocedure(item.signature);
    SELECT prosrc, pg_get_functiondef(oid), to_jsonb(pg_proc)-'prosrc' INTO old_body,definition,metadata_before
      FROM pg_proc WHERE oid=target;
    new_body := old_body;
    FOR edit IN SELECT * FROM jsonb_to_recordset(item.edits) AS e("old" text,newval text,count integer) LOOP
      found_count := (length(new_body)-length(replace(new_body,edit.old,'')))/length(edit.old);
      IF found_count <> edit.count THEN RAISE EXCEPTION 'Unexpected match count: %', item.signature; END IF;
      new_body := replace(new_body,edit.old,edit.newval);
      definition := replace(definition,edit.old,edit.newval);
    END LOOP;
    IF md5(new_body) IS DISTINCT FROM item.after_hash THEN
      RAISE EXCEPTION 'Unexpected prospective function body: %', item.signature;
    END IF;
    EXECUTE definition;
    SELECT prosrc,to_jsonb(pg_proc)-'prosrc' INTO old_body,metadata_after FROM pg_proc WHERE oid=target;
    IF old_body IS DISTINCT FROM new_body OR metadata_after IS DISTINCT FROM metadata_before THEN
      RAISE EXCEPTION 'Function body or privileges/metadata changed unexpectedly: %', item.signature;
    END IF;
  END LOOP;
END $patch$;
COMMIT;
