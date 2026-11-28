-- Optional no-cost, owner-only background digest consent storage. No keys, users or subscriptions are created.
-- Apply after 0005, keep radar_push_private outside every PostgREST exposed schema.
CREATE SCHEMA radar_push_private;
REVOKE ALL ON SCHEMA radar_push_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA radar_push_private TO anon;

CREATE TABLE radar_push_private.config (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_digest TEXT NOT NULL CHECK (token_digest ~ '^[a-f0-9]{64}$')
);
CREATE TABLE radar_push_private.subscriptions (
  owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint_digest TEXT NOT NULL CHECK (endpoint_digest ~ '^[a-f0-9]{64}$'),
  ciphertext TEXT NOT NULL CHECK (char_length(ciphertext) <= 2850 AND ciphertext ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$'),
  consented_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > consented_at AND expires_at <= consented_at + interval '30 days'),
  last_attempt_session DATE,
  PRIMARY KEY (owner_id, endpoint_digest)
);
ALTER TABLE radar_push_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE radar_push_private.subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE radar_push_private.config, radar_push_private.subscriptions FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_push_private.authorize(p_token TEXT, p_owner UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  IF p_token IS NULL OR p_owner IS NULL OR length(p_token) <> 64 OR p_token !~ '^[a-f0-9]{64}$' OR NOT EXISTS (
    SELECT 1 FROM radar_push_private.config WHERE singleton AND owner_id = p_owner AND token_digest = encode(sha256(convert_to(p_token,'UTF8')),'hex')
  ) THEN
    RAISE EXCEPTION 'Push storage not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION radar_push_private.authorize(TEXT, UUID) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION radar_push_private.account(p_token TEXT, p_owner UUID, p_action TEXT, p_endpoint_digest TEXT, p_ciphertext TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  existing_expiry TIMESTAMPTZ;
  current_count INTEGER;
BEGIN
  PERFORM radar_push_private.authorize(p_token, p_owner);
  IF p_action IS NULL OR p_action NOT IN ('overview','status','subscribe','unsubscribe','revoke-all') OR
    ((p_action IN ('status','subscribe','unsubscribe')) AND (p_endpoint_digest IS NULL OR p_endpoint_digest !~ '^[a-f0-9]{64}$')) OR
    (p_action IN ('overview','revoke-all') AND p_endpoint_digest IS NOT NULL) OR
    (p_action <> 'subscribe' AND p_ciphertext IS NOT NULL) OR
    (p_action = 'subscribe' AND (p_ciphertext IS NULL OR char_length(p_ciphertext) > 2850 OR p_ciphertext !~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]+$')) THEN
    RAISE EXCEPTION 'Invalid push consent operation' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(841203, 6001);
  DELETE FROM radar_push_private.subscriptions WHERE expires_at <= now();
  IF p_action = 'overview' THEN
    SELECT count(*) INTO current_count FROM radar_push_private.subscriptions WHERE owner_id = p_owner;
    RETURN jsonb_build_object('status','ready','count',current_count);
  ELSIF p_action = 'revoke-all' THEN
    DELETE FROM radar_push_private.subscriptions WHERE owner_id = p_owner;
    RETURN jsonb_build_object('status','revoked');
  ELSIF p_action = 'unsubscribe' THEN
    DELETE FROM radar_push_private.subscriptions WHERE owner_id = p_owner AND endpoint_digest = p_endpoint_digest;
    RETURN jsonb_build_object('status','revoked');
  END IF;
  SELECT expires_at INTO existing_expiry FROM radar_push_private.subscriptions WHERE owner_id = p_owner AND endpoint_digest = p_endpoint_digest;
  IF p_action = 'status' THEN
    IF existing_expiry IS NULL THEN RETURN jsonb_build_object('status','not-registered'); END IF;
    RETURN jsonb_build_object('status','registered','expiresAt',existing_expiry);
  END IF;
  SELECT count(*) INTO current_count FROM radar_push_private.subscriptions WHERE owner_id = p_owner;
  IF current_count >= 4 AND existing_expiry IS NULL THEN RETURN jsonb_build_object('status','limit'); END IF;
  -- Renewal only follows an explicit user action. Never reset last_attempt_session during renewal.
  INSERT INTO radar_push_private.subscriptions(owner_id,endpoint_digest,ciphertext,consented_at,expires_at)
    VALUES(p_owner,p_endpoint_digest,p_ciphertext,now(),now()+interval '30 days')
    ON CONFLICT (owner_id,endpoint_digest) DO UPDATE SET ciphertext=EXCLUDED.ciphertext,consented_at=EXCLUDED.consented_at,expires_at=EXCLUDED.expires_at;
  RETURN jsonb_build_object('status','registered','expiresAt',now()+interval '30 days');
END;
$$;
REVOKE ALL ON FUNCTION radar_push_private.account(TEXT,UUID,TEXT,TEXT,TEXT) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_push_private.account(TEXT,UUID,TEXT,TEXT,TEXT) TO anon;

CREATE FUNCTION radar_push_private.claim(p_token TEXT, p_owner UUID, p_session DATE) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  report_at TIMESTAMPTZ;
  result JSONB;
BEGIN
  PERFORM radar_push_private.authorize(p_token,p_owner);
  IF p_session IS NULL OR p_session <> (now() AT TIME ZONE 'America/New_York')::date - 1 OR extract(isodow FROM p_session)>5 THEN
    RETURN '[]'::jsonb;
  END IF;
  SELECT archived_at INTO report_at FROM radar_studio_private.daily_reports WHERE session_date=p_session;
  IF report_at IS NULL THEN RETURN '[]'::jsonb; END IF;
  PERFORM pg_advisory_xact_lock(841203, 6001);
  DELETE FROM radar_push_private.subscriptions WHERE expires_at <= now();
  -- Claim once before network delivery. No duplicate send on job retries or crashes. No retroactive push for newly consenting devices.
  WITH eligible AS (
    SELECT endpoint_digest FROM radar_push_private.subscriptions WHERE owner_id=p_owner AND expires_at>now() AND consented_at<=report_at
      AND (last_attempt_session IS NULL OR last_attempt_session<p_session) ORDER BY endpoint_digest LIMIT 4
  ), marked AS (
    UPDATE radar_push_private.subscriptions s SET last_attempt_session=p_session FROM eligible e
      WHERE s.owner_id=p_owner AND s.endpoint_digest=e.endpoint_digest
      RETURNING s.endpoint_digest,s.ciphertext,s.consented_at
  ) SELECT coalesce(jsonb_agg(jsonb_build_object('digest',endpoint_digest,'ciphertext',ciphertext,'consentedAt',consented_at)),'[]'::jsonb) INTO result FROM marked;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION radar_push_private.claim(TEXT,UUID,DATE) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_push_private.claim(TEXT,UUID,DATE) TO anon;

CREATE FUNCTION radar_push_private.expire(p_token TEXT,p_owner UUID,p_endpoint_digest TEXT,p_consented_at TIMESTAMPTZ) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM radar_push_private.authorize(p_token,p_owner);
  IF p_endpoint_digest IS NULL OR p_endpoint_digest !~ '^[a-f0-9]{64}$' OR p_consented_at IS NULL THEN
    RAISE EXCEPTION 'Invalid push expiration' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(841203,6001);
  -- Expired-provider response can remove only the specific claimed consent, not a later renewal.
  DELETE FROM radar_push_private.subscriptions WHERE owner_id=p_owner AND endpoint_digest=p_endpoint_digest AND consented_at=p_consented_at;
  RETURN 'revoked';
END;
$$;
REVOKE ALL ON FUNCTION radar_push_private.expire(TEXT,UUID,TEXT,TIMESTAMPTZ) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION radar_push_private.expire(TEXT,UUID,TEXT,TIMESTAMPTZ) TO anon;

CREATE FUNCTION public.radar_studio_push_account(p_token TEXT,p_owner UUID,p_action TEXT,p_endpoint_digest TEXT,p_ciphertext TEXT) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_push_private.account(p_token,p_owner,p_action,p_endpoint_digest,p_ciphertext); $$;
CREATE FUNCTION public.radar_studio_push_claim(p_token TEXT,p_owner UUID,p_session DATE) RETURNS JSONB
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_push_private.claim(p_token,p_owner,p_session); $$;
CREATE FUNCTION public.radar_studio_push_expire(p_token TEXT,p_owner UUID,p_endpoint_digest TEXT,p_consented_at TIMESTAMPTZ) RETURNS TEXT
LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$ SELECT radar_push_private.expire(p_token,p_owner,p_endpoint_digest,p_consented_at); $$;
REVOKE ALL ON FUNCTION public.radar_studio_push_account(TEXT,UUID,TEXT,TEXT,TEXT), public.radar_studio_push_claim(TEXT,UUID,DATE), public.radar_studio_push_expire(TEXT,UUID,TEXT,TIMESTAMPTZ) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_push_account(TEXT,UUID,TEXT,TEXT,TEXT), public.radar_studio_push_claim(TEXT,UUID,DATE), public.radar_studio_push_expire(TEXT,UUID,TEXT,TIMESTAMPTZ) TO anon;
-- Owner inserts a verified existing account UUID and SHA-256 digest of the independently generated 64-hex RPC token separately.
