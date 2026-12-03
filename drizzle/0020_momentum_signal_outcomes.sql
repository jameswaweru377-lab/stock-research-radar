-- Private delayed consolidated research outcomes, one immutable row per event.
CREATE TABLE radar_momentum_private.signal_outcomes (
 event_id uuid PRIMARY KEY REFERENCES radar_momentum_private.signal_events(id) ON DELETE CASCADE,
 reference_at timestamptz NOT NULL,
 measured_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL DEFAULT 'alpaca-sip-delayed' CHECK (source='alpaca-sip-delayed'),
 mark5 numeric CHECK (mark5 BETWEEN -1 AND 1000),
 mark15 numeric CHECK (mark15 BETWEEN -1 AND 1000),
 high15 numeric CHECK (high15 BETWEEN -1 AND 1000),
 low15 numeric CHECK (low15 BETWEEN -1 AND 1000),
 CHECK ((mark15 IS NULL AND high15 IS NULL AND low15 IS NULL) OR
        (mark15 IS NOT NULL AND mark5 IS NOT NULL AND high15 IS NOT NULL AND low15 IS NOT NULL
         AND low15<=LEAST(mark5,mark15,0) AND high15>=GREATEST(mark5,mark15,0)))
);
ALTER TABLE radar_momentum_private.signal_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_momentum_private.signal_outcomes FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION radar_momentum_private.outcomes_due(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'symbol',q.symbol,'sessionDate',q.session_date,'createdAt',q.created_at) ORDER BY q.created_at,q.id),'[]'::jsonb)
 FROM (SELECT e.id,e.symbol,e.session_date,e.created_at FROM radar_momentum_private.signal_events e
 WHERE e.created_at<=now()-interval '32 minutes' AND e.session_date>=(now() AT TIME ZONE 'America/New_York')::date-7
 AND NOT EXISTS(SELECT 1 FROM radar_momentum_private.signal_outcomes o WHERE o.event_id=e.id)
 ORDER BY e.created_at,e.id LIMIT 12) q);
END $$;

CREATE FUNCTION radar_momentum_private.outcomes_record(p_token text,p_rows jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE item jsonb; k text; inserted integer; total integer:=0;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)>12 OR octet_length(p_rows::text)>16384
 THEN RAISE EXCEPTION 'Invalid outcome batch' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT (item ?& ARRAY['id','mark5','mark15','high15','low15'])
  OR item-ARRAY['id','mark5','mark15','high15','low15']<>'{}'::jsonb
  OR coalesce(item->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  THEN RAISE EXCEPTION 'Invalid outcome row' USING ERRCODE='22023'; END IF;
  FOREACH k IN ARRAY ARRAY['mark5','mark15','high15','low15'] LOOP
   IF jsonb_typeof(item->k) NOT IN ('null','number') OR (item->>k)::numeric NOT BETWEEN -1 AND 1000
   THEN RAISE EXCEPTION 'Invalid outcome mark' USING ERRCODE='22023'; END IF;
  END LOOP;
  INSERT INTO radar_momentum_private.signal_outcomes(event_id,reference_at,mark5,mark15,high15,low15)
  SELECT e.id,date_trunc('minute',e.created_at)+interval '1 minute',(item->>'mark5')::numeric,(item->>'mark15')::numeric,(item->>'high15')::numeric,(item->>'low15')::numeric
  FROM radar_momentum_private.signal_events e
  WHERE e.id=(item->>'id')::uuid AND e.created_at<=now()-interval '32 minutes'
  AND e.session_date>=(now() AT TIME ZONE 'America/New_York')::date-7
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  total:=total+inserted;
 END LOOP;
 RETURN total;
END $$;

CREATE FUNCTION radar_momentum_private.outcomes_recent(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.event_id,'referenceAt',q.reference_at,'measuredAt',q.measured_at,
 'source',q.source,'mark5',q.mark5,'mark15',q.mark15,'high15',q.high15,'low15',q.low15) ORDER BY q.reference_at DESC,q.event_id),'[]'::jsonb)
 FROM (SELECT o.* FROM radar_momentum_private.signal_outcomes o JOIN radar_momentum_private.signal_events e ON e.id=o.event_id
 ORDER BY o.reference_at DESC,o.event_id LIMIT 100) q);
END $$;

REVOKE ALL ON FUNCTION radar_momentum_private.outcomes_due(text),radar_momentum_private.outcomes_record(text,jsonb),radar_momentum_private.outcomes_recent(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.outcomes_due(text),radar_momentum_private.outcomes_record(text,jsonb),radar_momentum_private.outcomes_recent(text) TO anon;
CREATE FUNCTION public.radar_momentum_outcomes_due(p_token text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.outcomes_due(p_token) $$;
CREATE FUNCTION public.radar_momentum_outcomes_record(p_token text,p_rows jsonb) RETURNS integer
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.outcomes_record(p_token,p_rows) $$;
CREATE FUNCTION public.radar_momentum_outcomes_recent(p_token text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_momentum_private.outcomes_recent(p_token) $$;
REVOKE ALL ON FUNCTION public.radar_momentum_outcomes_due(text),public.radar_momentum_outcomes_record(text,jsonb),public.radar_momentum_outcomes_recent(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_momentum_outcomes_due(text),public.radar_momentum_outcomes_record(text,jsonb),public.radar_momentum_outcomes_recent(text) TO anon;
