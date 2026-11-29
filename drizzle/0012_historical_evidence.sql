BEGIN;

CREATE TABLE radar_studio_private.historical_evidence_sources (
  id text PRIMARY KEY,
  permission_url text NOT NULL CHECK (permission_url LIKE 'https://%'),
  retain_until timestamptz,
  enabled boolean NOT NULL DEFAULT false
);

INSERT INTO radar_studio_private.historical_evidence_sources (id, permission_url, enabled)
VALUES ('sec-edgar', 'https://www.sec.gov/search-filings/edgar-application-programming-interfaces', true);

CREATE TABLE radar_studio_private.historical_sec_filings (
  accession text PRIMARY KEY CHECK (accession ~ '^[0-9]{10}-[0-9]{2}-[0-9]{6}$'),
  cik text NOT NULL CHECK (cik ~ '^[0-9]{10}$'),
  form text NOT NULL CHECK (length(form) BETWEEN 1 AND 16),
  available_at timestamptz NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  CHECK (available_at <= observed_at)
);
CREATE INDEX ON radar_studio_private.historical_sec_filings (cik, available_at DESC);

CREATE TABLE radar_studio_private.historical_analyst_forecasts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id text NOT NULL REFERENCES radar_studio_private.historical_evidence_sources,
  source_record_id text NOT NULL CHECK (length(source_record_id) BETWEEN 1 AND 128),
  source_url text NOT NULL CHECK (source_url LIKE 'https://%' AND length(source_url) <= 2048),
  cik text NOT NULL CHECK (cik ~ '^[0-9]{10}$'),
  ticker text NOT NULL CHECK (ticker ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
  exchange text,
  analyst text NOT NULL CHECK (length(analyst) BETWEEN 1 AND 128),
  firm text NOT NULL CHECK (length(firm) BETWEEN 1 AND 128),
  published_at timestamptz NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  target numeric(18,6) CHECK (target > 0),
  prior_target numeric(18,6) CHECK (prior_target > 0),
  currency text CHECK (currency ~ '^[A-Z]{3}$'),
  action text,
  horizon_days integer CHECK (horizon_days BETWEEN 1 AND 1827),
  event_key text NOT NULL CHECK (event_key ~ '^[0-9a-f]{64}$'),
  record_hash text NOT NULL CHECK (record_hash ~ '^[0-9a-f]{64}$'),
  extraction_version text NOT NULL,
  status text NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified', 'verified', 'duplicate', 'conflict')),
  CHECK (published_at <= observed_at),
  CHECK (target IS NULL OR currency IS NOT NULL),
  UNIQUE (source_id, source_record_id, record_hash)
);
CREATE INDEX ON radar_studio_private.historical_analyst_forecasts (event_key);
CREATE INDEX ON radar_studio_private.historical_analyst_forecasts (cik, published_at DESC)
  WHERE status = 'verified';

CREATE TABLE radar_studio_private.historical_analyst_outcomes (
  forecast_id bigint NOT NULL REFERENCES radar_studio_private.historical_analyst_forecasts ON DELETE CASCADE,
  version text NOT NULL,
  window_kind text NOT NULL CHECK (window_kind IN ('30', '90', '180', '365', 'stated')),
  evaluated_at timestamptz NOT NULL,
  session_date date,
  price_source text NOT NULL,
  adjustment_method text NOT NULL,
  actual_price numeric(18,6) CHECK (actual_price > 0),
  reference_price numeric(18,6) CHECK (reference_price > 0),
  benchmark_start numeric(18,6) CHECK (benchmark_start > 0),
  benchmark_end numeric(18,6) CHECK (benchmark_end > 0),
  missing_reason text,
  CHECK (session_date IS NOT NULL OR missing_reason IS NOT NULL),
  PRIMARY KEY (forecast_id, version, window_kind, evaluated_at)
);

ALTER TABLE radar_studio_private.historical_evidence_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_studio_private.historical_sec_filings ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_studio_private.historical_analyst_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_studio_private.historical_analyst_outcomes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON radar_studio_private.historical_evidence_sources,
  radar_studio_private.historical_sec_filings,
  radar_studio_private.historical_analyst_forecasts,
  radar_studio_private.historical_analyst_outcomes FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.radar_import_historical_sec_filings(batch jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted integer;
BEGIN
  IF jsonb_typeof(batch) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected an array';
  END IF;
  IF jsonb_array_length(batch) > 500 OR octet_length(batch::text) > 100000 THEN
    RAISE EXCEPTION 'Batch exceeds limit';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(586210947);
  IF NOT EXISTS (SELECT 1 FROM radar_studio_private.historical_evidence_sources
    WHERE id = 'sec-edgar' AND enabled AND (retain_until IS NULL OR retain_until > now()))
    OR (SELECT count(*) FROM radar_studio_private.historical_sec_filings)
       + jsonb_array_length(batch) > 100000 THEN
    RAISE EXCEPTION 'Source disabled or archive row limit reached';
  END IF;
  INSERT INTO radar_studio_private.historical_sec_filings (accession, cik, form, available_at)
    SELECT accession, cik, form, available_at
    FROM jsonb_to_recordset(batch) AS f(accession text, cik text, form text, available_at timestamptz)
    ON CONFLICT (accession) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.radar_import_historical_sec_filings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_import_historical_sec_filings(jsonb) TO service_role;

COMMIT;
