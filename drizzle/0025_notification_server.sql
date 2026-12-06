-- Apply after 0024. Configure only the digest of the independent server token.
CREATE SCHEMA radar_notification_private;
REVOKE ALL ON SCHEMA radar_notification_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE radar_notification_private.config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 token_digest text NOT NULL CHECK(token_digest ~ '^[a-f0-9]{64}$')
);
ALTER TABLE radar_notification_private.config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_notification_private.config FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON public.radar_notifications FROM service_role;
CREATE FUNCTION public.radar_notification_server(p_token text,p_owner uuid,p_action text,p_row jsonb DEFAULT NULL,p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inserted uuid;
BEGIN
 IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
 SELECT 1 FROM radar_notification_private.config WHERE singleton AND owner=p_owner
 AND token_digest=encode(sha256(convert_to(p_token,'UTF8')),'hex')
 ) THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501'; END IF;
 IF p_action='status' THEN RETURN jsonb_build_object('ready',true); END IF;
 IF p_action='insert' THEN
  IF p_row IS NULL OR jsonb_typeof(p_row)<>'object' OR octet_length(p_row::text)>12000 THEN
   RAISE EXCEPTION 'Invalid row' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.radar_notifications(owner,kind,symbol,title,body,url,dedupe_key,data)
  VALUES(p_owner,p_row->>'kind',p_row->>'symbol',p_row->>'title',p_row->>'body',p_row->>'url',p_row->>'dedupe_key',p_row->'data')
  ON CONFLICT(dedupe_key) DO NOTHING RETURNING id INTO inserted;
  RETURN jsonb_build_object('id',inserted);
 ELSIF p_action='telegram-delivered' THEN
  UPDATE public.radar_notifications SET delivered_telegram_at=now() WHERE owner=p_owner AND id=p_id AND delivered_telegram_at IS NULL;
  RETURN jsonb_build_object('recorded',FOUND);
 END IF;
 RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
END;
$$;
REVOKE ALL ON FUNCTION public.radar_notification_server(text,uuid,text,jsonb,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_notification_server(text,uuid,text,jsonb,uuid) TO anon;
