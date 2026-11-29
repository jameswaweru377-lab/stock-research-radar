-- 30 daily permits, 10/minute, and 950 over any rolling 32 UTC dates.
CREATE TABLE radar_studio_private.sentisense_quota (
 day_utc date PRIMARY KEY, day_count integer NOT NULL CHECK(day_count>=0),
 minute_utc timestamptz NOT NULL, minute_count integer NOT NULL CHECK(minute_count>=0)
);
ALTER TABLE radar_studio_private.sentisense_quota ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_studio_private.sentisense_quota FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION radar_studio_private.reserve_sentisense(p_token text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamptz; d date; m timestamptz; n integer; used integer;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 PERFORM pg_advisory_xact_lock(735916,1);
 stamp:=clock_timestamp();d:=(stamp AT TIME ZONE 'UTC')::date;m:=date_trunc('minute',stamp);
 SELECT COALESCE(sum(day_count),0) INTO used FROM radar_studio_private.sentisense_quota WHERE day_utc>=d-31;
 IF used>=950 THEN RETURN false; END IF;
 INSERT INTO radar_studio_private.sentisense_quota AS q(day_utc,day_count,minute_utc,minute_count) VALUES(d,1,m,1)
 ON CONFLICT(day_utc) DO UPDATE SET day_count=q.day_count+1,minute_utc=m,minute_count=CASE WHEN q.minute_utc=m THEN q.minute_count+1 ELSE 1 END
 WHERE q.day_count<30 AND (q.minute_utc<m OR(q.minute_utc=m AND q.minute_count<10));
 GET DIAGNOSTICS n=ROW_COUNT;
 DELETE FROM radar_studio_private.sentisense_quota WHERE day_utc<d-31;
 RETURN n=1;
END; $$;
REVOKE ALL ON FUNCTION radar_studio_private.reserve_sentisense(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.reserve_sentisense(text) TO anon;
CREATE FUNCTION public.radar_sentisense_reserve(p_token text) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.reserve_sentisense(p_token); $$;
REVOKE ALL ON FUNCTION public.radar_sentisense_reserve(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_sentisense_reserve(text) TO anon;
