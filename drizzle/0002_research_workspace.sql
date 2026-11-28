-- Supabase/Postgres research workspace foundation, no live execution.
-- On a fresh Supabase project, apply 0001 and 0002 in ONE transaction.
-- Phase-2 issuer/filing tables are server-only; don't expose their original defaults.
ALTER TABLE public.issuers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.securities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sec_filings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.issuers, public.securities, public.sec_filings,
  public.financial_facts, public.ingestion_runs FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.issuers_id_seq, public.securities_id_seq,
  public.sec_filings_id_seq, public.financial_facts_id_seq, public.ingestion_runs_id_seq
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.radar_watchlist_items (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol)
);

CREATE TABLE public.radar_research_notes (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
  stage TEXT NOT NULL CHECK (stage IN ('inbox', 'investigating', 'shortlist', 'archived')),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol)
);

-- Single-symbol, user-attested licensed/authorized daily observations.
-- Missing/unknown adjustments and incomplete samples must not be presented as adjusted returns.
CREATE TABLE public.radar_history_datasets (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  symbol TEXT NOT NULL CHECK (symbol ~ '^[A-Z][A-Z0-9.-]{0,9}$'),
  source TEXT NOT NULL CHECK (char_length(btrim(source)) BETWEEN 1 AND 200),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('authorized-user-import', 'authorized-provider-export')),
  authorization_attested BOOLEAN NOT NULL CHECK (authorization_attested),
  adjustment_method TEXT NOT NULL CHECK (adjustment_method IN ('split-adjusted', 'unadjusted', 'unknown')),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  coverage_note TEXT NOT NULL CHECK (char_length(btrim(coverage_note)) BETWEEN 1 AND 2000),
  source_retrieved_at TIMESTAMPTZ NOT NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (source_retrieved_at <= imported_at),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE public.radar_daily_bars (
  user_id UUID NOT NULL DEFAULT auth.uid(),
  dataset_id UUID NOT NULL,
  session_date DATE NOT NULL,
  open_price NUMERIC(20, 8) CHECK (open_price BETWEEN 0.00000001 AND 100000000000),
  high_price NUMERIC(20, 8) CHECK (high_price BETWEEN 0.00000001 AND 100000000000),
  low_price NUMERIC(20, 8) CHECK (low_price BETWEEN 0.00000001 AND 100000000000),
  close_price NUMERIC(20, 8) NOT NULL CHECK (close_price BETWEEN 0.00000001 AND 100000000000),
  volume BIGINT CHECK (volume >= 0),
  CHECK (high_price >= low_price),
  CHECK (high_price >= open_price AND high_price >= close_price),
  CHECK (low_price <= open_price AND low_price <= close_price),
  -- Owner-qualified FK prevents linking a user's rows to another user's import.
  FOREIGN KEY (user_id, dataset_id) REFERENCES public.radar_history_datasets(user_id, id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, dataset_id, session_date)
);

CREATE TABLE public.radar_research_reports (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('daily-digest', 'backtest', 'research-summary')),
  evidence_status TEXT NOT NULL CHECK (evidence_status IN ('synthetic-demo', 'unavailable', 'authorized-import', 'provider-data')),
  source TEXT NOT NULL CHECK (char_length(btrim(source)) BETWEEN 1 AND 200),
  evidence_as_of TIMESTAMPTZ,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (evidence_as_of <= generated_at),
  summary TEXT NOT NULL CHECK (char_length(summary) <= 50000),
  limitations TEXT NOT NULL CHECK (char_length(btrim(limitations)) BETWEEN 1 AND 5000),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX radar_research_reports_recent_idx ON public.radar_research_reports (user_id, generated_at DESC);

-- Only a future authenticated, independently validated paper-only backend
-- can create/update ledgers. Client-side paper simulation remains local today.
CREATE TABLE public.radar_paper_portfolios (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'paper' CHECK (mode = 'paper'),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  initial_cash NUMERIC(18, 2) NOT NULL CHECK (initial_cash BETWEEN 0.01 AND 1000000000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE TABLE public.radar_paper_audit_events (
  user_id UUID NOT NULL,
  portfolio_id UUID NOT NULL,
  event_seq BIGINT NOT NULL CHECK (event_seq > 0),
  kind TEXT NOT NULL CHECK (kind IN ('proposal', 'approval', 'rejected', 'fill', 'mark', 'risk-breach', 'kill-switch')),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload JSONB NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 16000),
  FOREIGN KEY (user_id, portfolio_id) REFERENCES public.radar_paper_portfolios(user_id, id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, portfolio_id, event_seq)
);

-- Explicit permissions rather than assuming a project's Data API defaults.
-- No browser can forge a paper event (no INSERT/UPDATE/DELETE privileges or policies).
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'radar_watchlist_items', 'radar_research_notes', 'radar_history_datasets',
    'radar_daily_bars', 'radar_research_reports', 'radar_paper_portfolios', 'radar_paper_audit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
    EXECUTE format(
      'CREATE POLICY owner_read ON public.%I FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>''is_anonymous'') IS DISTINCT FROM ''true'')',
      t
    );
  END LOOP;

  FOREACH t IN ARRAY ARRAY['radar_watchlist_items', 'radar_research_notes', 'radar_history_datasets', 'radar_daily_bars', 'radar_research_reports'] LOOP
    EXECUTE format('GRANT INSERT ON TABLE public.%I TO authenticated', t);
    EXECUTE format(
      'CREATE POLICY owner_insert ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>''is_anonymous'') IS DISTINCT FROM ''true'')',
      t
    );
  END LOOP;

  FOREACH t IN ARRAY ARRAY['radar_watchlist_items', 'radar_research_notes'] LOOP
    -- Restrict updates to content only; owners cannot be reassigned.
    IF t = 'radar_watchlist_items' THEN
      EXECUTE format('GRANT UPDATE (symbol) ON TABLE public.%I TO authenticated', t);
    ELSE
      EXECUTE format('GRANT UPDATE (stage, note, updated_at) ON TABLE public.%I TO authenticated', t);
    END IF;
    EXECUTE format(
      'CREATE POLICY owner_update ON public.%I FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>''is_anonymous'') IS DISTINCT FROM ''true'') WITH CHECK ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>''is_anonymous'') IS DISTINCT FROM ''true'')',
      t
    );
  END LOOP;

  -- Users can remove their own notes, reports and entire imports. Bars and
  -- evidence snapshots cannot be edited in place, preserving original provenance.
  FOREACH t IN ARRAY ARRAY['radar_watchlist_items', 'radar_research_notes', 'radar_history_datasets', 'radar_research_reports'] LOOP
    EXECUTE format('GRANT DELETE ON TABLE public.%I TO authenticated', t);
    EXECUTE format(
      'CREATE POLICY owner_delete ON public.%I FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id AND (SELECT auth.jwt()->>''is_anonymous'') IS DISTINCT FROM ''true'')',
      t
    );
  END LOOP;
END $$;
