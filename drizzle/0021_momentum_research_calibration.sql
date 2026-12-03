-- Bounded prospective research snapshots. Private, immutable evidence; delayed marks only.
CREATE TABLE radar_momentum_private.research_snapshots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 session_date date NOT NULL,
 symbol text NOT NULL CHECK(symbol ~ '^[A-Z][A-Z0-9.-]{0,14}$'),
 slot timestamptz NOT NULL,
 as_of timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='array' AND jsonb_array_length(evidence) BETWEEN 1 AND 32 AND octet_length(evidence::text)<=8192),
 measured_at timestamptz,
 mark5 numeric CHECK(mark5 BETWEEN -1 AND 1000),
 mark15 numeric CHECK(mark15 BETWEEN -1 AND 1000),
 UNIQUE(session_date,symbol,slot)
);
CREATE INDEX research_snapshots_pending ON radar_momentum_private.research_snapshots(created_at) WHERE measured_at IS NULL;
ALTER TABLE radar_momentum_private.research_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.research_snapshots FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION radar_momentum_private.research_record(p_token text,p_rows jsonb) RETURNS integer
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
    OR coalesce(hit->>'rule','') !~ '^(volume-breakout|ema-pullback|fair-value-gap|liquidity-sweep|macd-cross|(morning-star|evening-star|hammer|shooting-star|bullish-engulfing|bearish-engulfing|doji|double-top|double-bottom|bull-flag|bear-flag|head-and-shoulders|inverse-head-and-shoulders):[15])$'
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

CREATE FUNCTION radar_momentum_private.research_due(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'symbol',q.symbol,'sessionDate',q.session_date,'createdAt',q.created_at) ORDER BY q.created_at,q.id),'[]'::jsonb)
 FROM (SELECT id,symbol,session_date,created_at FROM radar_momentum_private.research_snapshots
 WHERE measured_at IS NULL AND created_at<=now()-interval '32 minutes' AND session_date>=(now() AT TIME ZONE 'America/New_York')::date-7
 ORDER BY created_at,id LIMIT 12) q);
END $$;

CREATE FUNCTION radar_momentum_private.research_marks(p_token text,p_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; k text; updated integer; total integer:=0;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>12 OR octet_length(p_rows::text)>16384
 THEN RAISE EXCEPTION 'Invalid research marks batch' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT(item ?& ARRAY['id','mark5','mark15','high15','low15'])
   OR item-ARRAY['id','mark5','mark15','high15','low15']<>'{}'::jsonb
   OR coalesce(item->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  THEN RAISE EXCEPTION 'Invalid research mark row' USING ERRCODE='22023'; END IF;
  FOREACH k IN ARRAY ARRAY['mark5','mark15','high15','low15'] LOOP
   IF jsonb_typeof(item->k) NOT IN ('null','number') OR (item->>k)::numeric NOT BETWEEN -1 AND 1000
   THEN RAISE EXCEPTION 'Invalid research mark' USING ERRCODE='22023'; END IF;
  END LOOP;
  UPDATE radar_momentum_private.research_snapshots SET measured_at=now(),mark5=(item->>'mark5')::numeric,mark15=(item->>'mark15')::numeric
  WHERE id=(item->>'id')::uuid AND measured_at IS NULL AND created_at<=now()-interval '32 minutes'
   AND session_date>=(now() AT TIME ZONE 'America/New_York')::date-7;
  GET DIAGNOSTICS updated=ROW_COUNT;
  total:=total+updated;
 END LOOP;
 RETURN total;
END $$;

CREATE FUNCTION radar_momentum_private.research_summary(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN (WITH hits AS (
  SELECT DISTINCT ON (s.session_date,s.symbol,h->>'rule',h->>'direction')
   h->>'rule' AS rule,h->>'direction' AS direction,s.mark15,s.measured_at,s.session_date
  FROM radar_momentum_private.research_snapshots s CROSS JOIN LATERAL jsonb_array_elements(s.evidence) h
  WHERE s.session_date>=(now() AT TIME ZONE 'America/New_York')::date-60
  ORDER BY s.session_date,s.symbol,h->>'rule',h->>'direction',s.created_at,s.id
 ), counts AS (
  SELECT rule,direction,count(*) AS observed,count(mark15) AS measured,
   count(*) FILTER(WHERE (direction='bullish' AND mark15>0) OR (direction='bearish' AND mark15<0)) AS matched,
   count(*) FILTER(WHERE (direction='bullish' AND mark15>0.002) OR (direction='bearish' AND mark15< -0.002)) AS "afterCostMatched",
   count(*) FILTER(WHERE measured_at IS NULL AND session_date>=(now() AT TIME ZONE 'America/New_York')::date-7) AS pending,
   count(*) FILTER(WHERE mark15 IS NULL AND (measured_at IS NOT NULL OR session_date<(now() AT TIME ZONE 'America/New_York')::date-7)) AS missing
  FROM hits GROUP BY rule,direction
 ) SELECT coalesce(jsonb_agg(to_jsonb(counts) ORDER BY rule,direction),'[]'::jsonb) FROM counts);
END $$;

REVOKE ALL ON FUNCTION radar_momentum_private.research_record(text,jsonb),radar_momentum_private.research_due(text),radar_momentum_private.research_marks(text,jsonb),radar_momentum_private.research_summary(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.research_record(text,jsonb),radar_momentum_private.research_due(text),radar_momentum_private.research_marks(text,jsonb),radar_momentum_private.research_summary(text) TO anon;
CREATE FUNCTION public.radar_momentum_research_record(p_token text,p_rows jsonb) RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.research_record(p_token,p_rows) $$;
CREATE FUNCTION public.radar_momentum_research_due(p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.research_due(p_token) $$;
CREATE FUNCTION public.radar_momentum_research_marks(p_token text,p_rows jsonb) RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.research_marks(p_token,p_rows) $$;
CREATE FUNCTION public.radar_momentum_research_summary(p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.research_summary(p_token) $$;
REVOKE ALL ON FUNCTION public.radar_momentum_research_record(text,jsonb),public.radar_momentum_research_due(text),public.radar_momentum_research_marks(text,jsonb),public.radar_momentum_research_summary(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_momentum_research_record(text,jsonb),public.radar_momentum_research_due(text),public.radar_momentum_research_marks(text,jsonb),public.radar_momentum_research_summary(text) TO anon;
