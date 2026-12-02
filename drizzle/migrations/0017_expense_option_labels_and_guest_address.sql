-- B25 2026-12-03: audit-safe option label aliases and guest-address reuse.
-- ADDITIVE: no UPDATE/DELETE to existing expense or guest rows during migration.
CREATE TABLE IF NOT EXISTS public.finance_expense_option_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('jenis','keperluan')),
  old_name text NOT NULL CHECK (length(btrim(old_name)) BETWEEN 1 AND 60),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS finance_expense_alias_kind_name_unique
  ON public.finance_expense_option_aliases(kind, lower(btrim(old_name)));
CREATE INDEX IF NOT EXISTS finance_expense_alias_option_idx
  ON public.finance_expense_option_aliases(option_id);
ALTER TABLE public.finance_expense_option_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_expense_option_aliases FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.finance_expense_option_aliases TO authenticated;
DROP POLICY IF EXISTS finance_expense_alias_read ON public.finance_expense_option_aliases;
CREATE POLICY finance_expense_alias_read
  ON public.finance_expense_option_aliases FOR SELECT TO authenticated
  USING (public.can_operate(auth.uid()) OR public.has_role(auth.uid(),'owner'::public.app_role)
    OR public.has_employee_position(auth.uid(),ARRAY['supervisor'::public.employee_position]));

CREATE OR REPLACE FUNCTION public.rename_finance_expense_option(
  _id uuid, _kind text, _new_name text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $body$
DECLARE
  original public.finance_expense_options;
  proposed text := btrim(_new_name);
  prior uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'owner'::public.app_role) THEN
    RAISE EXCEPTION 'Hanya Owner yang dapat mengedit pilihan Pengeluaran' USING ERRCODE='42501';
  END IF;
  IF _kind NOT IN ('jenis','keperluan') OR proposed IS NULL OR length(proposed) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Jenis atau nama pilihan tidak valid' USING ERRCODE='22023';
  END IF;
  -- One Owner edit at a time, even for two distinct options sharing a label.
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-expense-option-rename',0));
  SELECT * INTO original FROM public.finance_expense_options
    WHERE id=_id AND kind=_kind FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pilihan tidak tersedia' USING ERRCODE='22023'; END IF;
  IF original.name=proposed THEN RETURN proposed; END IF;
  IF EXISTS (
    SELECT 1 FROM public.finance_expense_options o WHERE o.kind=_kind
      AND o.id<>_id AND lower(btrim(o.name))=lower(proposed)
  ) THEN RAISE EXCEPTION 'Nama pilihan sudah digunakan' USING ERRCODE='23505'; END IF;
  SELECT a.option_id INTO prior FROM public.finance_expense_option_aliases a
    WHERE a.kind=_kind AND lower(btrim(a.old_name))=lower(proposed);
  IF prior IS NOT NULL AND prior<>_id THEN
    RAISE EXCEPTION 'Nama pilihan pernah digunakan pilihan lain' USING ERRCODE='23505';
  END IF;
  SELECT a.option_id INTO prior FROM public.finance_expense_option_aliases a
    WHERE a.kind=_kind AND lower(btrim(a.old_name))=lower(btrim(original.name));
  IF prior IS NOT NULL AND prior<>_id THEN
    RAISE EXCEPTION 'Nama lama memiliki riwayat berbeda. Periksa dahulu.' USING ERRCODE='23505';
  END IF;
  IF prior IS NULL THEN
    INSERT INTO public.finance_expense_option_aliases(option_id,kind,old_name,created_by)
    VALUES (_id,_kind,original.name,auth.uid());
  END IF;
  UPDATE public.finance_expense_options SET name=proposed WHERE id=_id AND kind=_kind;
  RETURN proposed;
END;
$body$;
REVOKE ALL ON FUNCTION public.rename_finance_expense_option(uuid,text,text)
  FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rename_finance_expense_option(uuid,text,text)
  TO authenticated;

-- The existing resolver is used inside authorized Check-in/Booking/Reservasi.
-- New address is supplied by staff at save time. Update only this field, and
-- only if it differs; existing guest audit trigger appends old/new address.
-- The change shares the same DB transaction as the reservation creation.
CREATE OR REPLACE FUNCTION reservation_offer_private.resolve_guest(
  _name text, _phone text, _address text
) RETURNS uuid
LANGUAGE plpgsql SET search_path TO ''
AS $body$
DECLARE
  normalized text := reservation_offer_private.canonical_wa(_phone);
  indonesian boolean := coalesce(normalized ~ '^62[1-9][0-9]{7,12}$',false);
  guest uuid;
  clean_address text := btrim(coalesce(_address,''));
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('offer-guest:' ||
    CASE WHEN indonesian THEN normalized ELSE _phone END,0));
  FOR attempt IN 1..2 LOOP
    IF indonesian THEN
      SELECT g.id INTO guest FROM public.guests g
      WHERE reservation_offer_private.canonical_wa(g.phone)=normalized
        AND reservation_offer_private.canonical_wa(g.phone) ~ '^62[1-9][0-9]{7,12}$';
    ELSE
      SELECT g.id INTO guest FROM public.guests g WHERE g.phone=_phone;
    END IF;
    IF FOUND THEN
      IF length(clean_address) BETWEEN 1 AND 500 THEN
        UPDATE public.guests SET address=clean_address
          WHERE id=guest AND address IS DISTINCT FROM clean_address;
      END IF;
      RETURN guest;
    END IF;
    IF attempt=2 THEN EXIT; END IF;
    IF length(clean_address)=0 THEN
      RAISE EXCEPTION 'Alamat wajib diisi untuk tamu baru';
    END IF;
    INSERT INTO public.guests(full_name,address,phone)
      VALUES (btrim(_name),clean_address,_phone)
      ON CONFLICT DO NOTHING RETURNING id INTO guest;
    IF FOUND THEN RETURN guest; END IF;
  END LOOP;
  RAISE EXCEPTION 'Identitas WhatsApp berubah bersamaan. Coba lagi.' USING ERRCODE='40001';
END;
$body$;
