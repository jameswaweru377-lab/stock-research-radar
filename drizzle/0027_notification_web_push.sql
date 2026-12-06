-- Apply after 0026 and existing 0006; existing consent does NOT enable alert payloads.
ALTER TABLE radar_push_private.subscriptions ADD COLUMN alert_keys text,
 ADD COLUMN alert_consented_at timestamptz,
 ADD CONSTRAINT radar_alert_keys_shape CHECK(alert_keys IS NULL OR alert_keys ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,300}$');
CREATE FUNCTION public.radar_studio_push_alert(p_token text,p_owner uuid,p_action text,p_digest text DEFAULT NULL,p_ciphertext text DEFAULT NULL,p_keys text DEFAULT NULL,p_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE answer jsonb;
BEGIN
 PERFORM radar_push_private.authorize(p_token,p_owner);
 PERFORM pg_advisory_xact_lock(841203,6001);
 IF p_action='renew' THEN
  IF p_keys IS NULL OR p_keys !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,300}$' THEN RAISE EXCEPTION 'Invalid consent keys' USING ERRCODE='22023'; END IF;
  answer=radar_push_private.account(p_token,p_owner,'subscribe',p_digest,p_ciphertext);
  IF answer->>'status'='registered' THEN
   UPDATE radar_push_private.subscriptions SET alert_keys=p_keys,alert_consented_at=consented_at WHERE owner_id=p_owner AND endpoint_digest=p_digest;
  END IF;
  RETURN answer;
 ELSIF p_action='status' THEN
  SELECT jsonb_build_object('status','registered','expiresAt',expires_at) INTO answer FROM radar_push_private.subscriptions
   WHERE owner_id=p_owner AND endpoint_digest=p_digest AND expires_at>now() AND alert_keys IS NOT NULL AND alert_consented_at=consented_at;
  RETURN coalesce(answer,jsonb_build_object('status','not-registered'));
 ELSIF p_action='targets' THEN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('digest',endpoint_digest,'ciphertext',ciphertext,'consentedAt',consented_at,'keys',alert_keys))
   FROM radar_push_private.subscriptions WHERE owner_id=p_owner AND expires_at>now() AND alert_consented_at=consented_at AND alert_keys IS NOT NULL AND consented_at<=p_at),'[]'::jsonb);
 END IF;
 RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.radar_studio_push_alert(text,uuid,text,text,text,text,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_push_alert(text,uuid,text,text,text,text,timestamptz) TO anon;

ALTER TABLE public.radar_notifications ADD COLUMN push_attempts integer NOT NULL DEFAULT 0,
 ADD COLUMN push_attempt_at timestamptz, ADD COLUMN push_status text;
CREATE FUNCTION public.radar_notification_push_claim(p_token text,p_owner uuid,p_action text,p_data jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target uuid; result jsonb; used integer; cap integer;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
 SELECT 1 FROM radar_notification_private.config WHERE singleton AND owner=p_owner
 AND token_digest=encode(sha256(convert_to(p_token,'UTF8')),'hex')
 ) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
 IF p_action='claim' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_owner::text,1));
  cap=least(15,greatest(0,(p_data->>'limit')::integer));
  SELECT count(*) INTO used FROM public.radar_notifications WHERE owner=p_owner AND push_attempt_at>=date_trunc('day',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi';
  IF coalesce((p_data->>'quiet')::boolean,true) OR used>=cap THEN
   UPDATE public.radar_notifications SET push_status=CASE WHEN coalesce((p_data->>'quiet')::boolean,true) THEN 'not pushed: quiet hours or disabled' ELSE 'not pushed: daily limit' END
    WHERE owner=p_owner AND push_status IS NULL AND kind<>'test';
   RETURN 'null'::jsonb;
  END IF;
  SELECT id INTO target FROM public.radar_notifications WHERE owner=p_owner AND kind<>'test' AND delivered_push_at IS NULL
   AND push_attempts<2 AND (kind='event' OR (data->>'asOf')::timestamptz>=now()-interval '45 minutes')
   AND ((push_status IS NULL AND created_at>=now()-interval '20 minutes') OR (push_status='failed' AND push_attempt_at<=now()-interval '14 minutes' AND push_attempt_at>=now()-interval '35 minutes'))
   ORDER BY created_at,id LIMIT 1 FOR UPDATE;
  IF target IS NULL THEN RETURN 'null'::jsonb; END IF;
  UPDATE public.radar_notifications SET push_attempts=push_attempts+1,push_attempt_at=now(),push_status='claimed' WHERE id=target
   RETURNING jsonb_build_object('id',id,'kind',kind,'symbol',symbol,'title',title,'body',body,'url',url,'dedupe_key',dedupe_key,'data',data,'created_at',created_at) INTO result;
  RETURN result;
 ELSIF p_action='result' THEN
  IF p_data->>'status' NOT IN ('sent','failed','not set up') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  UPDATE public.radar_notifications SET push_status=p_data->>'status',
   delivered_push_at=CASE WHEN p_data->>'status'='sent' THEN now() ELSE delivered_push_at END
   WHERE owner=p_owner AND id=(p_data->>'id')::uuid AND (push_status='claimed' OR kind='test');
  RETURN jsonb_build_object('recorded',FOUND);
 END IF;
 RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.radar_notification_push_claim(text,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_notification_push_claim(text,uuid,text,jsonb) TO anon;
