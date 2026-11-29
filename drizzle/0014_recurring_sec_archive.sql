BEGIN;

ALTER TABLE radar_studio_private.issuer_screen_runs ADD COLUMN archived_at timestamptz;

CREATE FUNCTION public.radar_studio_archive_issuer_batch(p_token text, p_filings jsonb, p_facts jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  filing_count integer;
  fact_count integer;
  batch_start timestamptz;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF jsonb_typeof(p_filings) IS DISTINCT FROM 'array' OR jsonb_typeof(p_facts) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected archive arrays';
  END IF;
  IF jsonb_array_length(p_filings) NOT BETWEEN 1 AND 100 OR jsonb_array_length(p_facts) > 800
     OR octet_length(p_filings::text) > 24000 OR octet_length(p_facts::text) > 200000 THEN
    RAISE EXCEPTION 'Archive batch exceeds limits';
  END IF;
  UPDATE radar_studio_private.issuer_screen_runs
  SET archived_at = now()
  WHERE ny_day = (now() AT TIME ZONE 'America/New_York')::date
    AND finished_at IS NOT NULL AND archived_at IS NULL
    AND claimed_at > now() - interval '10 minutes'
  RETURNING claimed_at INTO batch_start;
  IF NOT FOUND THEN RAISE EXCEPTION 'No recently finished, unarchived issuer run'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_filings) f(cik text, form text, available_at timestamptz)
    WHERE f.form IS NULL OR f.form !~ '^(10-[KQ]|20-F|40-F)(/A)?$'
       OR f.available_at IS NULL OR f.available_at < now() - interval '730 days'
       OR NOT EXISTS (
         SELECT 1 FROM radar_studio_private.issuer_screen s
         WHERE s.cik = f.cik AND s.attempted_at >= batch_start
       )
  ) OR EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_facts) fact(cik text, accession text)
    WHERE NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_filings) filing(cik text, accession text)
      WHERE filing.cik = fact.cik AND filing.accession = fact.accession
    )
  ) THEN RAISE EXCEPTION 'Archive rows do not match completed issuer evidence'; END IF;
  filing_count := public.radar_import_historical_sec_filings(p_filings);
  fact_count := public.radar_import_historical_sec_facts(coalesce(
    (SELECT jsonb_agg(value) FROM jsonb_array_elements(p_facts) WITH ORDINALITY x(value, idx) WHERE idx <= 400),
    '[]'::jsonb));
  IF jsonb_array_length(p_facts) > 400 THEN
    fact_count := fact_count + public.radar_import_historical_sec_facts(
      (SELECT jsonb_agg(value) FROM jsonb_array_elements(p_facts) WITH ORDINALITY x(value, idx) WHERE idx > 400));
  END IF;
  RETURN jsonb_build_object('filings', filing_count, 'facts', fact_count);
END;
$$;
REVOKE ALL ON FUNCTION public.radar_studio_archive_issuer_batch(text,jsonb,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_archive_issuer_batch(text,jsonb,jsonb) TO anon, authenticated;

COMMIT;
