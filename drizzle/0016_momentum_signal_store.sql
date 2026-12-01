-- Durable, private Momentum Radar state. Uses the existing server-only RADAR_STUDIO_REPORT_TOKEN
-- capability so no additional provider, secret, project or subscription is required.
-- Only metadata needed for signal lifecycle and deduplication is stored. No user portfolio data.
CREATE SCHEMA radar_momentum_private;
REVOKE ALL ON SCHEMA radar_momentum_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA radar_momentum_private TO anon;

CREATE TABLE radar_momentum_private.signals (
  session_date DATE NOT NULL,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
  stage TEXT NOT NULL CHECK (stage IN ('unusual-activity','early-momentum','confirmed-breakout','overextended','momentum-reversal')),
  score NUMERIC(5,1) NOT NULL CHECK (score BETWEEN 0 AND 100),
  as_of TIMESTAMPTZ NOT NULL,
  features JSONB NOT NULL CHECK (jsonb_typeof(features) = 'object' AND octet_length(features::text) <= 4096),
  risk_flags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[] CHECK (cardinality(risk_flags) <= 10),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_alerted_stage TEXT CHECK (last_alerted_stage IS NULL OR last_alerted_stage IN ('unusual-activity','early-momentum','confirmed-breakout','momentum-reversal')),
  last_alerted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_date, symbol)
);
CREATE INDEX momentum_signals_session_score_idx ON radar_momentum_private.signals (session_date DESC, score DESC);
ALTER TABLE radar_momentum_private.signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.signals FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE radar_momentum_private.signal_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL UNIQUE CHECK (char_length(event_key) <= 180),
  session_date DATE NOT NULL,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
  previous_stage TEXT CHECK (previous_stage IS NULL OR previous_stage IN ('unusual-activity','early-momentum','confirmed-breakout','overextended','momentum-reversal')),
  stage TEXT NOT NULL CHECK (stage IN ('unusual-activity','early-momentum','confirmed-breakout','overextended','momentum-reversal')),
  score NUMERIC(5,1) NOT NULL CHECK (score BETWEEN 0 AND 100),
  as_of TIMESTAMPTZ NOT NULL,
  alert_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX momentum_signal_events_session_created_idx ON radar_momentum_private.signal_events (session_date DESC, created_at DESC);
ALTER TABLE radar_momentum_private.signal_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.signal_events FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_momentum_private.record(p_token TEXT, p_signals JSONB) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  item JSONB;
  v_symbol TEXT;
  v_stage TEXT;
  v_score NUMERIC;
  v_as_of TIMESTAMPTZ;
  v_session DATE;
  v_features JSONB;
  v_risks TEXT[];
  v_previous TEXT;
  v_event_key TEXT;
  v_event_id UUID;
  v_alert BOOLEAN;
  v_saved INTEGER := 0;
  v_events JSONB := '[]'::jsonb;
  v_risk TEXT;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_signals IS NULL OR jsonb_typeof(p_signals) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_signals) > 100 OR octet_length(p_signals::text) > 262144
  THEN RAISE EXCEPTION 'Invalid momentum signal batch' USING ERRCODE='22023'; END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_signals) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR NOT (item ?& ARRAY['symbol','stage','score','asOf','features','riskFlags'])
      OR item - ARRAY['symbol','stage','score','asOf','features','riskFlags'] <> '{}'::jsonb
      OR coalesce(item->>'symbol','') !~ '^[A-Z][A-Z0-9.-]{0,14}$'
      OR coalesce(item->>'stage','') NOT IN ('unusual-activity','early-momentum','confirmed-breakout','overextended','momentum-reversal')
      OR jsonb_typeof(item->'score') IS DISTINCT FROM 'number'
      OR (item->>'score')::numeric NOT BETWEEN 0 AND 100
      OR coalesce(item->>'asOf','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
      OR jsonb_typeof(item->'features') IS DISTINCT FROM 'object'
      OR octet_length((item->'features')::text) > 4096
      OR jsonb_typeof(item->'riskFlags') IS DISTINCT FROM 'array'
      OR jsonb_array_length(item->'riskFlags') > 10
    THEN RAISE EXCEPTION 'Invalid momentum signal record' USING ERRCODE='22023'; END IF;

    v_symbol := item->>'symbol';
    v_stage := item->>'stage';
    v_score := (item->>'score')::numeric;
    v_as_of := (item->>'asOf')::timestamptz;
    v_features := item->'features';
    v_session := (v_as_of AT TIME ZONE 'America/New_York')::date;
    IF v_as_of < now() - interval '5 minutes' OR v_as_of > now() + interval '30 seconds'
      OR extract(isodow FROM v_session) > 5
      OR (item->>'score')::numeric <> round((item->>'score')::numeric, 1)
    THEN RAISE EXCEPTION 'Stale or invalid momentum signal timestamp or score precision' USING ERRCODE='22023'; END IF;

    v_risks := ARRAY[]::TEXT[];
    FOR v_risk IN SELECT jsonb_array_elements_text(item->'riskFlags') LOOP
      IF v_risk NOT IN ('low-price','low-dollar-volume','wide-spread','high-volatility','low-float','dilution-risk','reverse-split','binary-event','halted','stale-data')
      THEN RAISE EXCEPTION 'Invalid momentum risk flag' USING ERRCODE='22023'; END IF;
      v_risks := array_append(v_risks, v_risk);
    END LOOP;

    -- Serialize concurrent observations for the same symbol/session before reading its prior stage.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_session::text || ':' || v_symbol, 841203));
    SELECT stage INTO v_previous
      FROM radar_momentum_private.signals
      WHERE session_date = v_session AND symbol = v_symbol
      FOR UPDATE;

    v_event_id := NULL;
    v_alert := FALSE;
    IF v_previous IS DISTINCT FROM v_stage THEN
      v_event_key := v_session::text || ':' || v_symbol || ':' || coalesce(v_previous,'initial') || '>' || v_stage;
      v_alert := v_stage IN ('unusual-activity','early-momentum','confirmed-breakout','momentum-reversal');
      INSERT INTO radar_momentum_private.signal_events
        (event_key,session_date,symbol,previous_stage,stage,score,as_of,alert_eligible)
      VALUES (v_event_key,v_session,v_symbol,v_previous,v_stage,v_score,v_as_of,v_alert)
      ON CONFLICT (event_key) DO NOTHING
      RETURNING id INTO v_event_id;
      IF v_event_id IS NULL THEN v_alert := FALSE; END IF;
      IF v_event_id IS NOT NULL THEN
        v_events := v_events || jsonb_build_array(jsonb_build_object(
          'id',v_event_id,'symbol',v_symbol,'previousStage',v_previous,'stage',v_stage,
          'score',v_score,'asOf',v_as_of,'alertEligible',v_alert
        ));
      END IF;
    END IF;

    INSERT INTO radar_momentum_private.signals
      (session_date,symbol,stage,score,as_of,features,risk_flags,last_alerted_stage,last_alerted_at)
    VALUES
      (v_session,v_symbol,v_stage,v_score,v_as_of,v_features,v_risks,
       CASE WHEN v_alert THEN v_stage ELSE NULL END,
       CASE WHEN v_alert THEN now() ELSE NULL END)
    ON CONFLICT (session_date,symbol) DO UPDATE SET
      stage=EXCLUDED.stage, score=EXCLUDED.score, as_of=EXCLUDED.as_of,
      features=EXCLUDED.features, risk_flags=EXCLUDED.risk_flags,
      last_seen_at=now(), updated_at=now(),
      last_alerted_stage=CASE WHEN v_alert THEN EXCLUDED.last_alerted_stage ELSE radar_momentum_private.signals.last_alerted_stage END,
      last_alerted_at=CASE WHEN v_alert THEN EXCLUDED.last_alerted_at ELSE radar_momentum_private.signals.last_alerted_at END;
    v_saved := v_saved + 1;
  END LOOP;

  DELETE FROM radar_momentum_private.signals WHERE session_date < (now() AT TIME ZONE 'America/New_York')::date - 60;
  DELETE FROM radar_momentum_private.signal_events WHERE created_at < now() - interval '60 days';
  RETURN jsonb_build_object('status','stored','savedCount',v_saved,'newEvents',v_events);
END;
$$;
REVOKE ALL ON FUNCTION radar_momentum_private.record(TEXT,JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.record(TEXT,JSONB) TO anon;

CREATE FUNCTION radar_momentum_private.read_latest(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_session DATE;
  v_signals JSONB;
  v_events JSONB;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  SELECT max(session_date) INTO v_session FROM radar_momentum_private.signals;
  IF v_session IS NULL THEN
    RETURN jsonb_build_object('status','ready','sessionDate',NULL,'signals','[]'::jsonb,'events','[]'::jsonb);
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
  RETURN jsonb_build_object('status','ready','sessionDate',v_session,'signals',v_signals,'events',v_events);
END;
$$;
REVOKE ALL ON FUNCTION radar_momentum_private.read_latest(TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.read_latest(TEXT) TO anon;

CREATE FUNCTION public.radar_momentum_record(p_token TEXT,p_signals JSONB) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT radar_momentum_private.record(p_token,p_signals);
$$;
CREATE FUNCTION public.radar_momentum_read(p_token TEXT) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT radar_momentum_private.read_latest(p_token);
$$;
REVOKE ALL ON FUNCTION public.radar_momentum_record(TEXT,JSONB), public.radar_momentum_read(TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_momentum_record(TEXT,JSONB), public.radar_momentum_read(TEXT) TO anon;
