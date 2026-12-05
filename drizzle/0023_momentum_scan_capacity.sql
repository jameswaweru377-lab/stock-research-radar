-- Align the durable scan ledger with the bounded 10k / 50 / 30 / 12 ingestion pipeline.
-- Existing rows remain valid; only future scan capacity and dispatch tolerance change.
ALTER TABLE radar_momentum_private.scan_runs
  DROP CONSTRAINT IF EXISTS scan_runs_universe_check,
  DROP CONSTRAINT IF EXISTS scan_runs_requested_check,
  DROP CONSTRAINT IF EXISTS scan_runs_candidates_check;

ALTER TABLE radar_momentum_private.scan_runs
  ADD CONSTRAINT scan_runs_universe_check CHECK (universe BETWEEN 0 AND 30000),
  ADD CONSTRAINT scan_runs_requested_check CHECK (requested BETWEEN 0 AND 10000),
  ADD CONSTRAINT scan_runs_candidates_check CHECK (candidates BETWEEN 0 AND 12);

CREATE OR REPLACE FUNCTION radar_momentum_private.claim_scan(p_token text,p_slot timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE local_slot timestamp := p_slot AT TIME ZONE 'America/New_York';
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF p_slot IS NULL OR p_slot <> date_bin(interval '15 minutes',now(),'1970-01-01'::timestamptz)
    OR now()-p_slot > interval '16 minutes' OR extract(isodow FROM local_slot)>5
    OR local_slot::time < time '09:45' OR local_slot::time >= time '16:00'
 THEN RAISE EXCEPTION 'Invalid scan slot' USING ERRCODE='22023'; END IF;
 INSERT INTO radar_momentum_private.scan_runs(slot) VALUES(p_slot) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN 'already-run'; END IF;
 DELETE FROM radar_momentum_private.scan_runs WHERE slot < now()-interval '60 days';
 RETURN 'claimed';
END $$;
