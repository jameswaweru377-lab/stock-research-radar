-- Extend the existing private, token-protected recorder's allowlist. No table, policy, grants or rows changed.
CREATE OR REPLACE FUNCTION radar_momentum_private.research_record(p_token text,p_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; hit jsonb; gate jsonb; seen text[]; key text; ts timestamptz; inserted integer; total integer:=0;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>6 OR octet_length(p_rows::text)>65536
 THEN RAISE EXCEPTION 'Invalid research batch' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT(item ?& ARRAY['symbol','asOf','evidence']) OR item-ARRAY['symbol','asOf','evidence']<>'{}'::jsonb
   OR coalesce(item->>'symbol','') !~ '^[A-Z][A-Z0-9.-]{0,14}$' OR jsonb_typeof(item->'asOf') IS DISTINCT FROM 'string'
   OR jsonb_typeof(item->'evidence') IS DISTINCT FROM 'array' OR jsonb_array_length(item->'evidence') NOT BETWEEN 1 AND 32
  THEN RAISE EXCEPTION 'Invalid research snapshot' USING ERRCODE='22023'; END IF;
  ts:=(item->>'asOf')::timestamptz;
  IF ts>now()+interval '5 seconds' OR ts<now()-interval '5 minutes' OR (ts AT TIME ZONE 'America/New_York')::time NOT BETWEEN time '09:30' AND time '16:00'
  THEN RAISE EXCEPTION 'Invalid research timestamp' USING ERRCODE='22023'; END IF;
  seen:=ARRAY[]::text[];
  FOR hit IN SELECT value FROM jsonb_array_elements(item->'evidence') LOOP
   IF jsonb_typeof(hit) IS DISTINCT FROM 'object' OR NOT(hit ?& ARRAY['rule','direction','gates']) OR hit-ARRAY['rule','direction','gates']<>'{}'::jsonb
    OR coalesce(hit->>'rule','') !~ '^(volume-breakout|ema-pullback|fair-value-gap|liquidity-sweep|macd-cross|(morning-star|evening-star|hammer|shooting-star|bullish-engulfing|bearish-engulfing|doji|double-top|double-bottom|bull-flag|bear-flag|head-and-shoulders|inverse-head-and-shoulders|inverted-hammer|hanging-man|three-white-soldiers|three-black-crows|piercing-line|dark-cloud-cover|ascending-triangle|descending-triangle|rising-wedge|falling-wedge):[15])$'
    OR coalesce(hit->>'direction','') NOT IN ('neutral','bullish','bearish')
    OR ((hit->>'rule' LIKE 'doji:%') IS DISTINCT FROM (hit->>'direction'='neutral'))
    OR jsonb_typeof(hit->'gates') IS DISTINCT FROM 'array' OR jsonb_array_length(hit->'gates')>6
   THEN RAISE EXCEPTION 'Invalid research evidence' USING ERRCODE='22023'; END IF;
   key:=(hit->>'rule')||':'||(hit->>'direction');
   IF key=ANY(seen) THEN RAISE EXCEPTION 'Duplicate research evidence' USING ERRCODE='22023'; END IF;
   seen:=array_append(seen,key);
   FOR gate IN SELECT value FROM jsonb_array_elements(hit->'gates') LOOP
    IF jsonb_typeof(gate) IS DISTINCT FROM 'string' OR gate#>>'{}' NOT IN ('trend','volume','trend-volume','pattern-agreement','multi-family','not-extended')
    THEN RAISE EXCEPTION 'Invalid research gate' USING ERRCODE='22023'; END IF;
   END LOOP;
  END LOOP;
  INSERT INTO radar_momentum_private.research_snapshots(session_date,symbol,slot,as_of,evidence)
  VALUES((ts AT TIME ZONE 'America/New_York')::date,item->>'symbol',date_bin('15 minutes',ts,timestamptz '2000-01-01 00:00:00+00'),ts,item->'evidence')
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  total:=total+inserted;
 END LOOP;
 DELETE FROM radar_momentum_private.research_snapshots WHERE session_date<(now() AT TIME ZONE 'America/New_York')::date-60;
 RETURN total;
END $$;
