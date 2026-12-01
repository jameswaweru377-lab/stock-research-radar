-- Preserve missing quote data as unknown rather than falsely labelling it a wide spread.
DO $$
DECLARE
  v_definition TEXT;
  v_updated TEXT;
  v_old TEXT := '''low-price'',''low-dollar-volume'',''wide-spread'',''high-volatility'',''low-float'',''dilution-risk'',''reverse-split'',''binary-event'',''halted'',''stale-data''';
  v_new TEXT := '''low-price'',''low-dollar-volume'',''wide-spread'',''spread-unavailable'',''high-volatility'',''low-float'',''dilution-risk'',''reverse-split'',''binary-event'',''halted'',''stale-data''';
BEGIN
  SELECT pg_get_functiondef('radar_momentum_private.record(text,jsonb)'::regprocedure)
    INTO v_definition;
  IF position('spread-unavailable' IN v_definition) > 0 THEN
    RAISE NOTICE 'Momentum spread-unavailable validation already present';
  ELSE
    v_updated := replace(v_definition, v_old, v_new);
    IF v_updated = v_definition THEN
      RAISE EXCEPTION 'Could not locate momentum risk allow-list; migration aborted';
    END IF;
    EXECUTE v_updated;
  END IF;
END $$;
