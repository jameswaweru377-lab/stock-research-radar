-- Owner setup for the notification feature merged in #216.
-- Run the whole file in the Supabase SQL Editor as the project database owner.
-- Replace ONLY <OWNER_UUID> and <TOKEN_SHA256> (including angle brackets).
-- The raw token belongs ONLY in the Cloudflare runtime Secret.
-- Re-running with the same owner and hash keeps all existing inbox rows/settings.
BEGIN;

-- Earlier account-sync and daily-report push migrations must already exist.
DO $$
BEGIN
 IF to_regclass('public.radar_watchlist_items') IS NULL
    OR to_regclass('radar_push_private.subscriptions') IS NULL
    OR to_regclass('radar_push_private.config') IS NULL
    OR to_regprocedure('radar_push_private.authorize(text,uuid)') IS NULL
    OR to_regprocedure('radar_push_private.account(text,uuid,text,text,text)') IS NULL THEN
  RAISE EXCEPTION 'Missing account or push storage. Follow Step 1 in NOTIFICATIONS_SETUP.md.';
 END IF;
END;
$$;

-- 0024_radar_notifications.sql
-- Apply in a transaction. No client insertion or delivery metadata updates.
CREATE TABLE IF NOT EXISTS public.radar_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('watchlist-move','runner','event','digest','test')),
 symbol text CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
 body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
 url text NOT NULL CHECK (url ~ '^/(notifications|market-analysis|stocks/[A-Z][A-Z0-9.-]{0,9})$'),
 dedupe_key text NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 delivered_push_at timestamptz,
 delivered_telegram_at timestamptz,
 data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data ? 'source' AND data ? 'asOf')
);
CREATE INDEX IF NOT EXISTS radar_notifications_recent ON public.radar_notifications(owner,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS radar_notifications_unread ON public.radar_notifications(owner) WHERE read_at IS NULL;
ALTER TABLE public.radar_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.radar_notifications FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE(read_at) ON public.radar_notifications TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.radar_notifications TO service_role;
DROP POLICY IF EXISTS owner_read ON public.radar_notifications;
CREATE POLICY owner_read ON public.radar_notifications FOR SELECT TO authenticated
 USING ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
DROP POLICY IF EXISTS owner_mark_read ON public.radar_notifications;
CREATE POLICY owner_mark_read ON public.radar_notifications FOR UPDATE TO authenticated
 USING ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true')
 WITH CHECK ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
-- Retention is server-only, scoped to the configured owner.

-- Owner-triggered retention cannot delete recent rows or another account's rows.
CREATE OR REPLACE FUNCTION public.radar_notifications_prune() RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE removed bigint;
BEGIN
 IF auth.uid() IS NULL OR (auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'false' THEN
  RAISE EXCEPTION 'Owner session required' USING ERRCODE='42501';
 END IF;
 DELETE FROM public.radar_notifications WHERE owner=auth.uid() AND created_at<now()-interval '30 days';
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN removed;
END;
$$;
REVOKE ALL ON FUNCTION public.radar_notifications_prune() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_notifications_prune() TO authenticated;

-- 0025_notification_server.sql
-- Apply after 0024. Configure only the digest of the independent server token.
CREATE SCHEMA IF NOT EXISTS radar_notification_private;
REVOKE ALL ON SCHEMA radar_notification_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE IF NOT EXISTS radar_notification_private.config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 owner uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 token_digest text NOT NULL CHECK(token_digest ~ '^[a-f0-9]{64}$')
);
ALTER TABLE radar_notification_private.config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_notification_private.config FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON public.radar_notifications FROM service_role;
CREATE OR REPLACE FUNCTION public.radar_notification_server(p_token text,p_owner uuid,p_action text,p_row jsonb DEFAULT NULL,p_id uuid DEFAULT NULL)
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

-- 0026_notification_engine.sql
-- Apply after 0025. Server-only settings and delivery claim state.
CREATE TABLE IF NOT EXISTS radar_notification_private.settings (
 owner uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<4096)
);
ALTER TABLE radar_notification_private.settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_notification_private.settings FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.radar_notifications ADD COLUMN IF NOT EXISTS telegram_attempts integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS telegram_attempt_at timestamptz,
 ADD COLUMN IF NOT EXISTS telegram_status text;
CREATE OR REPLACE FUNCTION public.radar_notification_engine(p_token text,p_owner uuid,p_action text,p_data jsonb DEFAULT NULL)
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

-- 0027_notification_web_push.sql
-- Apply after 0026 and existing 0006; existing consent does NOT enable alert payloads.
ALTER TABLE radar_push_private.subscriptions ADD COLUMN IF NOT EXISTS alert_keys text,
 ADD COLUMN IF NOT EXISTS alert_consented_at timestamptz;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='radar_push_private.subscriptions'::regclass AND conname='radar_alert_keys_shape') THEN
  ALTER TABLE radar_push_private.subscriptions ADD CONSTRAINT radar_alert_keys_shape CHECK(alert_keys IS NULL OR alert_keys ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{1,300}$');
 END IF;
END;
$$;
CREATE OR REPLACE FUNCTION public.radar_studio_push_alert(p_token text,p_owner uuid,p_action text,p_digest text DEFAULT NULL,p_ciphertext text DEFAULT NULL,p_keys text DEFAULT NULL,p_at timestamptz DEFAULT NULL)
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

ALTER TABLE public.radar_notifications ADD COLUMN IF NOT EXISTS push_attempts integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS push_attempt_at timestamptz, ADD COLUMN IF NOT EXISTS push_status text;
CREATE OR REPLACE FUNCTION public.radar_notification_push_claim(p_token text,p_owner uuid,p_action text,p_data jsonb DEFAULT NULL)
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

-- Configure the single verified owner. Re-running may rotate the hash for
-- that same owner, but cannot silently change ownership.
DO $$
DECLARE
 selected_owner uuid := '<OWNER_UUID>'::uuid;
 selected_digest text := '<TOKEN_SHA256>';
BEGIN
 IF selected_digest !~ '^[a-f0-9]{64}$' THEN
  RAISE EXCEPTION 'Replace TOKEN_SHA256 with the lowercase SHA-256 hash, not the raw token.';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id=selected_owner) THEN
  RAISE EXCEPTION 'Owner UUID is not in Authentication > Users.';
 END IF;
 IF EXISTS (SELECT 1 FROM radar_push_private.config WHERE owner_id<>selected_owner) THEN
  RAISE EXCEPTION 'Existing push owner differs. Verify both owner IDs before continuing.';
 END IF;
 INSERT INTO radar_notification_private.config(singleton,owner,token_digest)
 VALUES (true,selected_owner,selected_digest)
 ON CONFLICT (singleton) DO UPDATE SET token_digest=EXCLUDED.token_digest
 WHERE radar_notification_private.config.owner=EXCLUDED.owner;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Existing notification owner differs. Verify both owner IDs before continuing.';
 END IF;
END;
$$;

COMMIT;
