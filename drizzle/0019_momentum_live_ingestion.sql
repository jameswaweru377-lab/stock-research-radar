-- Persist five-minute IEX baselines and run the Momentum Radar scanner during US market hours.
-- Uses the existing Supabase free project, existing Alpaca IEX credentials and the existing Cloudflare report token.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS radar_momentum_private.baselines (
  session_date date NOT NULL,
  symbol text NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
  volume_curve jsonb NOT NULL CHECK (jsonb_typeof(volume_curve) = 'array' AND jsonb_array_length(volume_curve) = 78),
  average_daily_dollar_volume numeric NOT NULL CHECK (average_daily_dollar_volume > 0),
  volume_sample_sessions smallint NOT NULL CHECK (volume_sample_sessions BETWEEN 5 AND 20),
  dollar_volume_sample_sessions smallint NOT NULL CHECK (dollar_volume_sample_sessions BETWEEN 5 AND 20),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_date, symbol)
);

CREATE TABLE IF NOT EXISTS radar_momentum_private.ingestion_state (
  session_date date PRIMARY KEY,
  status text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','running','completed','partial','failed')),
  last_started_at timestamptz,
  lease_until timestamptz,
  last_completed_at timestamptz,
  last_success_at timestamptz,
  metrics jsonb,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS momentum_baselines_session_symbol_idx
  ON radar_momentum_private.baselines (session_date, symbol);

ALTER TABLE radar_momentum_private.baselines ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_momentum_private.ingestion_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.baselines FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE radar_momentum_private.ingestion_state FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.radar_momentum_baseline_read(
  p_token text,
  p_session_date date,
  p_symbols text[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_baselines jsonb;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_symbols IS NULL OR cardinality(p_symbols) < 1 OR cardinality(p_symbols) > 300
     OR EXISTS (SELECT 1 FROM unnest(p_symbols) AS item(symbol) WHERE symbol IS NULL OR symbol !~ '^[A-Z][A-Z0-9.-]{0,14})
  THEN
    RAISE EXCEPTION 'Invalid momentum baseline read request' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'symbol', symbol,
        'volumeCurve', volume_curve,
        'averageDailyDollarVolume', average_daily_dollar_volume,
        'volumeSampleSessions', volume_sample_sessions,
        'dollarVolumeSampleSessions', dollar_volume_sample_sessions
      ) ORDER BY symbol
    ),
    '[]'::jsonb
  )
  INTO v_baselines
  FROM radar_momentum_private.baselines
  WHERE session_date = p_session_date AND symbol = ANY(p_symbols);

  RETURN jsonb_build_object('status', 'ready', 'baselines', v_baselines);
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_baseline_record(
  p_token text,
  p_session_date date,
  p_baselines jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_item jsonb;
  v_element jsonb;
  v_symbol text;
  v_curve jsonb;
  v_average numeric;
  v_volume_samples integer;
  v_dollar_samples integer;
  v_saved integer := 0;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_baselines IS NULL OR jsonb_typeof(p_baselines) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_baselines) > 100
  THEN
    RAISE EXCEPTION 'Invalid momentum baseline record request' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_baselines) AS rows(value)
  LOOP
    v_symbol := v_item->>'symbol';
    v_curve := v_item->'volumeCurve';
    IF v_symbol IS NULL OR v_symbol !~ '^[A-Z][A-Z0-9.-]{0,14}$'
       OR jsonb_typeof(v_curve) IS DISTINCT FROM 'array' OR jsonb_array_length(v_curve) <> 78
       OR jsonb_typeof(v_item->'averageDailyDollarVolume') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_item->'volumeSampleSessions') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_item->'dollarVolumeSampleSessions') IS DISTINCT FROM 'number'
    THEN
      RAISE EXCEPTION 'Invalid momentum baseline for symbol %', COALESCE(v_symbol, 'unknown') USING ERRCODE = '22023';
    END IF;

    FOR v_element IN SELECT value FROM jsonb_array_elements(v_curve) AS curve_values(value)
    LOOP
      IF jsonb_typeof(v_element) IS DISTINCT FROM 'number' OR (v_element #>> '{}')::numeric < 0
         OR (v_element #>> '{}')::numeric > 1000000000000
      THEN
        RAISE EXCEPTION 'Invalid same-time-of-day volume curve for %', v_symbol USING ERRCODE = '22023';
      END IF;
    END LOOP;

    v_average := (v_item->>'averageDailyDollarVolume')::numeric;
    v_volume_samples := (v_item->>'volumeSampleSessions')::integer;
    v_dollar_samples := (v_item->>'dollarVolumeSampleSessions')::integer;
    IF v_average <= 0 OR v_volume_samples NOT BETWEEN 5 AND 20 OR v_dollar_samples NOT BETWEEN 5 AND 20
    THEN
      RAISE EXCEPTION 'Invalid momentum baseline sample counts for %', v_symbol USING ERRCODE = '22023';
    END IF;

    INSERT INTO radar_momentum_private.baselines (
      session_date, symbol, volume_curve, average_daily_dollar_volume,
      volume_sample_sessions, dollar_volume_sample_sessions, updated_at
    ) VALUES (
      p_session_date, v_symbol, v_curve, v_average,
      v_volume_samples, v_dollar_samples, now()
    )
    ON CONFLICT (session_date, symbol) DO UPDATE SET
      volume_curve = EXCLUDED.volume_curve,
      average_daily_dollar_volume = EXCLUDED.average_daily_dollar_volume,
      volume_sample_sessions = EXCLUDED.volume_sample_sessions,
      dollar_volume_sample_sessions = EXCLUDED.dollar_volume_sample_sessions,
      updated_at = now();

    v_saved := v_saved + 1;
  END LOOP;

  DELETE FROM radar_momentum_private.baselines WHERE session_date < p_session_date - 30;
  RETURN jsonb_build_object('status', 'stored', 'savedCount', v_saved);
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_claim(
  p_token text,
  p_session_date date
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_state radar_momentum_private.ingestion_state%ROWTYPE;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_session_date <> (now() AT TIME ZONE 'America/New_York')::date THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('radar-momentum-ingestion'), hashtext(p_session_date::text));
  INSERT INTO radar_momentum_private.ingestion_state (session_date, status)
  VALUES (p_session_date, 'idle')
  ON CONFLICT (session_date) DO NOTHING;

  SELECT * INTO v_state
  FROM radar_momentum_private.ingestion_state
  WHERE session_date = p_session_date
  FOR UPDATE;

  IF v_state.lease_until IS NOT NULL AND v_state.lease_until > now() THEN
    RETURN false;
  END IF;
  IF v_state.last_started_at IS NOT NULL AND v_state.last_started_at > now() - interval '50 seconds' THEN
    RETURN false;
  END IF;

  UPDATE radar_momentum_private.ingestion_state
  SET status = 'running',
      last_started_at = now(),
      lease_until = now() + interval '5 minutes',
      error = NULL,
      updated_at = now()
  WHERE session_date = p_session_date;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_finish(
  p_token text,
  p_session_date date,
  p_status text,
  p_metrics jsonb,
  p_error text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_key text;
  v_updated integer;
  v_keys text[] := ARRAY[
    'universeCount','freshSymbols','staleSymbols','missingSymbols','candidateCount',
    'baselineReady','baselinePending','assessed','detected','stored','skipped','storageFailedBatches'
  ];
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_status IS NULL OR p_status NOT IN ('completed','partial','failed')
     OR p_metrics IS NULL OR jsonb_typeof(p_metrics) IS DISTINCT FROM 'object' OR (p_error IS NOT NULL AND length(p_error) > 240)
  THEN
    RAISE EXCEPTION 'Invalid momentum ingestion completion request' USING ERRCODE = '22023';
  END IF;

  FOREACH v_key IN ARRAY v_keys LOOP
    IF jsonb_typeof(p_metrics->v_key) IS DISTINCT FROM 'number'
       OR (p_metrics->>v_key)::numeric < 0
       OR (p_metrics->>v_key)::numeric > 100000
    THEN
      RAISE EXCEPTION 'Invalid momentum ingestion metric: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE radar_momentum_private.ingestion_state
  SET status = p_status,
      last_completed_at = now(),
      last_success_at = CASE WHEN p_status IN ('completed','partial') THEN now() ELSE last_success_at END,
      lease_until = NULL,
      metrics = p_metrics,
      error = p_error,
      updated_at = now()
  WHERE session_date = p_session_date AND status = 'running';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'Momentum ingestion lease was not active' USING ERRCODE = '55000';
  END IF;

  DELETE FROM radar_momentum_private.ingestion_state WHERE session_date < p_session_date - 30;
  RETURN 'updated';
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_read(
  p_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  SELECT jsonb_build_object(
    'status', status,
    'sessionDate', session_date,
    'lastStartedAt', last_started_at,
    'lastCompletedAt', last_completed_at,
    'lastSuccessAt', last_success_at,
    'leaseUntil', lease_until,
    'metrics', metrics,
    'error', error
  )
  INTO v_result
  FROM radar_momentum_private.ingestion_state
  ORDER BY session_date DESC
  LIMIT 1;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.radar_momentum_baseline_read(text, date, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_baseline_record(text, date, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_claim(text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_finish(text, date, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_read(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.radar_momentum_baseline_read(text, date, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_baseline_record(text, date, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_claim(text, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_finish(text, date, text, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_read(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION radar_momentum_private.invoke_live_ingestion()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_token text;
  v_new_york timestamp without time zone;
BEGIN
  v_new_york := now() AT TIME ZONE 'America/New_York';
  IF EXTRACT(ISODOW FROM v_new_york) > 5
     OR v_new_york::time < time '09:30'
     OR v_new_york::time >= time '16:00'
  THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_token
  FROM vault.decrypted_secrets
  WHERE name = 'cloudflare_radar_studio_report_token';

  IF v_token IS NULL OR v_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Momentum ingestion token is unavailable in Supabase Vault';
  END IF;

  RETURN net.http_post(
    url := 'https://stock-research-radar.jameswaweru377.workers.dev/api/momentum-radar/ingest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_token
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
END;
$function$;

REVOKE ALL ON FUNCTION radar_momentum_private.invoke_live_ingestion() FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'momentum-radar-live-ingestion';
SELECT cron.schedule(
  'momentum-radar-live-ingestion',
  '* 13-20 * * 1-5',
  $$SELECT radar_momentum_private.invoke_live_ingestion();$$
);

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'momentum-radar-cron-history-cleanup';
SELECT cron.schedule(
  'momentum-radar-cron-history-cleanup',
  '15 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';$$
);
)
  THEN
    RAISE EXCEPTION 'Invalid momentum baseline read request' USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'symbol', symbol,
        'volumeCurve', volume_curve,
        'averageDailyDollarVolume', average_daily_dollar_volume,
        'volumeSampleSessions', volume_sample_sessions,
        'dollarVolumeSampleSessions', dollar_volume_sample_sessions
      ) ORDER BY symbol
    ),
    '[]'::jsonb
  )
  INTO v_baselines
  FROM radar_momentum_private.baselines
  WHERE session_date = p_session_date AND symbol = ANY(p_symbols);

  RETURN jsonb_build_object('status', 'ready', 'baselines', v_baselines);
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_baseline_record(
  p_token text,
  p_session_date date,
  p_baselines jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_item jsonb;
  v_element jsonb;
  v_symbol text;
  v_curve jsonb;
  v_average numeric;
  v_volume_samples integer;
  v_dollar_samples integer;
  v_saved integer := 0;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_baselines IS NULL OR jsonb_typeof(p_baselines) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_baselines) > 100
  THEN
    RAISE EXCEPTION 'Invalid momentum baseline record request' USING ERRCODE = '22023';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_baselines) AS rows(value)
  LOOP
    v_symbol := v_item->>'symbol';
    v_curve := v_item->'volumeCurve';
    IF v_symbol IS NULL OR v_symbol !~ '^[A-Z][A-Z0-9.-]{0,14}$'
       OR jsonb_typeof(v_curve) <> 'array' OR jsonb_array_length(v_curve) <> 78
       OR jsonb_typeof(v_item->'averageDailyDollarVolume') <> 'number'
       OR jsonb_typeof(v_item->'volumeSampleSessions') <> 'number'
       OR jsonb_typeof(v_item->'dollarVolumeSampleSessions') <> 'number'
    THEN
      RAISE EXCEPTION 'Invalid momentum baseline for symbol %', COALESCE(v_symbol, 'unknown') USING ERRCODE = '22023';
    END IF;

    FOR v_element IN SELECT value FROM jsonb_array_elements(v_curve) AS curve_values(value)
    LOOP
      IF jsonb_typeof(v_element) IS DISTINCT FROM 'number' OR (v_element #>> '{}')::numeric < 0
         OR (v_element #>> '{}')::numeric > 1000000000000
      THEN
        RAISE EXCEPTION 'Invalid same-time-of-day volume curve for %', v_symbol USING ERRCODE = '22023';
      END IF;
    END LOOP;

    v_average := (v_item->>'averageDailyDollarVolume')::numeric;
    v_volume_samples := (v_item->>'volumeSampleSessions')::integer;
    v_dollar_samples := (v_item->>'dollarVolumeSampleSessions')::integer;
    IF v_average <= 0 OR v_volume_samples NOT BETWEEN 5 AND 20 OR v_dollar_samples NOT BETWEEN 5 AND 20
    THEN
      RAISE EXCEPTION 'Invalid momentum baseline sample counts for %', v_symbol USING ERRCODE = '22023';
    END IF;

    INSERT INTO radar_momentum_private.baselines (
      session_date, symbol, volume_curve, average_daily_dollar_volume,
      volume_sample_sessions, dollar_volume_sample_sessions, updated_at
    ) VALUES (
      p_session_date, v_symbol, v_curve, v_average,
      v_volume_samples, v_dollar_samples, now()
    )
    ON CONFLICT (session_date, symbol) DO UPDATE SET
      volume_curve = EXCLUDED.volume_curve,
      average_daily_dollar_volume = EXCLUDED.average_daily_dollar_volume,
      volume_sample_sessions = EXCLUDED.volume_sample_sessions,
      dollar_volume_sample_sessions = EXCLUDED.dollar_volume_sample_sessions,
      updated_at = now();

    v_saved := v_saved + 1;
  END LOOP;

  DELETE FROM radar_momentum_private.baselines WHERE session_date < p_session_date - 30;
  RETURN jsonb_build_object('status', 'stored', 'savedCount', v_saved);
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_claim(
  p_token text,
  p_session_date date
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_state radar_momentum_private.ingestion_state%ROWTYPE;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_session_date <> (now() AT TIME ZONE 'America/New_York')::date THEN
    RETURN false;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('radar-momentum-ingestion'), hashtext(p_session_date::text));
  INSERT INTO radar_momentum_private.ingestion_state (session_date, status)
  VALUES (p_session_date, 'idle')
  ON CONFLICT (session_date) DO NOTHING;

  SELECT * INTO v_state
  FROM radar_momentum_private.ingestion_state
  WHERE session_date = p_session_date
  FOR UPDATE;

  IF v_state.lease_until IS NOT NULL AND v_state.lease_until > now() THEN
    RETURN false;
  END IF;
  IF v_state.last_started_at IS NOT NULL AND v_state.last_started_at > now() - interval '50 seconds' THEN
    RETURN false;
  END IF;

  UPDATE radar_momentum_private.ingestion_state
  SET status = 'running',
      last_started_at = now(),
      lease_until = now() + interval '5 minutes',
      error = NULL,
      updated_at = now()
  WHERE session_date = p_session_date;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_finish(
  p_token text,
  p_session_date date,
  p_status text,
  p_metrics jsonb,
  p_error text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_key text;
  v_updated integer;
  v_keys text[] := ARRAY[
    'universeCount','freshSymbols','staleSymbols','missingSymbols','candidateCount',
    'baselineReady','baselinePending','assessed','detected','stored','skipped','storageFailedBatches'
  ];
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_session_date IS NULL OR p_status IS NULL OR p_status NOT IN ('completed','partial','failed')
     OR p_metrics IS NULL OR jsonb_typeof(p_metrics) IS DISTINCT FROM 'object' OR (p_error IS NOT NULL AND length(p_error) > 240)
  THEN
    RAISE EXCEPTION 'Invalid momentum ingestion completion request' USING ERRCODE = '22023';
  END IF;

  FOREACH v_key IN ARRAY v_keys LOOP
    IF jsonb_typeof(p_metrics->v_key) <> 'number'
       OR (p_metrics->>v_key)::numeric < 0
       OR (p_metrics->>v_key)::numeric > 100000
    THEN
      RAISE EXCEPTION 'Invalid momentum ingestion metric: %', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE radar_momentum_private.ingestion_state
  SET status = p_status,
      last_completed_at = now(),
      last_success_at = CASE WHEN p_status IN ('completed','partial') THEN now() ELSE last_success_at END,
      lease_until = NULL,
      metrics = p_metrics,
      error = p_error,
      updated_at = now()
  WHERE session_date = p_session_date AND status = 'running';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> 1 THEN
    RAISE EXCEPTION 'Momentum ingestion lease was not active' USING ERRCODE = '55000';
  END IF;

  DELETE FROM radar_momentum_private.ingestion_state WHERE session_date < p_session_date - 30;
  RETURN 'updated';
END;
$function$;

CREATE OR REPLACE FUNCTION public.radar_momentum_ingest_read(
  p_token text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  SELECT jsonb_build_object(
    'status', status,
    'sessionDate', session_date,
    'lastStartedAt', last_started_at,
    'lastCompletedAt', last_completed_at,
    'lastSuccessAt', last_success_at,
    'leaseUntil', lease_until,
    'metrics', metrics,
    'error', error
  )
  INTO v_result
  FROM radar_momentum_private.ingestion_state
  ORDER BY session_date DESC
  LIMIT 1;
  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.radar_momentum_baseline_read(text, date, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_baseline_record(text, date, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_claim(text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_finish(text, date, text, jsonb, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.radar_momentum_ingest_read(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.radar_momentum_baseline_read(text, date, text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_baseline_record(text, date, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_claim(text, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_finish(text, date, text, jsonb, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_momentum_ingest_read(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION radar_momentum_private.invoke_live_ingestion()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_token text;
  v_new_york timestamp without time zone;
BEGIN
  v_new_york := now() AT TIME ZONE 'America/New_York';
  IF EXTRACT(ISODOW FROM v_new_york) > 5
     OR v_new_york::time < time '09:30'
     OR v_new_york::time >= time '16:00'
  THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_token
  FROM vault.decrypted_secrets
  WHERE name = 'cloudflare_radar_studio_report_token';

  IF v_token IS NULL OR v_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Momentum ingestion token is unavailable in Supabase Vault';
  END IF;

  RETURN net.http_post(
    url := 'https://stock-research-radar.jameswaweru377.workers.dev/api/momentum-radar/ingest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_token
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
END;
$function$;

REVOKE ALL ON FUNCTION radar_momentum_private.invoke_live_ingestion() FROM PUBLIC, anon, authenticated, service_role;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'momentum-radar-live-ingestion';
SELECT cron.schedule(
  'momentum-radar-live-ingestion',
  '* 13-20 * * 1-5',
  $$SELECT radar_momentum_private.invoke_live_ingestion();$$
);

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'momentum-radar-cron-history-cleanup';
SELECT cron.schedule(
  'momentum-radar-cron-history-cleanup',
  '15 3 * * *',
  $$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days';$$
);
