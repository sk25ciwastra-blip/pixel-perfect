-- Owner-approved NATARU season override, 28–30 December 2026 (WIB operational dates).
-- Preserve holiday metadata and existing transactions; no pricing catalog changes.
INSERT INTO public.operational_calendar
  (calendar_date, owner_override, override_reason)
VALUES
  (DATE '2026-12-28', 'weekend', 'Owner: NATARU 28–30 Desember 2026'),
  (DATE '2026-12-29', 'weekend', 'Owner: NATARU 28–30 Desember 2026'),
  (DATE '2026-12-30', 'weekend', 'Owner: NATARU 28–30 Desember 2026')
ON CONFLICT (calendar_date) DO UPDATE
SET owner_override = EXCLUDED.owner_override,
    override_reason = EXCLUDED.override_reason,
    updated_at = now(),
    updated_by = NULL
WHERE public.operational_calendar.owner_override IS DISTINCT FROM EXCLUDED.owner_override;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM (VALUES (DATE '2026-12-28'), (DATE '2026-12-29'), (DATE '2026-12-30')) AS d(day)
    WHERE public.get_operational_day_mode(d.day) IS DISTINCT FROM 'weekend'
  ) THEN
    RAISE EXCEPTION 'NATARU weekend override verification failed';
  END IF;
END
$verify$;
