-- My Holdings, one row per user and day, saved only when the owner asks for it on the website.
-- Additive. Same owner-only access as radar_watchlist_items. The route validates every holding; the
-- checks here only bound size and shape.
CREATE TABLE public.radar_holdings_snapshots (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  holdings JSONB NOT NULL CHECK (CASE WHEN jsonb_typeof(holdings) = 'array' THEN jsonb_array_length(holdings) BETWEEN 1 AND 100 ELSE false END AND pg_column_size(holdings) <= 200000),
  removed JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (CASE WHEN jsonb_typeof(removed) = 'array' THEN jsonb_array_length(removed) <= 100 ELSE false END AND pg_column_size(removed) <= 100000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.radar_holdings_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.radar_holdings_snapshots FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.radar_holdings_snapshots TO authenticated;
-- The owner and the day of a saved row cannot be changed.
GRANT UPDATE (holdings, removed, updated_at) ON TABLE public.radar_holdings_snapshots TO authenticated;
CREATE POLICY owner_read ON public.radar_holdings_snapshots FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY owner_insert ON public.radar_holdings_snapshots FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY owner_update ON public.radar_holdings_snapshots FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true')
  WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY owner_delete ON public.radar_holdings_snapshots FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
NOTIFY pgrst, 'reload schema';
-- Rollback (deletes the account copy; browser copies are not affected):
-- DROP TABLE public.radar_holdings_snapshots;
