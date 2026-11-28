-- Owner-reviewed migration only. No scheduler, paid service, or secret is provisioned here.
-- Keep radar_studio_private outside PostgREST exposed schemas.
CREATE SCHEMA radar_studio_private;
REVOKE ALL ON SCHEMA radar_studio_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA radar_studio_private TO anon;

CREATE TABLE radar_studio_private.config (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  token_digest TEXT NOT NULL CHECK (token_digest ~ '^[a-f0-9]{64}$')
);
CREATE TABLE radar_studio_private.daily_reports (
  session_date DATE PRIMARY KEY,
  report JSONB NOT NULL CHECK (jsonb_typeof(report) = 'object' AND octet_length(report::text) <= 4096),
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE radar_studio_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_studio_private.daily_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_studio_private.config, radar_studio_private.daily_reports FROM PUBLIC, anon, authenticated, service_role;

-- Internal helpers do not accept opaque keys as SQL, write to user tables, or return the token.
CREATE FUNCTION radar_studio_private.check_token(p_token TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF p_token IS NULL OR length(p_token) <> 64 OR p_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
    SELECT 1 FROM radar_studio_private.config WHERE singleton AND token_digest = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'Report storage not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION radar_studio_private.check_token(TEXT) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_studio_private.read_latest(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  RETURN (SELECT report FROM radar_studio_private.daily_reports ORDER BY session_date DESC LIMIT 1);
END;
$$;
REVOKE ALL ON FUNCTION radar_studio_private.read_latest(TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.read_latest(TEXT) TO anon;

CREATE FUNCTION radar_studio_private.write_session(p_token TEXT, p_report JSONB) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  session_day DATE;
  generated TIMESTAMPTZ;
  market JSONB;
  coverage JSONB;
  news JSONB;
  requested NUMERIC;
  researched NUMERIC;
  reviewing NUMERIC;
  insufficient NUMERIC;
  material NUMERIC;
  inserted_count INTEGER;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  -- Enforce a fixed, small metadata-only schema in the database, not merely in the client.
  IF p_report IS NULL OR jsonb_typeof(p_report) <> 'object' OR octet_length(p_report::text) > 4096 OR
    NOT (p_report ?& ARRAY['version','session','generatedAt','status','market','coverage','news']) OR
    p_report - ARRAY['version','session','generatedAt','status','market','coverage','news'] <> '{}'::jsonb OR
    p_report->'version' <> '1'::jsonb OR jsonb_typeof(p_report->'session') <> 'string' OR
    (p_report->>'session') !~ '^\d{4}-\d{2}-\d{2}$' OR jsonb_typeof(p_report->'generatedAt') <> 'string' OR
    (p_report->>'generatedAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$' OR
    p_report->'status' NOT IN ('"ready"'::jsonb, '"partial"'::jsonb) THEN
    RAISE EXCEPTION 'Invalid report metadata' USING ERRCODE = '22023';
  END IF;
  session_day := (p_report->>'session')::date;
  generated := (p_report->>'generatedAt')::timestamptz;
  -- Storage accepts only the actual candidate prior NY weekday; evidence gate in the app also confirms benchmark bars.
  IF session_day <> (now() AT TIME ZONE 'America/New_York')::date - 1 OR extract(isodow FROM session_day) > 5 OR
    generated > now() + interval '1 minute' OR generated < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'Invalid report session' USING ERRCODE = '22023';
  END IF;
  market := p_report->'market'; coverage := p_report->'coverage'; news := p_report->'news';
  IF jsonb_typeof(market) <> 'object' OR NOT (market ?& ARRAY['benchmark','status','asOf','retrievedAt','regime','return1d']) OR
    market - ARRAY['benchmark','status','asOf','retrievedAt','regime','return1d'] <> '{}'::jsonb OR
    market->'benchmark' <> '"SPY"'::jsonb OR market->'status' NOT IN ('"ok"'::jsonb, '"partial"'::jsonb) OR
    market->'asOf' <> p_report->'session' OR jsonb_typeof(market->'retrievedAt') <> 'string' OR
    (market->>'retrievedAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$' OR
    market->'regime' NOT IN ('"Bullish trend"'::jsonb,'"Bearish trend"'::jsonb,'"Sideways market"'::jsonb,'"High volatility"'::jsonb,'"Crisis conditions"'::jsonb,'"Unavailable"'::jsonb) OR
    jsonb_typeof(market->'return1d') NOT IN ('number','null') THEN
    RAISE EXCEPTION 'Invalid market metadata' USING ERRCODE = '22023';
  END IF;
  IF (market->>'retrievedAt')::timestamptz > generated OR (market->>'return1d')::numeric NOT BETWEEN -100 AND 1000 THEN
    RAISE EXCEPTION 'Invalid market metadata values' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coverage) <> 'object' OR NOT (coverage ?& ARRAY['requested','researched','underReview','insufficient']) OR
    coverage - ARRAY['requested','researched','underReview','insufficient'] <> '{}'::jsonb OR
    jsonb_typeof(coverage->'requested') <> 'number' OR jsonb_typeof(coverage->'researched') <> 'number' OR
    jsonb_typeof(coverage->'underReview') <> 'number' OR jsonb_typeof(coverage->'insufficient') <> 'number' THEN
    RAISE EXCEPTION 'Invalid coverage metadata' USING ERRCODE = '22023';
  END IF;
  requested := (coverage->>'requested')::numeric;
  researched := (coverage->>'researched')::numeric;
  reviewing := (coverage->>'underReview')::numeric;
  insufficient := (coverage->>'insufficient')::numeric;
  IF requested NOT BETWEEN 0 AND 100 OR requested <> trunc(requested) OR researched NOT BETWEEN 0 AND requested OR
    researched <> trunc(researched) OR reviewing NOT BETWEEN 0 AND requested OR reviewing <> trunc(reviewing) OR
    insufficient NOT BETWEEN 0 AND requested OR insufficient <> trunc(insufficient) OR requested <> researched + reviewing + insufficient THEN
    RAISE EXCEPTION 'Invalid coverage counts' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(news) <> 'object' OR NOT (news ?& ARRAY['status','retrievedAt','materialCount']) OR
    news - ARRAY['status','retrievedAt','materialCount'] <> '{}'::jsonb OR
    news->'status' NOT IN ('"ok"'::jsonb,'"unavailable"'::jsonb) OR jsonb_typeof(news->'retrievedAt') NOT IN ('string','null') OR
    ((news->'retrievedAt' <> 'null'::jsonb) AND ((news->>'retrievedAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$' OR (news->>'retrievedAt')::timestamptz > generated)) OR
    (news->'status' = '"ok"'::jsonb AND (jsonb_typeof(news->'retrievedAt') <> 'string' OR jsonb_typeof(news->'materialCount') <> 'number')) OR
    (news->'status' = '"unavailable"'::jsonb AND news->'materialCount' <> 'null'::jsonb) THEN
    RAISE EXCEPTION 'Invalid news metadata' USING ERRCODE = '22023';
  END IF;
  material := (news->>'materialCount')::numeric;
  IF material NOT BETWEEN 0 AND 500 OR material <> trunc(material) THEN
    RAISE EXCEPTION 'Invalid news counts' USING ERRCODE = '22023';
  END IF;
  IF p_report->'status' = '"ready"'::jsonb AND (market->'status' <> '"ok"'::jsonb OR market->'return1d' = 'null'::jsonb OR
    market->'regime' = '"Unavailable"'::jsonb OR requested = 0 OR insufficient <> 0 OR news->'status' <> '"ok"'::jsonb) THEN
    RAISE EXCEPTION 'Inconsistent report coverage' USING ERRCODE = '22023';
  END IF;
  -- Serialize writes, never replace a previously archived session, retain at most 40.
  PERFORM pg_advisory_xact_lock(841203, 5001);
  IF EXISTS (SELECT 1 FROM radar_studio_private.daily_reports WHERE session_date >= session_day) THEN
    RETURN 'exists';
  END IF;
  INSERT INTO radar_studio_private.daily_reports (session_date, report) VALUES (session_day, p_report) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  DELETE FROM radar_studio_private.daily_reports WHERE session_date IN (
    SELECT session_date FROM radar_studio_private.daily_reports ORDER BY session_date DESC OFFSET 40
  );
  RETURN CASE WHEN inserted_count = 1 THEN 'inserted' ELSE 'exists' END;
END;
$$;
REVOKE ALL ON FUNCTION radar_studio_private.write_session(TEXT, JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.write_session(TEXT, JSONB) TO anon;

-- Only these invoker wrappers are public API RPCs. They cannot read or write arbitrary tables or rows.
CREATE FUNCTION public.radar_studio_report_read(p_token TEXT) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT radar_studio_private.read_latest(p_token);
$$;
CREATE FUNCTION public.radar_studio_report_write(p_token TEXT, p_report JSONB) RETURNS TEXT
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  SELECT radar_studio_private.write_session(p_token, p_report);
$$;
REVOKE ALL ON FUNCTION public.radar_studio_report_read(TEXT), public.radar_studio_report_write(TEXT, JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_report_read(TEXT), public.radar_studio_report_write(TEXT, JSONB) TO anon;
-- The owner must separately insert a SHA-256 digest of a new 32-byte random token into radar_studio_private.config.
