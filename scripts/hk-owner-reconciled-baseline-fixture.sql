-- Synthetic standalone PostgreSQL fixture for the exact baseline LIVE
-- Housekeeping resolver function; no actual guests or transactions.
CREATE TABLE public.transactions (
  id uuid PRIMARY KEY,room_id uuid,status text,checked_out_at timestamptz
);
CREATE TABLE public.activity_logs (
  id uuid PRIMARY KEY,entity_id uuid,action text,created_at timestamptz
);
CREATE TABLE public.housekeeping_history (
  room_id uuid,transaction_id uuid,created_at timestamptz
);
CREATE TABLE public.housekeeping_jobs (transaction_id uuid);
CREATE TABLE public.housekeeping_transaction_resolutions (
  id uuid PRIMARY KEY,room_id uuid,transaction_id uuid,checkout_activity_log_id uuid,created_at timestamptz
);
CREATE OR REPLACE FUNCTION public.resolve_housekeeping_transaction(_room_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  candidate_count integer;
  candidate_id uuid;
BEGIN
  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.housekeeping_transaction_resolutions r
  WHERE r.room_id = _room_id
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.id = r.checkout_activity_log_id
        AND l.action = 'check_out'
        AND l.entity_id = r.transaction_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = r.transaction_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = r.transaction_id
    );

  IF candidate_count = 1 THEN
    SELECT r.transaction_id
    INTO candidate_id
    FROM public.housekeeping_transaction_resolutions r
    WHERE r.room_id = _room_id
      AND EXISTS (
        SELECT 1
        FROM public.activity_logs l
        WHERE l.id = r.checkout_activity_log_id
          AND l.action = 'check_out'
          AND l.entity_id = r.transaction_id
          AND NOT EXISTS (
            SELECT 1
            FROM public.housekeeping_history h2
            WHERE h2.room_id = _room_id
              AND h2.created_at > l.created_at
          )
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_history h
        WHERE h.transaction_id = r.transaction_id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_jobs j
        WHERE j.transaction_id = r.transaction_id
      )
    ORDER BY r.created_at DESC
    LIMIT 1;

    RETURN candidate_id;
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu pengaitan transaksi Housekeeping masih menunggu verifikasi';
  END IF;

  SELECT COUNT(*)::integer
  INTO candidate_count
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action = 'check_out'
        AND l.entity_id = t.id
        AND l.created_at >= t.checked_out_at
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  IF candidate_count = 0 THEN
    RAISE EXCEPTION
      'Transaksi checkout untuk pekerjaan Housekeeping tidak dapat dipastikan';
  END IF;

  IF candidate_count > 1 THEN
    RAISE EXCEPTION
      'Lebih dari satu transaksi checkout belum terhubung ke Housekeeping';
  END IF;

  SELECT t.id
  INTO candidate_id
  FROM public.transactions t
  WHERE t.room_id = _room_id
    AND t.status = 'check_out'
    AND t.checked_out_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.activity_logs l
      WHERE l.action = 'check_out'
        AND l.entity_id = t.id
        AND l.created_at >= t.checked_out_at
        AND NOT EXISTS (
          SELECT 1
          FROM public.housekeeping_history h2
          WHERE h2.room_id = _room_id
            AND h2.created_at > l.created_at
        )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_history h
      WHERE h.transaction_id = t.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.housekeeping_jobs j
      WHERE j.transaction_id = t.id
    );

  RETURN candidate_id;
END;
$function$;

