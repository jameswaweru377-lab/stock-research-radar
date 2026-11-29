-- Bounded personal-use provider request budget, shared across application instances.
CREATE TABLE radar_studio_private.free_provider_quota (
 provider text PRIMARY KEY CHECK (provider IN ('finnhub','alpha-vantage')),
 day_utc date NOT NULL, day_count integer NOT NULL CHECK(day_count>=0),
 minute_utc timestamptz NOT NULL, minute_count integer NOT NULL CHECK(minute_count>=0)
);
ALTER TABLE radar_studio_private.free_provider_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_studio_private.free_provider_quota FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION radar_studio_private.reserve_free_provider(p_token text,p_provider text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamptz := clock_timestamp(); d date := (stamp AT TIME ZONE 'UTC')::date; m timestamptz := date_trunc('minute',stamp); daily_limit integer; minute_limit integer; n integer;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF p_provider='finnhub' THEN daily_limit:=100; minute_limit:=20;
 ELSIF p_provider='alpha-vantage' THEN daily_limit:=20; minute_limit:=5;
 ELSE RETURN false; END IF;
 INSERT INTO radar_studio_private.free_provider_quota AS q(provider,day_utc,day_count,minute_utc,minute_count) VALUES(p_provider,d,1,m,1)
 ON CONFLICT (provider) DO UPDATE SET day_utc=d, day_count=CASE WHEN q.day_utc=d THEN q.day_count+1 ELSE 1 END, minute_utc=m, minute_count=CASE WHEN q.minute_utc=m THEN q.minute_count+1 ELSE 1 END
 WHERE (q.day_utc<d OR(q.day_utc=d AND q.day_count<daily_limit)) AND (q.minute_utc<m OR(q.minute_utc=m AND q.minute_count<minute_limit));
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n=1;
END; $$;
REVOKE ALL ON FUNCTION radar_studio_private.reserve_free_provider(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.reserve_free_provider(text,text) TO anon;
CREATE FUNCTION public.radar_free_provider_reserve(p_token text,p_provider text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.reserve_free_provider(p_token,p_provider); $$;
REVOKE ALL ON FUNCTION public.radar_free_provider_reserve(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_free_provider_reserve(text,text) TO anon;
