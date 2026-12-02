-- Live Momentum Radar ingestion status and scheduler prerequisites.
-- The market-data worker uses the existing Alpaca IEX entitlement and existing Supabase project.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE radar_momentum_private.scanner_status (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  session_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('live','unavailable')),
  feed TEXT NOT NULL CHECK (feed = 'IEX'),
  universe_count INTEGER NOT NULL CHECK (universe_count BETWEEN 0 AND 30000),
  fresh_price_count INTEGER NOT NULL CHECK (fresh_price_count BETWEEN 0 AND 30000),
  candidate_count INTEGER NOT NULL CHECK (candidate_count BETWEEN 0 AND 1000),
  fresh_bars_count INTEGER NOT NULL CHECK (fresh_bars_count BETWEEN 0 AND 1000),
  baseline_ready_count INTEGER NOT NULL CHECK (baseline_ready_count BETWEEN 0 AND 1000),
  assessed_count INTEGER NOT NULL CHECK (assessed_count BETWEEN 0 AND 1000),
  skipped_count INTEGER NOT NULL CHECK (skipped_count BETWEEN 0 AND 1000),
  detected_count INTEGER NOT NULL CHECK (detected_count BETWEEN 0 AND 1000),
  stored_count INTEGER NOT NULL CHECK (stored_count BETWEEN 0 AND 1000),
  last_run_at TIMESTAMPTZ NOT NULL,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE radar_momentum_private.scanner_status ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.scanner_status FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_momentum_private.record_scanner(p_token TEXT,p_status JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_status TEXT;
  v_feed TEXT;
  v_as_of TIMESTAMPTZ;
  v_session DATE;
  v_reason TEXT;
  v_counts INTEGER[];
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_status IS NULL OR jsonb_typeof(p_status) IS DISTINCT FROM 'object'
    OR NOT (p_status ?& ARRAY[
      'status','feed','universeCount','freshPriceCount','candidateCount','freshBarsCount',
      'baselineReadyCount','assessedCount','skippedCount','detectedCount','storedCount','lastRunAt','reason'
    ])
    OR p_status - ARRAY[
      'status','feed','universeCount','freshPriceCount','candidateCount','freshBarsCount',
      'baselineReadyCount','assessedCount','skippedCount','detectedCount','storedCount','lastRunAt','reason'
    ] <> '{}'::jsonb
    OR coalesce(p_status->>'status','') NOT IN ('live','unavailable')
    OR p_status->>'feed' <> 'IEX'
    OR jsonb_typeof(p_status->'lastRunAt') IS DISTINCT FROM 'string'
    OR coalesce(p_status->>'lastRunAt','') !~ '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{3})?Z$'
    OR NOT (p_status->'reason' = 'null'::jsonb OR jsonb_typeof(p_status->'reason') = 'string')
    OR (p_status->'reason' <> 'null'::jsonb AND char_length(p_status->>'reason') > 500)
  THEN RAISE EXCEPTION 'Invalid momentum scanner status' USING ERRCODE='22023'; END IF;

  v_status := p_status->>'status';
  v_feed := p_status->>'feed';
  v_as_of := (p_status->>'lastRunAt')::timestamptz;
  v_session := (v_as_of AT TIME ZONE 'America/New_York')::date;
  v_reason := CASE WHEN p_status->'reason' = 'null'::jsonb THEN NULL ELSE p_status->>'reason' END;

  IF v_as_of < now() - interval '5 minutes' OR v_as_of > now() + interval '30 seconds'
    OR extract(isodow FROM v_session) > 5
  THEN RAISE EXCEPTION 'Stale or invalid scanner timestamp' USING ERRCODE='22023'; END IF;

  IF jsonb_typeof(p_status->'universeCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'freshPriceCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'candidateCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'freshBarsCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'baselineReadyCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'assessedCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'skippedCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'detectedCount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p_status->'storedCount') IS DISTINCT FROM 'number'
  THEN RAISE EXCEPTION 'Invalid scanner counters' USING ERRCODE='22023'; END IF;

  v_counts := ARRAY[
    (p_status->>'universeCount')::numeric,
    (p_status->>'freshPriceCount')::numeric,
    (p_status->>'candidateCount')::numeric,
    (p_status->>'freshBarsCount')::numeric,
    (p_status->>'baselineReadyCount')::numeric,
    (p_status->>'assessedCount')::numeric,
    (p_status->>'skippedCount')::numeric,
    (p_status->>'detectedCount')::numeric,
    (p_status->>'storedCount')::numeric
  ]::INTEGER[];
  IF EXISTS (
    SELECT 1 FROM unnest(v_counts) n
    WHERE n < 0 OR n > 30000
  ) THEN RAISE EXCEPTION 'Scanner counter out of range' USING ERRCODE='22023'; END IF;
  IF (p_status->>'candidateCount')::integer > 1000
    OR (p_status->>'freshBarsCount')::integer > 1000
    OR (p_status->>'baselineReadyCount')::integer > 1000
    OR (p_status->>'assessedCount')::integer > 1000
    OR (p_status->>'skippedCount')::integer > 1000
    OR (p_status->>'detectedCount')::integer > 1000
    OR (p_status->>'storedCount')::integer > 1000
  THEN RAISE EXCEPTION 'Candidate counter out of range' USING ERRCODE='22023'; END IF;

  INSERT INTO radar_momentum_private.scanner_status (
    id,session_date,status,feed,universe_count,fresh_price_count,candidate_count,
    fresh_bars_count,baseline_ready_count,assessed_count,skipped_count,detected_count,
    stored_count,last_run_at,reason,updated_at
  ) VALUES (
    TRUE,v_session,v_status,v_feed,
    (p_status->>'universeCount')::integer,(p_status->>'freshPriceCount')::integer,
    (p_status->>'candidateCount')::integer,(p_status->>'freshBarsCount')::integer,
    (p_status->>'baselineReadyCount')::integer,(p_status->>'assessedCount')::integer,
    (p_status->>'skippedCount')::integer,(p_status->>'detectedCount')::integer,
    (p_status->>'storedCount')::integer,v_as_of,v_reason,now()
  )
  ON CONFLICT (id) DO UPDATE SET
    session_date=EXCLUDED.session_date,status=EXCLUDED.status,feed=EXCLUDED.feed,
    universe_count=EXCLUDED.universe_count,fresh_price_count=EXCLUDED.fresh_price_count,
    candidate_count=EXCLUDED.candidate_count,fresh_bars_count=EXCLUDED.fresh_bars_count,
    baseline_ready_count=EXCLUDED.baseline_ready_count,assessed_count=EXCLUDED.assessed_count,
    skipped_count=EXCLUDED.skipped_count,detected_count=EXCLUDED.detected_count,
    stored_count=EXCLUDED.stored_count,last_run_at=EXCLUDED.last_run_at,
    reason=EXCLUDED.reason,updated_at=now();

  RETURN jsonb_build_object('status','stored','saved',true);
END;
$$;
REVOKE ALL ON FUNCTION radar_momentum_private.record_scanner(TEXT,JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.record_scanner(TEXT,JSONB) TO anon;

CREATE OR REPLACE FUNCTION radar_momentum_private.read_latest(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_session DATE;
  v_signals JSONB;
  v_events JSONB;
  v_scanner JSONB;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  SELECT greatest(
    (SELECT max(session_date) FROM radar_momentum_private.signals),
    (SELECT session_date FROM radar_momentum_private.scanner_status WHERE id=TRUE)
  ) INTO v_session;

  IF v_session IS NULL THEN
    RETURN jsonb_build_object('status','ready','sessionDate',NULL,'signals','[]'::jsonb,'events','[]'::jsonb,'scanner',NULL);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'symbol',symbol,'stage',stage,'score',score,'asOf',as_of,'features',features,
    'riskFlags',to_jsonb(risk_flags),'firstSeenAt',first_seen_at,'lastSeenAt',last_seen_at,
    'lastAlertedStage',last_alerted_stage,'lastAlertedAt',last_alerted_at
  ) ORDER BY score DESC, symbol), '[]'::jsonb)
  INTO v_signals
  FROM (SELECT * FROM radar_momentum_private.signals WHERE session_date=v_session ORDER BY score DESC, symbol LIMIT 100) s;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'symbol',symbol,'previousStage',previous_stage,'stage',stage,'score',score,
    'asOf',as_of,'alertEligible',alert_eligible,'createdAt',created_at
  ) ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_events
  FROM (SELECT * FROM radar_momentum_private.signal_events WHERE session_date=v_session ORDER BY created_at DESC LIMIT 100) e;

  SELECT jsonb_build_object(
    'status',status,'feed',feed,'universeCount',universe_count,'freshPriceCount',fresh_price_count,
    'candidateCount',candidate_count,'freshBarsCount',fresh_bars_count,'baselineReadyCount',baseline_ready_count,
    'assessedCount',assessed_count,'skippedCount',skipped_count,'detectedCount',detected_count,
    'storedCount',stored_count,'lastRunAt',last_run_at,'reason',reason
  ) INTO v_scanner
  FROM radar_momentum_private.scanner_status
  WHERE id=TRUE AND session_date=v_session;

  RETURN jsonb_build_object('status','ready','sessionDate',v_session,'signals',v_signals,'events',v_events,'scanner',v_scanner);
END;
$$;

CREATE OR REPLACE FUNCTION public.radar_momentum_scanner_record(p_token TEXT,p_status JSONB) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT radar_momentum_private.record_scanner(p_token,p_status);
$$;
REVOKE ALL ON FUNCTION public.radar_momentum_scanner_record(TEXT,JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_momentum_scanner_record(TEXT,JSONB) TO anon;
