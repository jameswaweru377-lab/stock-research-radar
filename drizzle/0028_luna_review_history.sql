-- Read-only history of saved Luna reviews for the Luna scorecard (up to 200, newest first).
-- Additive: no table changes. Safe to run once; remove with the two DROP FUNCTION lines below.
CREATE FUNCTION radar_studio_private.luna_history(p_token text,p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 RETURN coalesce((SELECT jsonb_agg(report ORDER BY reserved_at DESC) FROM (SELECT report,reserved_at FROM radar_studio_private.luna_events WHERE report IS NOT NULL ORDER BY reserved_at DESC LIMIT greatest(1,least(coalesce(p_limit,200),200))) a),'[]'::jsonb);
END; $$;
CREATE FUNCTION public.radar_luna_history(p_token text,p_limit integer) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.luna_history(p_token,p_limit); $$;
REVOKE ALL ON FUNCTION radar_studio_private.luna_history(text,integer),public.radar_luna_history(text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.luna_history(text,integer),public.radar_luna_history(text,integer) TO anon;
-- Rollback:
-- DROP FUNCTION public.radar_luna_history(text,integer);
-- DROP FUNCTION radar_studio_private.luna_history(text,integer);
