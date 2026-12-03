-- One bounded IEX discovery scan per regular-session quarter hour.
CREATE TABLE radar_momentum_private.scan_runs (
 slot timestamptz PRIMARY KEY,
 claimed_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz,
 status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','partial','unavailable')),
 universe integer NOT NULL DEFAULT 0 CHECK (universe BETWEEN 0 AND 15000),
 requested integer NOT NULL DEFAULT 0 CHECK (requested BETWEEN 0 AND 4500),
 fresh integer NOT NULL DEFAULT 0,
 candidates integer NOT NULL DEFAULT 0 CHECK (candidates BETWEEN 0 AND 6),
 assessed integer NOT NULL DEFAULT 0,
 detected integer NOT NULL DEFAULT 0,
 stored integer NOT NULL DEFAULT 0,
 CHECK (universe >= requested AND requested >= fresh AND fresh >= candidates AND candidates >= assessed AND assessed >= detected AND detected >= stored AND stored >= 0),
 CHECK ((status = 'running') = (completed_at IS NULL))
);
ALTER TABLE radar_momentum_private.scan_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_momentum_private.scan_runs FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_momentum_private.claim_scan(p_token text,p_slot timestamptz) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE local_slot timestamp := p_slot AT TIME ZONE 'America/New_York';
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF p_slot IS NULL OR p_slot <> date_bin(interval '15 minutes',now(),'1970-01-01'::timestamptz)
    OR now()-p_slot > interval '3 minutes' OR extract(isodow FROM local_slot)>5
    OR local_slot::time < time '09:45' OR local_slot::time >= time '16:00'
 THEN RAISE EXCEPTION 'Invalid scan slot' USING ERRCODE='22023'; END IF;
 INSERT INTO radar_momentum_private.scan_runs(slot) VALUES(p_slot) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN 'already-run'; END IF;
 DELETE FROM radar_momentum_private.scan_runs WHERE slot < now()-interval '60 days';
 RETURN 'claimed';
END $$;

CREATE FUNCTION radar_momentum_private.complete_scan(p_token text,p_slot timestamptz,p_metrics jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE k text;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF jsonb_typeof(p_metrics) IS DISTINCT FROM 'object'
 OR NOT (p_metrics ?& ARRAY['status','universe','requested','fresh','candidates','assessed','detected','stored'])
 OR p_metrics - ARRAY['status','universe','requested','fresh','candidates','assessed','detected','stored'] <> '{}'::jsonb
 OR coalesce(p_metrics->>'status','') NOT IN ('completed','partial','unavailable')
 THEN RAISE EXCEPTION 'Invalid scan metrics' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY ARRAY['universe','requested','fresh','candidates','assessed','detected','stored'] LOOP
  IF jsonb_typeof(p_metrics->k) IS DISTINCT FROM 'number' OR (p_metrics->>k) !~ '^[0-9]{1,5}$'
  THEN RAISE EXCEPTION 'Invalid scan count' USING ERRCODE='22023'; END IF;
 END LOOP;
 UPDATE radar_momentum_private.scan_runs SET status=p_metrics->>'status',completed_at=now(),
 universe=(p_metrics->>'universe')::integer,requested=(p_metrics->>'requested')::integer,
 fresh=(p_metrics->>'fresh')::integer,candidates=(p_metrics->>'candidates')::integer,
 assessed=(p_metrics->>'assessed')::integer,detected=(p_metrics->>'detected')::integer,stored=(p_metrics->>'stored')::integer
 WHERE slot=p_slot AND status='running' AND claimed_at >= now()-interval '10 minutes';
 RETURN FOUND;
END $$;

CREATE FUNCTION radar_momentum_private.latest_scan(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 SELECT jsonb_build_object('slot',slot,'status',status,'completedAt',completed_at,'universe',universe,'requested',requested,
 'fresh',fresh,'candidates',candidates,'assessed',assessed,'detected',detected,'stored',stored)
 INTO result FROM radar_momentum_private.scan_runs ORDER BY slot DESC LIMIT 1;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION radar_momentum_private.claim_scan(text,timestamptz),radar_momentum_private.complete_scan(text,timestamptz,jsonb),radar_momentum_private.latest_scan(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_momentum_private.claim_scan(text,timestamptz),radar_momentum_private.complete_scan(text,timestamptz,jsonb),radar_momentum_private.latest_scan(text) TO anon;
CREATE FUNCTION public.radar_momentum_scan_claim(p_token text,p_slot timestamptz) RETURNS text
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_momentum_private.claim_scan(p_token,p_slot) $$;
CREATE FUNCTION public.radar_momentum_scan_complete(p_token text,p_slot timestamptz,p_metrics jsonb) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_momentum_private.complete_scan(p_token,p_slot,p_metrics) $$;
CREATE FUNCTION public.radar_momentum_scan_latest(p_token text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_momentum_private.latest_scan(p_token) $$;
REVOKE ALL ON FUNCTION public.radar_momentum_scan_claim(text,timestamptz),public.radar_momentum_scan_complete(text,timestamptz,jsonb),public.radar_momentum_scan_latest(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_momentum_scan_claim(text,timestamptz),public.radar_momentum_scan_complete(text,timestamptz,jsonb),public.radar_momentum_scan_latest(text) TO anon;
