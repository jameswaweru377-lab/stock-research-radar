-- Aggregate operational counters only; no headlines, tickers, tokens, or watchlists.
CREATE TABLE radar_studio_private.news_usage_daily (
 day_utc date NOT NULL,
 source text NOT NULL CHECK(source IN ('alpaca','finnhub','today','stock')),
 metric text NOT NULL CHECK(metric IN ('requests','errors','rateLimited','quotaBlocked','cacheHits','examined','retained','evaluations','screened','eligible','displayed','fallbackSkipped','fallbackChecked')),
 amount bigint NOT NULL CHECK(amount>=0 AND amount<=2147483647),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(day_utc,source,metric)
);
ALTER TABLE radar_studio_private.news_usage_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_studio_private.news_usage_daily FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION radar_studio_private.news_usage_record(p_token text,p_rows jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb; d date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>8192 THEN
  RAISE EXCEPTION 'Invalid usage counters' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_rows)>52 THEN RAISE EXCEPTION 'Too many counters' USING ERRCODE='22023'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR NOT (r ?& ARRAY['source','metric','count']) OR r-ARRAY['source','metric','count']<>'{}'::jsonb
    OR coalesce(r->>'source','') NOT IN ('alpaca','finnhub','today','stock')
    OR coalesce(r->>'metric','') NOT IN ('requests','errors','rateLimited','quotaBlocked','cacheHits','examined','retained','evaluations','screened','eligible','displayed','fallbackSkipped','fallbackChecked')
    OR jsonb_typeof(r->'count') IS DISTINCT FROM 'number' OR coalesce(r->>'count','') !~ '^[1-9][0-9]{0,4}$'
    THEN RAISE EXCEPTION 'Invalid usage counter' USING ERRCODE='22023';
  END IF;
 END LOOP;
 INSERT INTO radar_studio_private.news_usage_daily AS u(day_utc,source,metric,amount)
 SELECT d,value->>'source',value->>'metric',sum((value->>'count')::bigint)
 FROM jsonb_array_elements(p_rows) GROUP BY 2,3 ORDER BY 2,3
 ON CONFLICT(day_utc,source,metric) DO UPDATE SET amount=least(2147483647,u.amount+excluded.amount),updated_at=clock_timestamp();
 -- Bound storage. Only our aggregate telemetry is pruned.
 DELETE FROM radar_studio_private.news_usage_daily WHERE day_utc<d-30;
 RETURN true;
END; $$;

CREATE FUNCTION radar_studio_private.news_usage_read(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamptz:=clock_timestamp(); d date:=(stamp AT TIME ZONE 'UTC')::date;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN jsonb_build_object('day',d,'asOf',stamp,
  'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('day',day_utc,'source',source,'metric',metric,'count',amount,'updatedAt',updated_at) ORDER BY day_utc,source,metric)
    FROM radar_studio_private.news_usage_daily WHERE day_utc BETWEEN d-6 AND d),'[]'::jsonb),
  'finnhub',jsonb_build_object(
    'dayUsed',coalesce((SELECT day_count FROM radar_studio_private.free_provider_quota WHERE provider='finnhub' AND day_utc=d),0),
    'minuteUsed',coalesce((SELECT minute_count FROM radar_studio_private.free_provider_quota WHERE provider='finnhub' AND minute_utc=date_trunc('minute',stamp)),0),
    'dayLimit',100,'minuteLimit',20));
END; $$;
CREATE FUNCTION public.radar_news_usage_record(p_token text,p_rows jsonb) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.news_usage_record(p_token,p_rows); $$;
CREATE FUNCTION public.radar_news_usage_read(p_token text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.news_usage_read(p_token); $$;
REVOKE ALL ON FUNCTION radar_studio_private.news_usage_record(text,jsonb),radar_studio_private.news_usage_read(text),public.radar_news_usage_record(text,jsonb),public.radar_news_usage_read(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.news_usage_record(text,jsonb),radar_studio_private.news_usage_read(text),public.radar_news_usage_record(text,jsonb),public.radar_news_usage_read(text) TO anon;
