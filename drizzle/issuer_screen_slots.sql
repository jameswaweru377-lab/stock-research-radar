-- Progressive issuer screening: independent half-hour slot lock, shared by
-- Cloudflare and native Vercel fallback. Preserve the original issuer ledger.
-- No paid service, new secret, or public table access.
CREATE TABLE radar_studio_private.issuer_screen_slots (
  slot_start timestamptz PRIMARY KEY,
  ny_day date NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  reserved integer NOT NULL CHECK (reserved BETWEEN 1 AND 20),
  cpu_ms integer NOT NULL CHECK (cpu_ms>=0),
  wall_ms integer NOT NULL CHECK (wall_ms>=0),
  attempted integer CHECK (attempted BETWEEN 0 AND reserved),
  stored integer CHECK (stored BETWEEN 0 AND attempted),
  failed integer CHECK (failed BETWEEN 0 AND attempted),
  finished_at timestamptz,
  archived_at timestamptz
);
ALTER TABLE radar_studio_private.issuer_screen_slots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.issuer_screen_slots FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX issuer_slot_day ON radar_studio_private.issuer_screen_slots(ny_day);
CREATE INDEX issuer_slot_finish ON radar_studio_private.issuer_screen_slots(finished_at DESC) WHERE attempted>0;

CREATE FUNCTION radar_studio_private.issuer_slot_claim(p_token text,p_slot timestamptz,p_requested integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  ny timestamp := now() AT TIME ZONE 'America/New_York';
  d date := ny::date;
  first_day date := date_trunc('month',ny)::date;
  n integer; daily_used bigint; monthly_used bigint; cpu_used bigint; wall_used bigint; cpu_grant integer;
  db_bytes bigint; previous radar_studio_private.issuer_screen_slots%ROWTYPE;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_requested IS NULL OR p_requested NOT BETWEEN 1 AND 20 OR p_slot IS NULL OR
     p_slot<>date_bin('30 minutes',now(),TIMESTAMPTZ '2000-01-01 00:00:00+00') OR
     extract(isodow FROM ny)>5 OR ny::time<TIME '09:30' OR ny::time>=TIME '16:00' THEN
    RETURN jsonb_build_object('status','paused');
  END IF;
  PERFORM pg_advisory_xact_lock(59401287);
  IF EXISTS (SELECT 1 FROM radar_studio_private.issuer_screen_slots WHERE slot_start=p_slot) THEN
    RETURN jsonb_build_object('status','already-run');
  END IF;
  IF EXISTS (SELECT 1 FROM radar_studio_private.issuer_screen_slots WHERE finished_at IS NULL AND claimed_at>now()-interval '10 minutes') OR
     EXISTS (SELECT 1 FROM radar_studio_private.issuer_screen_runs WHERE finished_at IS NULL AND claimed_at>now()-interval '10 minutes') THEN
    RETURN jsonb_build_object('status','paused');
  END IF;
  SELECT coalesce(sum(reserved),0) INTO daily_used FROM radar_studio_private.issuer_screen_slots WHERE ny_day=d;
  daily_used:=daily_used+100*(SELECT count(*) FROM radar_studio_private.issuer_screen_runs WHERE ny_day=d);
  SELECT coalesce(sum(reserved),0),coalesce(sum(cpu_ms),0),coalesce(sum(wall_ms),0)
    INTO monthly_used,cpu_used,wall_used FROM radar_studio_private.issuer_screen_slots WHERE ny_day>=first_day AND ny_day<=d;
  monthly_used:=monthly_used+100*(SELECT count(*) FROM radar_studio_private.issuer_screen_runs WHERE ny_day>=first_day AND ny_day<=d);
  -- This ledger covers the screening workload only, not account-wide Vercel billing.
  -- Keep at least 87.5% of the 4 CPU-hour plan for other project work.
  -- Wall ceiling 64,800 seconds is <=72 GB-hours even at 4 GB provisioned.
  IF cpu_used>=1800000 OR wall_used+240000>64800000 THEN RETURN jsonb_build_object('status','paused'); END IF;
  cpu_grant:=least(30000,1800000-cpu_used)::integer;
  IF cpu_grant<5000 THEN RETURN jsonb_build_object('status','paused'); END IF;
  n:=least(p_requested,260-daily_used,6000-monthly_used,greatest(1,cpu_grant/1000))::integer;
  db_bytes:=pg_database_size(current_database());
  IF db_bytes>=367001600 OR n<=0 THEN RETURN jsonb_build_object('status','paused'); END IF;
  IF db_bytes>=262144000 THEN n:=least(n,10); END IF;
  SELECT * INTO previous FROM radar_studio_private.issuer_screen_slots WHERE finished_at IS NOT NULL AND attempted>0
    ORDER BY finished_at DESC LIMIT 1;
  IF FOUND AND previous.failed*4>=previous.attempted*3 AND previous.slot_start>=p_slot-interval '30 minutes' THEN
    RETURN jsonb_build_object('status','paused');
  END IF;
  IF FOUND AND previous.failed*4>previous.attempted THEN n:=least(n,10); END IF;
  INSERT INTO radar_studio_private.issuer_screen_slots(slot_start,ny_day,reserved,cpu_ms,wall_ms) VALUES(p_slot,d,n,cpu_grant,240000);
  RETURN jsonb_build_object('status','claimed','slot',p_slot,'limit',n,'cpuBudgetMs',cpu_grant);
END $$;
CREATE FUNCTION radar_studio_private.issuer_slot_write(p_token TEXT,p_slot TIMESTAMPTZ,p_records JSONB,p_attempted INTEGER,p_cpu_ms INTEGER,p_wall_ms INTEGER) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE row JSONB; metric TEXT; stamp TIMESTAMPTZ; reserved_count integer; claim_start timestamptz;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  SELECT reserved,claimed_at INTO reserved_count,claim_start FROM radar_studio_private.issuer_screen_slots WHERE slot_start=p_slot AND finished_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issuer slot not claimed or already finished' USING ERRCODE='42501'; END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records)<>'array' OR jsonb_array_length(p_records)>reserved_count OR octet_length(p_records::text)>32000
     OR p_attempted IS NULL OR p_attempted<jsonb_array_length(p_records) OR p_attempted>reserved_count
     OR p_cpu_ms IS NULL OR p_cpu_ms NOT BETWEEN 0 AND 600000 OR p_wall_ms IS NULL OR p_wall_ms NOT BETWEEN 1 AND 240000 THEN
    RAISE EXCEPTION 'Invalid issuer screen batch' USING ERRCODE='22023';
  END IF;
  IF (SELECT count(DISTINCT value->>'cik') FROM jsonb_array_elements(p_records))<>jsonb_array_length(p_records) THEN
    RAISE EXCEPTION 'Duplicate issuer in slot' USING ERRCODE='22023';
  END IF;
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
    IF stamp > now() + interval '1 minute' OR stamp < claim_start - interval '1 minute' OR now() > claim_start + interval '10 minutes' OR ((row->>'asOf')::date > (stamp AT TIME ZONE 'UTC')::date) THEN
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
  UPDATE radar_studio_private.issuer_screen_slots
  SET finished_at=now(),attempted=p_attempted,stored=jsonb_array_length(p_records),
      failed=p_attempted-(SELECT count(*) FROM jsonb_array_elements(p_records) v WHERE v->>'status'<>'unavailable'),
      -- Conservative overhead for archive and response work; never refund failed claims.
      cpu_ms=greatest(p_cpu_ms+2000,p_attempted*250),wall_ms=least(240000,p_wall_ms+20000)
  WHERE slot_start=p_slot;
  RETURN 'stored';
END $$;

CREATE FUNCTION radar_studio_private.archive_issuer_slot(p_token text, p_slot timestamptz, p_filings jsonb, p_facts jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  filing_count integer;
  fact_count integer;
  batch_start timestamptz;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF jsonb_typeof(p_filings) IS DISTINCT FROM 'array' OR jsonb_typeof(p_facts) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Expected archive arrays';
  END IF;
  IF jsonb_array_length(p_filings) NOT BETWEEN 1 AND 20 OR jsonb_array_length(p_facts) > 160
     OR octet_length(p_filings::text) > 4800 OR octet_length(p_facts::text) > 40000 THEN
    RAISE EXCEPTION 'Archive batch exceeds limits';
  END IF;
  IF pg_database_size(current_database())>=367001600 THEN RAISE EXCEPTION 'Archive capacity guard'; END IF;
  UPDATE radar_studio_private.issuer_screen_slots
  SET archived_at = now()
  WHERE slot_start = p_slot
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
$function$;

REVOKE ALL ON FUNCTION radar_studio_private.issuer_slot_claim(text,timestamptz,integer),
 radar_studio_private.issuer_slot_write(text,timestamptz,jsonb,integer,integer,integer),
 radar_studio_private.archive_issuer_slot(text,timestamptz,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.issuer_slot_claim(text,timestamptz,integer),
 radar_studio_private.issuer_slot_write(text,timestamptz,jsonb,integer,integer,integer),
 radar_studio_private.archive_issuer_slot(text,timestamptz,jsonb,jsonb) TO anon;
CREATE FUNCTION public.radar_studio_issuer_slot_claim(p_token text,p_slot timestamptz,p_requested integer) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.issuer_slot_claim(p_token,p_slot,p_requested) $$;
CREATE FUNCTION public.radar_studio_issuer_slot_write(p_token text,p_slot timestamptz,p_records jsonb,p_attempted integer,p_cpu_ms integer,p_wall_ms integer) RETURNS text
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.issuer_slot_write(p_token,p_slot,p_records,p_attempted,p_cpu_ms,p_wall_ms) $$;
CREATE FUNCTION public.radar_studio_archive_issuer_slot(p_token text,p_slot timestamptz,p_filings jsonb,p_facts jsonb) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.archive_issuer_slot(p_token,p_slot,p_filings,p_facts) $$;
REVOKE ALL ON FUNCTION public.radar_studio_issuer_slot_claim(text,timestamptz,integer),
 public.radar_studio_issuer_slot_write(text,timestamptz,jsonb,integer,integer,integer),
 public.radar_studio_archive_issuer_slot(text,timestamptz,jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_issuer_slot_claim(text,timestamptz,integer),
 public.radar_studio_issuer_slot_write(text,timestamptz,jsonb,integer,integer,integer),
 public.radar_studio_archive_issuer_slot(text,timestamptz,jsonb,jsonb) TO anon;
