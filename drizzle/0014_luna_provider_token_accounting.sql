ALTER TABLE radar_studio_private.luna_events ADD COLUMN input_tokens integer, ADD COLUMN output_tokens integer, ADD CONSTRAINT luna_token_pair CHECK ((input_tokens IS NULL AND output_tokens IS NULL) OR (input_tokens IS NOT NULL AND output_tokens IS NOT NULL AND input_tokens>=0 AND output_tokens>=0));
CREATE FUNCTION radar_studio_private.luna_record_usage(p_token text,p_key text,p_input integer,p_output integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 IF p_input IS NULL OR p_output IS NULL OR p_input<0 OR p_output<0 THEN RETURN false; END IF;
 UPDATE radar_studio_private.luna_events SET input_tokens=p_input,output_tokens=p_output WHERE event_key=p_key AND input_tokens IS NULL AND output_tokens IS NULL;
 RETURN FOUND;
END; $$;
CREATE FUNCTION public.radar_luna_record_usage(p_token text,p_key text,p_input integer,p_output integer) RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT radar_studio_private.luna_record_usage(p_token,p_key,p_input,p_output); $$;
REVOKE ALL ON FUNCTION radar_studio_private.luna_record_usage(text,text,integer,integer),public.radar_luna_record_usage(text,text,integer,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION radar_studio_private.luna_record_usage(text,text,integer,integer),public.radar_luna_record_usage(text,text,integer,integer) TO anon;
CREATE OR REPLACE FUNCTION radar_studio_private.luna_read(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d timestamptz; m timestamptz; stamp timestamptz;
BEGIN
 PERFORM radar_studio_private.check_token(p_token);
 stamp:=clock_timestamp();d:=date_trunc('day',stamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';m:=date_trunc('month',stamp AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 RETURN jsonb_build_object('dayUsed',(SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=d),
 'monthUsed',(SELECT count(*) FROM radar_studio_private.luna_events WHERE reserved_at>=m),
 'dayTokens',(SELECT jsonb_build_object('input',coalesce(sum(input_tokens),0),'output',coalesce(sum(output_tokens),0),'knownAttempts',count(input_tokens),'unknownAttempts',count(*)-count(input_tokens)) FROM radar_studio_private.luna_events WHERE reserved_at>=d),
 'monthTokens',(SELECT jsonb_build_object('input',coalesce(sum(input_tokens),0),'output',coalesce(sum(output_tokens),0),'knownAttempts',count(input_tokens),'unknownAttempts',count(*)-count(input_tokens)) FROM radar_studio_private.luna_events WHERE reserved_at>=m),
 'reports',coalesce((SELECT jsonb_agg(report ORDER BY reserved_at DESC) FROM (SELECT report,reserved_at FROM radar_studio_private.luna_events WHERE report IS NOT NULL ORDER BY reserved_at DESC LIMIT 20) a),'[]'::jsonb));
END; $$;
