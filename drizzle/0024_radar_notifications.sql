-- Apply in a transaction. No client insertion or delivery metadata updates.
CREATE TABLE public.radar_notifications (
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
CREATE INDEX radar_notifications_recent ON public.radar_notifications(owner,created_at DESC,id DESC);
CREATE INDEX radar_notifications_unread ON public.radar_notifications(owner) WHERE read_at IS NULL;
ALTER TABLE public.radar_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.radar_notifications FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE(read_at) ON public.radar_notifications TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.radar_notifications TO service_role;
CREATE POLICY owner_read ON public.radar_notifications FOR SELECT TO authenticated
 USING ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY owner_mark_read ON public.radar_notifications FOR UPDATE TO authenticated
 USING ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true')
 WITH CHECK ((SELECT auth.uid())=owner AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
-- Retention is server-only, scoped to the configured owner.

-- Owner-triggered retention cannot delete recent rows or another account's rows.
CREATE FUNCTION public.radar_notifications_prune() RETURNS bigint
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
