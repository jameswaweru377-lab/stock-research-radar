-- Market-wide issuer screening (apply after 0005). Uses the existing scoped
-- report token and private schema; no new credentials, keys or paid service.
CREATE TABLE radar_studio_private.issuer_screen (
  cik TEXT PRIMARY KEY CHECK (cik ~ '^[0-9]{10}$' AND cik <> '0000000000'),
  attempted_at TIMESTAMPTZ NOT NULL,
  record JSONB NOT NULL CHECK (jsonb_typeof(record) = 'object' AND octet_length(record::text) <= 1600)
);
CREATE TABLE radar_studio_private.issuer_screen_runs (
  ny_day DATE PRIMARY KEY,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
ALTER TABLE radar_studio_private.issuer_screen ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_studio_private.issuer_screen_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.issuer_screen,radar_studio_private.issuer_screen_runs FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION radar_studio_private.issuer_screen_read(p_token TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  RETURN (SELECT coalesce(jsonb_agg(record ORDER BY cik),'[]'::jsonb) FROM radar_studio_private.issuer_screen);
END $$;

CREATE FUNCTION radar_studio_private.issuer_screen_claim(p_token TEXT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE inserted INTEGER;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  INSERT INTO radar_studio_private.issuer_screen_runs(ny_day) VALUES ((now() AT TIME ZONE 'America/New_York')::date) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  RETURN CASE WHEN inserted=1 THEN 'claimed' ELSE 'already-run' END;
END $$;

CREATE FUNCTION radar_studio_private.issuer_screen_write(p_token TEXT,p_records JSONB) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE row JSONB; metric TEXT; stamp TIMESTAMPTZ; run_day DATE := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_records IS NULL OR jsonb_typeof(p_records)<>'array' OR jsonb_array_length(p_records)>100 OR octet_length(p_records::text)>160000 THEN
    RAISE EXCEPTION 'Invalid issuer screen batch' USING ERRCODE='22023';
  END IF;
  PERFORM 1 FROM radar_studio_private.issuer_screen_runs WHERE ny_day=run_day AND finished_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issuer screen batch not claimed or already finished' USING ERRCODE='42501'; END IF;
  IF (SELECT count(*) FROM radar_studio_private.issuer_screen)>30000 THEN
    RAISE EXCEPTION 'Issuer screen capacity reached' USING ERRCODE='22023';
  END IF;
  FOR row IN SELECT value FROM jsonb_array_elements(p_records) LOOP
    IF jsonb_typeof(row)<>'object' OR octet_length(row::text)>1600 OR NOT (row ?& ARRAY['cik','symbol','attemptedAt','status','asOf','sic','financialScore','growthScore','revenueGrowth','profitGrowth','freeCashFlow','debtToAssets']) OR
      row - ARRAY['cik','symbol','attemptedAt','status','asOf','sic','financialScore','growthScore','revenueGrowth','profitGrowth','freeCashFlow','debtToAssets']<>'{}'::jsonb OR
      jsonb_typeof(row->'cik')<>'string' OR (row->>'cik') !~ '^[0-9]{10}$' OR (row->>'cik')='0000000000' OR
      jsonb_typeof(row->'symbol')<>'string' OR (row->>'symbol') !~ '^[A-Z][A-Z0-9.-]{0,9}$' OR
      jsonb_typeof(row->'attemptedAt')<>'string' OR (row->>'attemptedAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{3})?Z$' OR
      (row->>'status') NOT IN ('verified','incomplete','unsupported','unavailable') OR jsonb_typeof(row->'status')<>'string' OR
      jsonb_typeof(row->'sic') NOT IN ('null','string') OR ((row->>'sic') IS NOT NULL AND (row->>'sic') !~ '^[0-9]{4}$') OR
      jsonb_typeof(row->'asOf') NOT IN ('null','string') OR ((row->>'asOf') IS NOT NULL AND (row->>'asOf') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') THEN
      RAISE EXCEPTION 'Invalid issuer evidence metadata' USING ERRCODE='22023';
    END IF;
    stamp := (row->>'attemptedAt')::timestamptz;
    IF stamp > now() + interval '1 minute' OR stamp < now() - interval '10 minutes' OR ((row->>'asOf')::date > (stamp AT TIME ZONE 'UTC')::date) THEN
      RAISE EXCEPTION 'Invalid issuer evidence dates' USING ERRCODE='22023';
    END IF;
    FOREACH metric IN ARRAY ARRAY['financialScore','growthScore','revenueGrowth','profitGrowth','freeCashFlow','debtToAssets'] LOOP
      IF jsonb_typeof(row->metric) NOT IN ('null','number') OR (metric IN ('financialScore','growthScore') AND (row->>metric)::numeric NOT BETWEEN 0 AND 100) THEN
        RAISE EXCEPTION 'Invalid issuer metric' USING ERRCODE='22023';
      END IF;
    END LOOP;
    IF row->>'status'='verified' AND ((row->>'asOf') IS NULL OR (row->>'sic') IS NULL OR (row->>'financialScore') IS NULL OR (row->>'growthScore') IS NULL) THEN
      RAISE EXCEPTION 'Incomplete verified issuer evidence' USING ERRCODE='22023';
    END IF;
    IF row->>'status' IN ('unsupported','unavailable') AND EXISTS (SELECT 1 FROM jsonb_each(row - ARRAY['cik','symbol','attemptedAt','status']) WHERE value<>'null'::jsonb) THEN
      RAISE EXCEPTION 'Unverified evidence contains metrics' USING ERRCODE='22023';
    END IF;
    INSERT INTO radar_studio_private.issuer_screen(cik,attempted_at,record) VALUES (row->>'cik',stamp,row)
      ON CONFLICT (cik) DO UPDATE SET attempted_at=EXCLUDED.attempted_at,record=EXCLUDED.record WHERE issuer_screen.attempted_at<EXCLUDED.attempted_at;
  END LOOP;
  IF (SELECT count(*) FROM radar_studio_private.issuer_screen)>30000 THEN
    RAISE EXCEPTION 'Issuer screen capacity reached' USING ERRCODE='22023';
  END IF;
  UPDATE radar_studio_private.issuer_screen_runs SET finished_at=now() WHERE ny_day=run_day;
  RETURN 'stored';
END $$;

REVOKE ALL ON FUNCTION radar_studio_private.issuer_screen_read(TEXT),radar_studio_private.issuer_screen_claim(TEXT),radar_studio_private.issuer_screen_write(TEXT,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.issuer_screen_read(TEXT),radar_studio_private.issuer_screen_claim(TEXT),radar_studio_private.issuer_screen_write(TEXT,JSONB) TO anon;

-- Exposed functions are invokers only; private function enforces the existing
-- report-token check, and tables cannot be reached by client roles.
CREATE FUNCTION public.radar_studio_issuer_screen_read(p_token TEXT) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.issuer_screen_read(p_token) $$;
CREATE FUNCTION public.radar_studio_issuer_screen_claim(p_token TEXT) RETURNS TEXT
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.issuer_screen_claim(p_token) $$;
CREATE FUNCTION public.radar_studio_issuer_screen_write(p_token TEXT,p_records JSONB) RETURNS TEXT
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.issuer_screen_write(p_token,p_records) $$;
REVOKE ALL ON FUNCTION public.radar_studio_issuer_screen_read(TEXT),public.radar_studio_issuer_screen_claim(TEXT),public.radar_studio_issuer_screen_write(TEXT,JSONB) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_issuer_screen_read(TEXT),public.radar_studio_issuer_screen_claim(TEXT),public.radar_studio_issuer_screen_write(TEXT,JSONB) TO anon;
