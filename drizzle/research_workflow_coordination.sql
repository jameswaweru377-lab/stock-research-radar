-- Shared bounded daily scheduling claim for Cloudflare primary / Vercel fallback.
-- Reuses the existing report-token verifier. No report data is exposed.
CREATE TABLE radar_studio_private.workflow_claims (
  job text NOT NULL CHECK (job IN ('discovery','report','issuer','push','luna')),
  utc_day date NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job, utc_day)
);
ALTER TABLE radar_studio_private.workflow_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON radar_studio_private.workflow_claims FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION radar_studio_private.workflow_status(p_token text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  RETURN 'ready';
END $$;
CREATE FUNCTION radar_studio_private.workflow_claim(p_token text,p_job text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inserted integer;
BEGIN
  PERFORM radar_studio_private.check_token(p_token);
  IF p_job IS NULL OR p_job NOT IN ('discovery','report','issuer','push','luna') THEN
    RAISE EXCEPTION 'Invalid workflow job' USING ERRCODE='22023';
  END IF;
  INSERT INTO radar_studio_private.workflow_claims(job,utc_day) VALUES(p_job,(now() AT TIME ZONE 'UTC')::date) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  RETURN CASE WHEN inserted=1 THEN 'claimed' ELSE 'already-run' END;
END $$;
REVOKE ALL ON FUNCTION radar_studio_private.workflow_status(text),radar_studio_private.workflow_claim(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.workflow_status(text),radar_studio_private.workflow_claim(text,text) TO anon;

CREATE FUNCTION public.radar_studio_workflow_status(p_token text) RETURNS text
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.workflow_status(p_token) $$;
CREATE FUNCTION public.radar_studio_workflow_claim(p_token text,p_job text) RETURNS text
LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.workflow_claim(p_token,p_job) $$;
REVOKE ALL ON FUNCTION public.radar_studio_workflow_status(text),public.radar_studio_workflow_claim(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.radar_studio_workflow_status(text),public.radar_studio_workflow_claim(text,text) TO anon;
