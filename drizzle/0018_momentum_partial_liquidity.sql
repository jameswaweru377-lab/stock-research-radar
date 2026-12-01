-- Record incomplete single-venue liquidity evidence without treating it as measured illiquidity.
ALTER TABLE radar_momentum_private.signals
  DROP CONSTRAINT IF EXISTS signals_risk_flags_check;
ALTER TABLE radar_momentum_private.signals
  ADD CONSTRAINT signals_risk_flags_check CHECK (cardinality(risk_flags) <= 12);

DO $$
DECLARE
  v_definition TEXT;
  v_updated TEXT;
  v_old_risks TEXT := $old$'low-price','low-dollar-volume','wide-spread','spread-unavailable','high-volatility','low-float','dilution-risk','reverse-split','binary-event','halted','stale-data'$old$;
  v_new_risks TEXT := $new$'low-price','low-dollar-volume','liquidity-estimate-incomplete','wide-spread','spread-unavailable','high-volatility','low-float','dilution-risk','reverse-split','binary-event','halted','stale-data'$new$;
  v_old_count TEXT := $old$jsonb_array_length(item->'riskFlags') > 10$old$;
  v_new_count TEXT := $new$jsonb_array_length(item->'riskFlags') > 12$new$;
BEGIN
  SELECT pg_get_functiondef('radar_momentum_private.record(text,jsonb)'::regprocedure)
    INTO v_definition;
  v_updated := replace(v_definition, v_old_risks, v_new_risks);
  v_updated := replace(v_updated, v_old_count, v_new_count);
  IF v_updated = v_definition THEN
    RAISE EXCEPTION 'Could not update momentum risk validation; migration aborted';
  END IF;
  IF position('liquidity-estimate-incomplete' IN v_updated) = 0
    OR position('riskFlags' IN v_updated) = 0
  THEN RAISE EXCEPTION 'Momentum risk validation update incomplete'; END IF;
  EXECUTE v_updated;
END $$;
