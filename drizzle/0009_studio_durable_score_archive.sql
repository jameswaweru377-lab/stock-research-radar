-- Public-provider derived score observations only. Never stores user portfolios, accounts or watchlists.
-- This migration is additive; retain the existing report RPC for older app deployments.
CREATE TABLE radar_studio_private.durable_score_observations (
  session_date DATE PRIMARY KEY,
  observation JSONB NOT NULL CHECK(jsonb_typeof(observation)='object' AND octet_length(observation::text)<=16000),
  archived_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE radar_studio_private.durable_score_observations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_studio_private.durable_score_observations FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_studio_private.record_durable_score_day(p_token TEXT, p_report JSONB, p_observation JSONB) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  session_day DATE; capture_time TIMESTAMPTZ; generated_time TIMESTAMPTZ;
  company JSONB; count_symbols INTEGER; result TEXT;
  observed_symbols TEXT[] := ARRAY[]::text[];
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_observation IS NULL OR p_observation='null'::jsonb THEN
    RETURN radar_studio_private.write_session(p_token,p_report);
  END IF;
  IF jsonb_typeof(p_observation) IS DISTINCT FROM 'object'
    OR octet_length(p_observation::text)>16000
    OR NOT(p_observation ?& ARRAY['version','rubric','session','generatedAt','capturedAt','source','adjustmentMethod','benchmarkClose','benchmarkRetrievedAt','newsStatus','newsRetrievedAt','companies'])
    OR p_observation - ARRAY['version','rubric','session','generatedAt','capturedAt','source','adjustmentMethod','benchmarkClose','benchmarkRetrievedAt','newsStatus','newsRetrievedAt','companies'] <> '{}'::jsonb
    OR p_observation->'version' <> '1'::jsonb OR p_observation->>'rubric' IS DISTINCT FROM 'durable-v2.2'
    OR p_observation->>'source' IS DISTINCT FROM 'Alpaca IEX daily'
    OR p_observation->>'adjustmentMethod' IS DISTINCT FROM 'split'
    OR p_observation->>'session' IS DISTINCT FROM p_report->>'session'
    OR p_observation->>'generatedAt' IS DISTINCT FROM p_report->>'generatedAt'
    OR coalesce(p_observation->>'session','') !~ '^\d{4}-\d{2}-\d{2}$'
    OR coalesce(p_observation->>'capturedAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
    OR coalesce(p_observation->>'generatedAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
    OR jsonb_typeof(p_observation->'benchmarkClose') IS DISTINCT FROM 'number'
    OR (p_observation->>'benchmarkClose')::numeric NOT BETWEEN 0.000000000001 AND 1000000000
    OR coalesce(p_observation->>'benchmarkRetrievedAt','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
    OR p_observation->>'newsStatus' NOT IN ('ok','unavailable') OR p_observation->>'newsStatus' IS NULL
    OR jsonb_typeof(p_observation->'newsRetrievedAt') NOT IN ('string','null')
    OR jsonb_typeof(p_observation->'companies') IS DISTINCT FROM 'array'
  THEN RAISE EXCEPTION 'Invalid score observation' USING ERRCODE='22023'; END IF;
  session_day:= (p_observation->>'session')::date;
  capture_time:= (p_observation->>'capturedAt')::timestamptz;
  generated_time:= (p_observation->>'generatedAt')::timestamptz;
  IF session_day<>(capture_time AT TIME ZONE 'America/New_York')::date-1
    OR extract(isodow from session_day)>5
    OR capture_time<now()-interval '5 minutes' OR capture_time>now()+interval '1 minute'
    OR generated_time>capture_time OR generated_time<capture_time-interval '15 minutes'
    OR (p_observation->>'benchmarkRetrievedAt')::timestamptz>generated_time
    OR (p_observation->>'benchmarkRetrievedAt')::timestamptz<capture_time-interval '2 hours'
    OR ((p_observation->>'benchmarkRetrievedAt')::timestamptz AT TIME ZONE 'America/New_York')::date<=session_day
  THEN RAISE EXCEPTION 'Invalid score capture time' USING ERRCODE='22023'; END IF;
  IF p_observation->>'newsStatus'='ok' AND (p_observation->>'newsRetrievedAt' IS NULL OR
     (p_observation->>'newsRetrievedAt')::timestamptz>generated_time OR
     (p_observation->>'newsRetrievedAt')::timestamptz<capture_time-interval '15 minutes')
  THEN RAISE EXCEPTION 'Invalid score news check' USING ERRCODE='22023'; END IF;
  IF p_observation->>'newsRetrievedAt' IS NOT NULL AND p_observation->>'newsRetrievedAt' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$'
  THEN RAISE EXCEPTION 'Invalid news timestamp' USING ERRCODE='22023'; END IF;
  count_symbols:=jsonb_array_length(p_observation->'companies');
  IF count_symbols<1 OR count_symbols>40 THEN RAISE EXCEPTION 'Invalid score observation count' USING ERRCODE='22023'; END IF;
  FOR company IN SELECT value FROM jsonb_array_elements(p_observation->'companies') LOOP
    IF jsonb_typeof(company) IS DISTINCT FROM 'object'
       OR NOT(company ?& ARRAY['symbol','status','score','close','priceRetrievedAt','fundamentalAsOf','fundamentalRetrievedAt'])
       OR company - ARRAY['symbol','status','score','close','priceRetrievedAt','fundamentalAsOf','fundamentalRetrievedAt'] <> '{}'::jsonb
       OR coalesce(company->>'symbol','') !~ '^[A-Z][A-Z0-9.-]{0,9}$' OR company->>'symbol'='SPY'
       OR (company->>'symbol')=ANY(observed_symbols)
       OR coalesce(company->>'status','') NOT IN ('researched','under-review','insufficient')
       OR jsonb_typeof(company->'score') NOT IN ('number','null')
       OR jsonb_typeof(company->'close') NOT IN ('number','null')
       OR jsonb_typeof(company->'priceRetrievedAt') NOT IN ('string','null')
       OR jsonb_typeof(company->'fundamentalAsOf') NOT IN ('string','null')
       OR jsonb_typeof(company->'fundamentalRetrievedAt') NOT IN ('string','null')
       OR ((company->>'close' IS NULL)<>(company->>'priceRetrievedAt' IS NULL))
       OR ((company->>'fundamentalAsOf' IS NULL)<>(company->>'fundamentalRetrievedAt' IS NULL))
       OR (company->>'score' IS NOT NULL AND (company->>'score')::numeric<>trunc((company->>'score')::numeric))
       OR (company->>'close' IS NOT NULL AND ((company->>'close')::numeric NOT BETWEEN 0.000000000001 AND 1000000000 OR company->>'priceRetrievedAt' IS NULL))
       OR (company->>'priceRetrievedAt' IS NOT NULL AND (company->>'priceRetrievedAt' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$' OR (company->>'priceRetrievedAt')::timestamptz>generated_time OR (company->>'priceRetrievedAt')::timestamptz<capture_time-interval '2 hours' OR ((company->>'priceRetrievedAt')::timestamptz AT TIME ZONE 'America/New_York')::date<=session_day))
       OR (company->>'fundamentalAsOf' IS NOT NULL AND (company->>'fundamentalAsOf' !~ '^\d{4}-\d{2}-\d{2}$' OR (company->>'fundamentalAsOf')::date>session_day))
       OR (company->>'fundamentalRetrievedAt' IS NOT NULL AND (company->>'fundamentalRetrievedAt' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$' OR (company->>'fundamentalRetrievedAt')::timestamptz>generated_time OR (company->>'fundamentalRetrievedAt')::timestamptz<generated_time-interval '1 day'))
       OR (company->>'status'='researched' AND (p_observation->>'newsStatus'<>'ok' OR company->>'score' IS NULL OR (company->>'score')::numeric NOT BETWEEN 0 AND 100 OR company->>'close' IS NULL OR company->>'fundamentalAsOf' IS NULL OR company->>'fundamentalRetrievedAt' IS NULL))
       OR (company->>'status'<>'researched' AND company->>'score' IS NOT NULL)
    THEN RAISE EXCEPTION 'Invalid company score metadata' USING ERRCODE='22023'; END IF;
    observed_symbols:=array_append(observed_symbols,company->>'symbol');
  END LOOP;
  -- The existing report RPC serializes the session and never replaces an existing report.
  -- Store the corresponding observation in the SAME transaction. No historical backfill.
  result:=radar_studio_private.write_session(p_token,p_report);
  IF result='inserted' THEN
    INSERT INTO radar_studio_private.durable_score_observations(session_date,observation) VALUES(session_day,p_observation);
    DELETE FROM radar_studio_private.durable_score_observations WHERE session_date IN
      (SELECT session_date FROM radar_studio_private.durable_score_observations ORDER BY session_date DESC OFFSET 220);
  END IF;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION radar_studio_private.record_durable_score_day(TEXT,JSONB,JSONB) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.record_durable_score_day(TEXT,JSONB,JSONB) TO anon;

CREATE FUNCTION radar_studio_private.read_durable_score_days(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  RETURN (SELECT coalesce(jsonb_agg(observation ORDER BY session_date),'[]'::jsonb) FROM radar_studio_private.durable_score_observations);
END; $$;
REVOKE ALL ON FUNCTION radar_studio_private.read_durable_score_days(TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.read_durable_score_days(TEXT) TO anon;

CREATE FUNCTION public.radar_studio_durable_score_record(p_token TEXT,p_report JSONB,p_observation JSONB) RETURNS TEXT
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT radar_studio_private.record_durable_score_day(p_token,p_report,p_observation);
$$;
CREATE FUNCTION public.radar_studio_durable_score_read(p_token TEXT) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$
 SELECT radar_studio_private.read_durable_score_days(p_token);
$$;
REVOKE ALL ON FUNCTION public.radar_studio_durable_score_record(TEXT,JSONB,JSONB),public.radar_studio_durable_score_read(TEXT) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_durable_score_record(TEXT,JSONB,JSONB),public.radar_studio_durable_score_read(TEXT) TO anon;
