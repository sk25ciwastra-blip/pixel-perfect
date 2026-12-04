-- Read-only gate for Paket Malam's early check-in window (Asia/Jakarta).
-- Safe on STAGING or LIVE: SELECT only; no transactions, room changes, or receipts.
-- Run this BEFORE considering the pending repair SQL.
--
-- Expected: every row PASS, exactly one official Paket Malam.
-- If these checks PASS on LIVE but the Check-in form still rejects 21:37 WIB,
-- investigate the application's actual Supabase project, package ID and RPC path.
WITH catalog AS (
  SELECT
    count(*)::integer AS package_count,
    count(*) FILTER (
      WHERE active
        AND duration_minutes = 600
        AND time_mode = 'fixed_window'
        AND slot_start_time = time '22:00'
        AND checkin_start_time = time '21:30'
        AND checkin_end_time = time '04:00'
        AND checkout_time = time '08:00'
    )::integer AS correctly_configured
  FROM public.packages
  WHERE name = 'Paket Malam'
),
night_package AS (
  SELECT id FROM public.packages WHERE name = 'Paket Malam' LIMIT 1
),
cases (scenario, checkin_at, expected_checkout) AS (
  VALUES
    ('early-window-start', timestamptz '2026-12-04 21:30:00+07', timestamptz '2026-12-05 08:00:00+07'),
    ('reported-rejection-21:37', timestamptz '2026-12-04 21:37:00+07', timestamptz '2026-12-05 08:00:00+07'),
    ('official-start-22:00', timestamptz '2026-12-04 22:00:00+07', timestamptz '2026-12-05 08:00:00+07'),
    ('before-midnight', timestamptz '2026-12-04 23:59:00+07', timestamptz '2026-12-05 08:00:00+07'),
    ('after-midnight', timestamptz '2026-12-05 00:00:00+07', timestamptz '2026-12-05 08:00:00+07'),
    ('last-permitted-minute', timestamptz '2026-12-05 04:00:00+07', timestamptz '2026-12-05 08:00:00+07')
)
SELECT
  c.scenario,
  cat.package_count,
  (cat.correctly_configured = 1 AND cat.package_count = 1) AS catalog_matches_owner_rule,
  to_char(c.checkin_at AT TIME ZONE 'Asia/Jakarta', 'DD-MM-YYYY HH24:MI') AS checkin_wib,
  to_char(stay.ends_at AT TIME ZONE 'Asia/Jakarta', 'DD-MM-YYYY HH24:MI') AS computed_checkout_wib,
  CASE
    WHEN cat.package_count <> 1 OR cat.correctly_configured <> 1 THEN 'FAIL: PACKAGE_CONFIG'
    WHEN stay.ends_at IS DISTINCT FROM c.expected_checkout THEN 'FAIL: TIME_ENGINE'
    ELSE 'PASS'
  END AS result
FROM cases c
CROSS JOIN catalog cat
LEFT JOIN night_package n ON true
LEFT JOIN LATERAL public.calculate_package_stay_times(n.id, c.checkin_at) stay ON n.id IS NOT NULL
ORDER BY c.checkin_at;
