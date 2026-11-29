BEGIN;

CREATE TABLE radar_studio_private.historical_company_events (
  accession text NOT NULL REFERENCES radar_studio_private.historical_sec_filings,
  item text NOT NULL CHECK (item IN ('1.01','1.02','1.03','2.01','2.02','2.03','2.05','2.06','3.01','3.02','4.01','4.02','5.02','7.01','8.01')),
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (accession, item)
);
ALTER TABLE radar_studio_private.historical_company_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.historical_company_events FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.radar_import_historical_company_events(p_filings jsonb, p_events jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE filing_count integer; event_count integer;
BEGIN
  IF jsonb_typeof(p_filings) IS DISTINCT FROM 'array' OR jsonb_typeof(p_events) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected event and filing arrays';
  END IF;
  IF jsonb_array_length(p_filings) NOT BETWEEN 1 AND 200 OR jsonb_array_length(p_events) NOT BETWEEN 1 AND 3000
    OR octet_length(p_events::text) > 250000 THEN RAISE EXCEPTION 'Company event batch exceeds limit'; END IF;
  PERFORM pg_advisory_xact_lock(586210950);
  IF pg_database_size(current_database()) >= 400000000
    OR (SELECT count(*) FROM radar_studio_private.historical_company_events) + jsonb_array_length(p_events) > 60000
  THEN RAISE EXCEPTION 'Company event capacity reached'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_filings) f(form text, available_at timestamptz)
    WHERE f.form IS NULL OR f.form NOT IN ('8-K','8-K/A') OR f.available_at IS NULL
      OR f.available_at < now() - interval '5 years') THEN RAISE EXCEPTION 'Invalid event filing'; END IF;
  filing_count := public.radar_import_historical_sec_filings(p_filings);
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_events) e(accession text, cik text, item text)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_filings) p(accession text, cik text, form text, available_at timestamptz)
      JOIN radar_studio_private.historical_sec_filings f ON f.accession=p.accession AND f.cik=p.cik
        AND f.form=p.form AND f.available_at=p.available_at
      WHERE p.accession=e.accession AND p.cik=e.cik
    )
  ) THEN RAISE EXCEPTION 'Event does not match its SEC filing'; END IF;
  INSERT INTO radar_studio_private.historical_company_events (accession,item)
    SELECT accession,item FROM jsonb_to_recordset(p_events) e(accession text,item text)
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS event_count = ROW_COUNT;
  RETURN jsonb_build_object('filings',filing_count,'events',event_count);
END;
$$;
REVOKE ALL ON FUNCTION public.radar_import_historical_company_events(jsonb,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_import_historical_company_events(jsonb,jsonb) TO service_role;

CREATE FUNCTION public.radar_historical_company_events(p_token text,p_cik text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_cik IS NULL OR p_cik !~ '^[0-9]{10}$' THEN RAISE EXCEPTION 'Invalid CIK'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(r ORDER BY r.accepted_at DESC,r.accession DESC), '[]'::jsonb) FROM (
    SELECT f.accession, f.form, f.available_at AS accepted_at,
      array_agg(e.item ORDER BY e.item) AS items
    FROM radar_studio_private.historical_sec_filings f
    JOIN radar_studio_private.historical_company_events e USING(accession)
    WHERE f.cik=p_cik
    GROUP BY f.accession,f.form,f.available_at
    ORDER BY f.available_at DESC,f.accession DESC
    LIMIT 30
  ) r);
END;
$$;
REVOKE ALL ON FUNCTION public.radar_historical_company_events(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_historical_company_events(text,text) TO anon;

COMMIT;
