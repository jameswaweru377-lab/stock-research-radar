-- Optional paid AI, disabled until owner explicitly activates. Global quota is
-- transactional, independent of browser or deployment instance.
CREATE TABLE radar_studio_private.luna_events (
 event_key text PRIMARY KEY CHECK(event_key ~ '^[a-f0-9]{64}$'),
 reserved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 report jsonb CHECK(report IS NULL OR octet_length(report::text)<=10000)
);
CREATE INDEX luna_events_reserved_at_idx ON radar_studio_private.luna_events(reserved_at);
ALTER TABLE radar_studio_private.luna_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.luna_events FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION radar_studio_private.luna_reserve(p_token text,p_keys text[]) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamptz; k text; d timestamptz; m timestamptz;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF coalesce(cardinality(p_keys),0) NOT BETWEEN 1 AND 20 THEN RETURN NULL; END IF;
 PERFORM pg_advisory_xact_lock(728137,1201);
 stamp:=clock_timestamp();
 d:=date_trunc('day', stamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 m:=date_trunc('month', stamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 -- Reserve $0.0007 per attempt ($0.42/600 attempts). Never refund failures.
 IF (SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=d)>=20
 OR (SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=m)>=600
 OR EXISTS(SELECT 1 FROM radar_studio_private.luna_events WHERE reserved_at>stamp-interval '1 minute') THEN RETURN NULL; END IF;
 FOREACH k IN ARRAY p_keys LOOP
  IF k ~ '^[a-f0-9]{64}$' THEN
   INSERT INTO radar_studio_private.luna_events(event_key,reserved_at) VALUES(k,stamp) ON CONFLICT DO NOTHING;
   IF FOUND THEN RETURN k; END IF;
  END IF;
 END LOOP;
 RETURN NULL;
END; $$;
CREATE FUNCTION radar_studio_private.luna_save(p_token text,p_key text,p_report jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF p_report IS NULL OR octet_length(p_report::text)>10000 OR p_report->>'key' IS DISTINCT FROM p_key THEN RETURN false; END IF;
 UPDATE radar_studio_private.luna_events SET report=p_report WHERE event_key=p_key AND report IS NULL;
 RETURN FOUND;
END; $$;
CREATE FUNCTION radar_studio_private.luna_read(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN jsonb_build_object('dayUsed',(SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=date_trunc('day',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
 'monthUsed',(SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
 'reports',coalesce((SELECT jsonb_agg(report ORDER BY reserved_at DESC) FROM (SELECT report,reserved_at FROM radar_studio_private.luna_events WHERE report IS NOT NULL ORDER BY reserved_at DESC LIMIT 20) a),'[]'::jsonb));
END; $$;
REVOKE ALL ON FUNCTION radar_studio_private.luna_reserve(text,text[]),radar_studio_private.luna_save(text,text,jsonb),radar_studio_private.luna_read(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.luna_reserve(text,text[]),radar_studio_private.luna_save(text,text,jsonb),radar_studio_private.luna_read(text) TO anon;
CREATE FUNCTION public.radar_luna_reserve(p_token text,p_keys text[]) RETURNS text LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.luna_reserve(p_token,p_keys); $$;
CREATE FUNCTION public.radar_luna_save(p_token text,p_key text,p_report jsonb) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.luna_save(p_token,p_key,p_report); $$;
CREATE FUNCTION public.radar_luna_read(p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.luna_read(p_token); $$;
REVOKE ALL ON FUNCTION public.radar_luna_reserve(text,text[]),public.radar_luna_save(text,text,jsonb),public.radar_luna_read(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_luna_reserve(text,text[]),public.radar_luna_save(text,text,jsonb),public.radar_luna_read(text) TO anon;
