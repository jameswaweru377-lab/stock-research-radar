BEGIN;

CREATE TABLE radar_studio_private.historical_sec_facts (
  accession text NOT NULL REFERENCES radar_studio_private.historical_sec_filings,
  concept text NOT NULL CHECK (concept IN ('Assets', 'Liabilities', 'StockholdersEquity',
    'NetIncomeLoss', 'OperatingIncomeLoss', 'RevenueFromContractWithCustomerExcludingAssessedTax',
    'NetCashProvidedByUsedInOperatingActivities', 'PaymentsToAcquirePropertyPlantAndEquipment')),
  period_start date NOT NULL,
  period_end date NOT NULL CHECK (period_end >= period_start),
  amount_usd numeric(24,4) NOT NULL CHECK (amount_usd BETWEEN -1e19 AND 1e19),
  observed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (accession, concept, period_start, period_end, amount_usd)
);
ALTER TABLE radar_studio_private.historical_sec_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.historical_sec_facts FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.radar_import_historical_sec_facts(batch jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE inserted integer;
BEGIN
  IF jsonb_typeof(batch) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected an array';
  END IF;
  IF jsonb_array_length(batch) > 500 OR octet_length(batch::text) > 120000 THEN
    RAISE EXCEPTION 'Batch exceeds limit';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(586210948);
  IF NOT EXISTS (SELECT 1 FROM radar_studio_private.historical_evidence_sources
      WHERE id = 'sec-edgar' AND enabled AND (retain_until IS NULL OR retain_until > now()))
    OR (SELECT count(*) FROM radar_studio_private.historical_sec_facts)
       + jsonb_array_length(batch) > 100000 THEN
    RAISE EXCEPTION 'Source disabled or archive row limit reached';
  END IF;
  INSERT INTO radar_studio_private.historical_sec_facts
    (accession, concept, period_start, period_end, amount_usd)
    SELECT f.accession, f.concept, f.period_start, f.period_end, f.amount_usd
    FROM jsonb_to_recordset(batch) AS f(accession text, cik text, concept text,
      period_start date, period_end date, amount_usd numeric)
    JOIN radar_studio_private.historical_sec_filings filing
      ON filing.accession = f.accession AND filing.cik = f.cik
    WHERE filing.form IN ('10-K', '10-Q', '10-K/A', '10-Q/A', '20-F', '20-F/A', '40-F', '40-F/A')
      AND f.period_end <= (filing.available_at AT TIME ZONE 'America/New_York')::date
    ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.radar_import_historical_sec_facts(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.radar_import_historical_sec_facts(jsonb) TO service_role;

-- Conflicting values for the same reported period and filing are excluded.
CREATE VIEW radar_studio_private.verified_historical_sec_facts
WITH (security_invoker = true) AS
SELECT filing.cik, fact.accession, fact.concept, fact.period_start, fact.period_end,
       min(fact.amount_usd) AS amount_usd, filing.available_at, max(fact.observed_at) AS observed_at
FROM radar_studio_private.historical_sec_facts fact
JOIN radar_studio_private.historical_sec_filings filing USING (accession)
GROUP BY filing.cik, fact.accession, fact.concept, fact.period_start, fact.period_end, filing.available_at
HAVING count(*) = 1;
REVOKE ALL ON radar_studio_private.verified_historical_sec_facts FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
