-- Apply after 0025. Server-only settings and delivery claim state.
CREATE TABLE radar_notification_private.settings (
 owner uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<4096)
);
ALTER TABLE radar_notification_private.settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_notification_private.settings FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.radar_notifications ADD COLUMN telegram_attempts integer NOT NULL DEFAULT 0,
 ADD COLUMN telegram_attempt_at timestamptz,
 ADD COLUMN telegram_status text;
CREATE FUNCTION public.radar_notification_engine(p_token text,p_owner uuid,p_action text,p_data jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; target uuid; used integer; limit_count integer;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
 SELECT 1 FROM radar_notification_private.config WHERE singleton AND owner=p_owner
 AND token_digest=encode(sha256(convert_to(p_token,'UTF8')),'hex')
 ) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
 IF p_action='settings' THEN
  RETURN coalesce((SELECT data FROM radar_notification_private.settings WHERE owner=p_owner),'null'::jsonb);
 ELSIF p_action='save-settings' THEN
  INSERT INTO radar_notification_private.settings(owner,data) VALUES(p_owner,p_data)
  ON CONFLICT(owner) DO UPDATE SET data=excluded.data;
  RETURN jsonb_build_object('saved',true);
 ELSIF p_action='state' THEN
  DELETE FROM public.radar_notifications WHERE owner=p_owner AND created_at<now()-interval '30 days';
  RETURN jsonb_build_object(
   'settings',(SELECT data FROM radar_notification_private.settings WHERE owner=p_owner),
   'watchlist',coalesce((SELECT jsonb_agg(symbol) FROM public.radar_watchlist_items WHERE user_id=p_owner),'[]'::jsonb),
   'history',coalesce((SELECT jsonb_agg(jsonb_build_object('symbol',symbol,'kind',kind,'created_at',created_at,'data',data,'dedupe_key',dedupe_key)) FROM public.radar_notifications WHERE owner=p_owner AND created_at>=now()-interval '3 days'),'[]'::jsonb));
 ELSIF p_action='claim' THEN
  -- Serialize claims for the single owner. Count attempts, including failures, conservatively.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,0));
  limit_count=least(15,greatest(0,(p_data->>'limit')::integer));
  SELECT count(*) INTO used FROM public.radar_notifications WHERE owner=p_owner AND telegram_attempt_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi';
  IF coalesce((p_data->>'quiet')::boolean,true) OR used>=limit_count THEN
   UPDATE public.radar_notifications SET telegram_status=CASE WHEN coalesce((p_data->>'quiet')::boolean,true) THEN CASE WHEN p_data->>'reason' IN ('not pushed: quiet hours','not pushed: channel disabled','not pushed: Telegram not set up') THEN p_data->>'reason' ELSE 'not pushed' END ELSE 'not pushed: daily limit' END
    WHERE owner=p_owner AND telegram_status IS NULL AND kind<>'test';
   RETURN 'null'::jsonb;
  END IF;
  SELECT id INTO target FROM public.radar_notifications WHERE owner=p_owner AND kind<>'test' AND delivered_telegram_at IS NULL
   AND telegram_attempts<2 AND (kind='event' OR (data->>'asOf')::timestamptz>=now()-interval '45 minutes') AND ((telegram_status IS NULL AND created_at>=now()-interval '20 minutes') OR (telegram_status='failed' AND telegram_attempt_at<=now()-interval '14 minutes' AND telegram_attempt_at>=now()-interval '35 minutes'))
   ORDER BY created_at,id LIMIT 1 FOR UPDATE;
  IF target IS NULL THEN RETURN 'null'::jsonb; END IF;
  UPDATE public.radar_notifications SET telegram_attempts=telegram_attempts+1,telegram_attempt_at=now(),telegram_status='claimed' WHERE id=target
   RETURNING jsonb_build_object('id',id,'kind',kind,'symbol',symbol,'title',title,'body',body,'url',url,'dedupe_key',dedupe_key,'data',data) INTO result;
  RETURN result;
 ELSIF p_action='failed' THEN
  UPDATE public.radar_notifications SET telegram_status='failed' WHERE owner=p_owner AND id=(p_data->>'id')::uuid AND telegram_status='claimed';
  RETURN jsonb_build_object('recorded',FOUND);
 END IF;
 RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.radar_notification_engine(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_notification_engine(text,uuid,text,jsonb) TO anon;
