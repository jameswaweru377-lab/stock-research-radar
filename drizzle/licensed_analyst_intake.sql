BEGIN;

ALTER TABLE radar_studio_private.historical_evidence_sources
  ADD COLUMN analyst_url_prefix text CHECK (analyst_url_prefix ~ '^https://[a-z0-9.-]+/$'),
  ADD COLUMN publisher_group text CHECK (publisher_group ~ '^[a-z0-9-]{1,80}$');

CREATE FUNCTION public.radar_import_licensed_analyst_forecasts(p_source text, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  prefix text;
  inserted integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Expected forecast array'; END IF;
  IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 200 OR octet_length(p_rows::text) > 150000 THEN
    RAISE EXCEPTION 'Forecast batch exceeds limit';
  END IF;
  PERFORM pg_advisory_xact_lock(586210949);
  SELECT s.analyst_url_prefix INTO prefix
  FROM radar_studio_private.historical_evidence_sources s
  WHERE s.id = p_source AND s.enabled AND s.publisher_group IS NOT NULL
    AND (s.retain_until IS NULL OR s.retain_until > now());
  IF prefix IS NULL THEN RAISE EXCEPTION 'Source is disabled or lacks verified analyst retention rights'; END IF;
  IF pg_database_size(current_database()) >= 400000000
     OR (SELECT count(*) FROM radar_studio_private.historical_analyst_forecasts)
        + jsonb_array_length(p_rows) > 30000 THEN
    RAISE EXCEPTION 'Historical analyst archive capacity reached';
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_rows) r(source_url text, published_at text, source_record_id text, exchange text, action text,
      analyst text, firm text, target numeric, prior_target numeric, currency text)
    WHERE r.source_url IS NULL OR NOT starts_with(r.source_url, prefix)
      OR r.source_url ~ '[[:cntrl:][:space:]\\\\#]'
      OR r.published_at IS NULL OR r.published_at !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$'
      OR r.published_at::timestamptz > now() OR r.published_at::timestamptz < now() - interval '5 years'
      OR length(trim(r.source_record_id)) < 1 OR length(r.exchange) > 40 OR length(r.action) > 80
      OR length(trim(r.analyst)) < 2 OR length(trim(r.firm)) < 2
      OR (coalesce(r.target, r.prior_target) IS NOT NULL AND r.currency IS NULL)
      OR (r.target IS NOT NULL AND (r.target NOT BETWEEN 0.000001 AND 999999999999.999999 OR scale(r.target) > 6))
      OR (r.prior_target IS NOT NULL AND (r.prior_target NOT BETWEEN 0.000001 AND 999999999999.999999 OR scale(r.prior_target) > 6))
  ) THEN RAISE EXCEPTION 'Forecast payload outside permitted source or date range'; END IF;

  INSERT INTO radar_studio_private.historical_analyst_forecasts
    (source_id, source_record_id, source_url, cik, ticker, exchange, analyst, firm, published_at,
     target, prior_target, currency, action, horizon_days, event_key, record_hash, extraction_version)
  SELECT p_source, source_record_id, source_url, cik, ticker, exchange, analyst, firm, published_at,
    target, prior_target, currency, action, horizon_days,
    encode(sha256(convert_to(jsonb_build_array(cik, ticker, (published_at AT TIME ZONE 'America/New_York')::date,
      lower(regexp_replace(trim(analyst), '\s+', ' ', 'g')),
      lower(regexp_replace(trim(firm), '\s+', ' ', 'g')))::text, 'UTF8')), 'hex'),
    encode(sha256(convert_to(jsonb_build_array(source_url,cik,ticker,exchange,analyst,firm,
      extract(epoch from published_at),trim_scale(target),trim_scale(prior_target),currency,action,horizon_days)::text, 'UTF8')), 'hex'),
    'licensed-export-v1'
  FROM jsonb_to_recordset(p_rows) r(source_record_id text, source_url text, cik text, ticker text,
    exchange text, analyst text, firm text, published_at timestamptz, target numeric, prior_target numeric,
    currency text, action text, horizon_days integer)
  ON CONFLICT (source_id, source_record_id, record_hash) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.radar_import_licensed_analyst_forecasts(text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_import_licensed_analyst_forecasts(text,jsonb) TO service_role;

-- Derive corroboration at the evaluation cutoff. Revisions are retained and a
-- conflicting active record suppresses the event until the source is reviewed.
CREATE FUNCTION radar_studio_private.analyst_corroboration(p_as_of timestamptz)
RETURNS TABLE(event_key text, ticker text, target numeric, currency text, corroborated_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  WITH active AS (
    SELECT f.event_key, f.ticker, f.target, f.currency, s.publisher_group, min(f.observed_at) observed
    FROM radar_studio_private.historical_analyst_forecasts f
    JOIN radar_studio_private.historical_evidence_sources s ON s.id = f.source_id
    WHERE f.observed_at <= p_as_of AND s.enabled AND s.analyst_url_prefix IS NOT NULL
      AND s.publisher_group IS NOT NULL AND (s.retain_until IS NULL OR s.retain_until > now())
    GROUP BY f.event_key, f.ticker, f.target, f.currency, s.publisher_group
  )
  SELECT a.event_key, min(a.ticker), min(a.target), min(a.currency),
    (array_agg(a.observed ORDER BY a.observed))[2]
  FROM active a
  GROUP BY a.event_key
  HAVING count(DISTINCT a.publisher_group) >= 2
    AND count(DISTINCT (a.target,a.currency)) = 1
    AND min(a.target) IS NOT NULL
$$;
REVOKE ALL ON FUNCTION radar_studio_private.analyst_corroboration(timestamptz) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
