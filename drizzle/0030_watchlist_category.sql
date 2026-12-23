-- Existing saved symbols remain normal. Keep the existing owner-scoped RLS and primary key.
ALTER TABLE public.radar_watchlist_items
 ADD COLUMN category TEXT NOT NULL DEFAULT 'normal'
 CONSTRAINT radar_watchlist_category_check CHECK (category IN ('normal','volatile'));
GRANT UPDATE (category) ON TABLE public.radar_watchlist_items TO authenticated;
NOTIFY pgrst, 'reload schema';
