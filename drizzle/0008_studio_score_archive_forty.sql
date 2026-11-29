-- Expand only the count check on the existing token-protected archive RPC.
-- Keep the previous table, schema, retention, payload-size and permission checks.
DO $migration$
DECLARE
  original TEXT := pg_get_functiondef('radar_studio_private.record_score_day(text,jsonb,jsonb)'::regprocedure);
  updated TEXT;
BEGIN
  IF position('count_symbols>40' IN original)>0 AND position('count_symbols>32' IN original)=0 THEN
    RETURN;
  END IF;
  IF (length(original)-length(replace(original,'count_symbols>32',''))) <> length('count_symbols>32') THEN
    RAISE EXCEPTION 'Unexpected score archive function definition';
  END IF;
  updated := replace(original,'count_symbols>32','count_symbols>40');
  EXECUTE updated;
END;
$migration$;
