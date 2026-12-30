-- Exact audited quote function, synthetic fixture only.
CREATE OR REPLACE FUNCTION stay_actions_private.quote(_transaction_id uuid, _package_id uuid, _target_room_id uuid, _add_count integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
 t public.transactions%ROWTYPE; source public.rooms%ROWTYPE; target public.rooms%ROWTYPE;
 p public.packages%ROWTYPE; source_group text; target_group text; base_rate numeric; target_rate numeric;
 move_fee numeric:=0; extend_fee numeric:=0; guest_fee numeric:=0; deadline timestamptz; src_rank int; dst_rank int;
BEGIN
 IF auth.uid() IS NULL OR NOT public.finance_is_booking_operator(auth.uid())
 OR public.finance_training_is_restricted(auth.uid()) THEN RAISE EXCEPTION 'Akses ditolak'; END IF;
 SELECT * INTO t FROM public.transactions WHERE id=_transaction_id;
 IF NOT FOUND OR t.status<>'check_in' OR t.checked_out_at IS NOT NULL OR t.ends_at IS NULL
 OR t.day_mode NOT IN ('weekday','weekend') OR to_jsonb(t)->>'demo_archived_at' IS NOT NULL THEN RAISE EXCEPTION 'Check-in aktif tidak tersedia'; END IF;
 IF _add_count IS NULL OR _add_count<0 OR t.guest_count<1 OR t.guest_count+_add_count>20 THEN RAISE EXCEPTION 'Jumlah tamu tidak valid'; END IF;
 IF _package_id IS NULL AND _target_room_id IS NULL AND _add_count=0 THEN RAISE EXCEPTION 'Pilih minimal satu tindakan'; END IF;
 SELECT * INTO source FROM public.rooms WHERE id=t.room_id AND active AND status='occupied';
 IF NOT FOUND THEN RAISE EXCEPTION 'Kamar asal tidak aktif atau tidak ditempati'; END IF;
 SELECT rt.pricing_group INTO source_group FROM public.room_types rt WHERE rt.id=source.room_type_id AND rt.active;
 target:=source; target_group:=source_group;
 IF _target_room_id IS NOT NULL THEN
   IF _target_room_id=t.room_id THEN RAISE EXCEPTION 'Pilih kamar berbeda'; END IF;
   SELECT * INTO target FROM public.rooms WHERE id=_target_room_id AND active AND status='ready';
   IF NOT FOUND THEN RAISE EXCEPTION 'Kamar tujuan wajib READY'; END IF;
   SELECT rt.pricing_group INTO target_group FROM public.room_types rt WHERE rt.id=target.room_type_id AND rt.active;
 END IF;
 src_rank:=CASE source_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
 dst_rank:=CASE target_group WHEN 'standard' THEN 1 WHEN 'superior' THEN 2 WHEN 'deluxe' THEN 3 END;
 IF src_rank IS NULL OR dst_rank IS NULL THEN RAISE EXCEPTION 'Tipe kamar tanpa kelompok tarif resmi'; END IF;
 deadline:=t.ends_at;
 IF _package_id IS NOT NULL THEN
   SELECT * INTO p FROM public.packages WHERE id=_package_id AND active AND duration_minutes>0 AND time_mode IN ('duration','duration_midnight_cap');
   IF NOT FOUND THEN RAISE EXCEPTION 'Paket Extend tidak tersedia'; END IF;
   SELECT reservation_offer_private.year_end_room_price(p.duration_minutes, pr.pricing_group, t.ends_at, CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO extend_fee
   FROM public.package_room_type_prices pr WHERE pr.package_id=p.id AND pr.pricing_group=target_group;
   IF extend_fee IS NULL OR extend_fee<=0 THEN RAISE EXCEPTION 'Tarif Extend tidak tersedia'; END IF;
   deadline:=t.ends_at+make_interval(mins=>p.duration_minutes);
   IF p.time_mode='duration_midnight_cap' AND deadline>((date_trunc('day',t.ends_at AT TIME ZONE 'Asia/Jakarta')+interval '1 day') AT TIME ZONE 'Asia/Jakarta') THEN RAISE EXCEPTION 'Paket Extend dibatasi tengah malam WIB'; END IF;
   IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Pilih durasi Extend yang lebih panjang'; END IF;
 END IF;
 IF _target_room_id IS NOT NULL THEN
   IF deadline<=clock_timestamp() THEN RAISE EXCEPTION 'Waktu menginap habis; pilih Extend'; END IF;
   SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id),pr.pricing_group,COALESCE(t.scheduled_check_in,t.started_at),CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO base_rate
   FROM public.package_room_type_prices pr WHERE pr.package_id=t.package_id AND pr.pricing_group=source_group;
   SELECT reservation_offer_private.year_end_room_price((SELECT pkg.duration_minutes FROM public.packages pkg WHERE pkg.id=pr.package_id),pr.pricing_group,COALESCE(t.scheduled_check_in,t.started_at),CASE t.day_mode WHEN 'weekday' THEN pr.weekday_price ELSE pr.weekend_price END) INTO target_rate
   FROM public.package_room_type_prices pr WHERE pr.package_id=t.package_id AND pr.pricing_group=target_group;
   IF base_rate IS NULL OR target_rate IS NULL OR base_rate<=0 OR target_rate<=0 THEN RAISE EXCEPTION 'Tarif perpindahan tidak tersedia'; END IF;
   IF _package_id IS NULL THEN move_fee:=15000+CASE WHEN dst_rank>src_rank THEN GREATEST(target_rate-base_rate,0) ELSE 0 END; END IF;
 END IF;
 IF (_target_room_id IS NOT NULL OR _package_id IS NOT NULL) AND EXISTS (
   SELECT 1 FROM public.transactions o WHERE o.room_id=target.id AND o.id<>t.id AND
   (o.status='check_in' OR (o.status='booking' AND
    (o.scheduled_check_in IS NULL OR o.scheduled_check_out IS NULL OR o.scheduled_check_out<=o.scheduled_check_in OR
      (o.scheduled_check_in<deadline AND o.scheduled_check_out>CASE WHEN _target_room_id IS NULL THEN t.ends_at ELSE LEAST(clock_timestamp(),t.ends_at) END))))
 ) THEN RAISE EXCEPTION 'Jadwal kamar bertabrakan'; END IF;
 IF _add_count>0 THEN
   IF t.extra_guest_count IS DISTINCT FROM GREATEST(t.guest_count-2,0) OR t.extra_guest_charge IS DISTINCT FROM GREATEST(t.guest_count-2,0)*50000 OR t.extra_guest_unit_price IS DISTINCT FROM 50000 THEN RAISE EXCEPTION 'Data biaya tamu perlu audit Owner'; END IF;
   guest_fee:=(GREATEST(t.guest_count+_add_count-2,0)-GREATEST(t.guest_count-2,0))*50000;
 END IF;
 RETURN jsonb_build_object('transaction_id',t.id,'room_id',t.room_id,'target_room_id',_target_room_id,'package_id',_package_id,'add_count',_add_count,
 'guest_count',t.guest_count,'old_deadline',t.ends_at,'new_deadline',deadline,'invoice_before',t.price_snapshot,
 'move_fee',move_fee,'extend_fee',extend_fee,'guest_fee',guest_fee,'total',move_fee+extend_fee+guest_fee);
END $$;
