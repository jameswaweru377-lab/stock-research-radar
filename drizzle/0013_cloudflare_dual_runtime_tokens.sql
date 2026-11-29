-- Separate Cloudflare credentials while preserving the existing Vercel digests and shared rate gate.
ALTER TABLE radar_internal.sec_gate ADD COLUMN IF NOT EXISTS cloudflare_token_sha256 text CHECK (cloudflare_token_sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE radar_studio_private.config ADD COLUMN IF NOT EXISTS cloudflare_token_digest text CHECK (cloudflare_token_digest ~ '^[a-f0-9]{64}$');

CREATE OR REPLACE FUNCTION radar_internal.reserve_sec_slot(p_token text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE gate radar_internal.sec_gate%rowtype; stamp timestamptz; wait_ms integer; supplied_digest text;
BEGIN
  IF p_token IS NULL OR length(p_token) < 43 OR length(p_token) > 128 OR p_token !~ '^[A-Za-z0-9_-]+$' THEN RETURN -1; END IF;
  supplied_digest := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  SELECT * INTO gate FROM radar_internal.sec_gate WHERE singleton = true AND (token_sha256 = supplied_digest OR cloudflare_token_sha256 = supplied_digest) FOR UPDATE;
  IF NOT FOUND THEN RETURN -1; END IF;
  stamp := clock_timestamp();
  IF gate.next_allowed_at > stamp THEN
    wait_ms := ceil(extract(epoch FROM (gate.next_allowed_at - stamp)) * 1000)::integer;
    RETURN least(1500, greatest(20, wait_ms));
  END IF;
  UPDATE radar_internal.sec_gate SET next_allowed_at = stamp + interval '300 milliseconds' WHERE singleton = true;
  RETURN 0;
END;
$$;

CREATE OR REPLACE FUNCTION radar_studio_private.check_token(p_token text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE supplied_digest text;
BEGIN
  IF p_token IS NULL OR length(p_token) <> 64 OR p_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Report storage not authorized' USING ERRCODE = '42501';
  END IF;
  supplied_digest := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  IF NOT EXISTS (SELECT 1 FROM radar_studio_private.config WHERE singleton AND (token_digest = supplied_digest OR cloudflare_token_digest = supplied_digest)) THEN
    RAISE EXCEPTION 'Report storage not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION radar_studio_private.check_token(text) FROM PUBLIC, anon, authenticated, service_role;
-- The existing SEC function and public RPC grants are preserved by CREATE OR REPLACE.
