# Database foundation and opt-in website connection

The dedicated Stock Research Radar Supabase project has been identified. The public schema was inspected and was empty. On 28 November 2026 the dedicated organization was verified Free. Both migrations were validated in a rollback transaction, then applied together as `radar_sec_and_owner_scoped_research_foundation` (20261128192813). All 12 application tables have RLS enabled. The security advisor returned only informational RLS-with-no-policy notices for the five intentionally private SEC tables. A rollback smoke test using two transient, non-login synthetic auth IDs verified owner read/write, cross-account read and write denial, anonymous denial and forbidden client paper-ledger writes. After rollback the account, watchlist, notes and portfolio counts were zero. No login or email was created.

This schema supports opt-in watchlist and note synchronization after explicit user authentication. Imports, research reports and paper simulation records remain browser-local and **are not synchronized**. No cloud data is automatically uploaded or exported. No new database, paid service, account, or subscription is required for the local website.

## Migration and access design

Apply `drizzle/0001_sec_fundamentals.sql` and `drizzle/0002_research_workspace.sql` **in one transaction** on a fresh disposable Supabase test environment first. Migration 0001 creates server-side SEC reference tables; 0002 enables RLS and revokes public/client/service-role access on all five tables and their identity sequences. Migration 0003 adds a NULL-aware unique index for instant SEC facts without rewriting or deleting rows. The dedicated hosted database was confirmed PostgreSQL 17 with zero facts and zero duplicate groups before applying it; catalog verification confirmed the index is unique and NULL-aware, with RLS still enabled. Running 0001 alone with default public schema grants would leave a security gap. The server-only tables intentionally have no client-access policies. Review any differences against an existing database before running this migration; it is not a destructive reset.

| Table | Intended access by a non-anonymous authenticated user |
| --- | --- |
| `radar_watchlist_items` | Read, add, change category, rename symbol, remove own |
| `radar_research_notes` | Read, add, edit stage/note, remove own |
| `radar_history_datasets` | Read, add and delete own entire authorized import |
| `radar_daily_bars` | Read and append own observations; delete only with parent dataset |
| `radar_research_reports` | Read, add and delete own snapshots |
| `radar_paper_portfolios`, `radar_paper_audit_events` | Read own rows only; no client writes |
| Five SEC reference/ingestion tables from 0001 | No Data API access |

Each client-facing record is owner-scoped by the signed-in user's `auth.uid()`. Owner-qualified composite foreign keys prevent cross-account dataset and ledger links. Owner identifiers cannot be updated. Anonymous access and Supabase anonymous sign-ins are denied; authenticated users cannot insert or alter paper ledgers. The schema has fixed USD and paper-only mode constraints. Individual paper event rows cannot be changed or deleted by clients. Account deletion can cascade to account-owned data; a future authenticated server must handle ledger retention and privacy obligations.

The history tables require source, adjustment basis, retrieval timestamp, coverage note and an authorization attestation. An attestation records what the user declared and is not a verification of licensing, provenance, corporate action correctness or completeness. Missing OHLC/volume fields can remain null. The asset universe is not point-in-time complete. Historical data must pass the application's bounded date/session, quality, and adjustment validators before computing returns. A user-created report is not a verified provider report simply because it contains a provider status label.

Future authenticated sync requires a reviewed server integration with verified user sessions, upload consent, bounded row counts, storage quotas, rate limits, and a conflict policy. Client API access must use a publishable key with RLS and a user session. Never expose a secret/service-role key in a browser. Paper ledger writes must come from a separately reviewed server transaction that authenticates the user, checks proposal/approval identity, recalculates risk and kill-switch state, and appends an event with a consistent sequence. Schema constraints alone do not establish risk enforcement or tamper-proof audit history. No broker connectivity or money movement is present.

Supabase official references:

- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Securing the Data API](https://supabase.com/docs/guides/api/securing-your-api)

## Local validation procedure

The coding environment had no local PostgreSQL server/client or Supabase CLI. The hosted migrations and rollback tests were verified as described above. The following additional SQL procedure is available for an isolated, disposable Supabase PostgreSQL environment. It does not require hosted project creation. Run all repository migrations atomically:

```sh
psql "$LOCAL_SUPABASE_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction \
  -f drizzle/0001_sec_fundamentals.sql \
  -f drizzle/0002_research_workspace.sql \
  -f drizzle/0003_sec_fact_identity.sql
```

Create **two disposable test users** through the local Auth signup flow; do not use real user accounts or credentials. In the test SQL below, use psql's `-v owner_a='<test UUID>' -v owner_b='<different test UUID>'` to supply their IDs. Run as the local migration administrator. Fixtures are synthetic, and the entire test ends with a rollback. Do not run the fixture test against production.

```sql
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('radar.test_a', :'owner_a', true);
SELECT set_config('radar.test_b', :'owner_b', true);
DO $$
BEGIN
  IF current_setting('radar.test_a') = current_setting('radar.test_b') THEN
    RAISE EXCEPTION 'Two distinct test accounts are required';
  END IF;
END $$;

-- Every application table must have RLS. The legacy five deliberately have no policies.
SELECT relname, relrowsecurity,
       has_table_privilege('anon', c.oid, 'SELECT') AS anon_can_read
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public'
   AND c.relkind = 'r'
   AND (c.relname LIKE 'radar_%' OR c.relname IN
     ('issuers', 'securities', 'sec_filings', 'financial_facts', 'ingestion_runs'))
 ORDER BY relname;
-- Expect 12 rows; every relrowsecurity=true, every anon_can_read=false.

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', current_setting('radar.test_a'), true);
SELECT set_config('request.jwt.claims',
  jsonb_build_object('sub', current_setting('radar.test_a'), 'role', 'authenticated', 'is_anonymous', false)::text, true);
INSERT INTO public.radar_watchlist_items (symbol) VALUES ('ZZTEST');
INSERT INTO public.radar_research_notes (symbol, stage, note)
VALUES ('ZZTEST', 'inbox', 'synthetic A');
UPDATE public.radar_research_notes SET note = 'A updated' WHERE symbol = 'ZZTEST';
INSERT INTO public.radar_history_datasets
  (id, symbol, source, source_kind, authorization_attested,
   adjustment_method, coverage_note, source_retrieved_at)
VALUES
  ('00000000-0000-4000-8000-00000000d001', 'ZZTEST', 'RLS test fixture',
   'authorized-user-import', true, 'split-adjusted', 'Synthetic, not market data', now());
INSERT INTO public.radar_daily_bars
  (dataset_id, session_date, open_price, high_price, low_price, close_price, volume)
VALUES ('00000000-0000-4000-8000-00000000d001', DATE '2024-01-02', 10, 12, 9, 11, 100);
INSERT INTO public.radar_research_reports
  (kind, evidence_status, source, summary, limitations)
VALUES ('daily-digest', 'synthetic-demo', 'test', 'fixture', 'Not real market data');

-- Invalid OHLC fails a constraint in the owner's own dataset.
DO $$
BEGIN
  BEGIN
    INSERT INTO public.radar_daily_bars
      (dataset_id, session_date, open_price, high_price, low_price, close_price, volume)
    VALUES ('00000000-0000-4000-8000-00000000d001', DATE '2024-01-03', 10, 8, 9, 11, 100);
    RAISE EXCEPTION 'Invalid OHLC accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM public.radar_research_notes WHERE symbol='ZZTEST' AND note='A updated') <> 1 THEN
    RAISE EXCEPTION 'Own note access failed';
  END IF;
  BEGIN
    INSERT INTO public.radar_watchlist_items (user_id, symbol)
    VALUES (current_setting('radar.test_b')::uuid, 'FORGED');
    RAISE EXCEPTION 'Cross-owner write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.radar_research_notes SET user_id = current_setting('radar.test_b')::uuid WHERE symbol='ZZTEST';
    RAISE EXCEPTION 'Owner reassignment accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- A different signed-in account cannot read, update or delete A's records.
SELECT set_config('request.jwt.claim.sub', current_setting('radar.test_b'), true);
SELECT set_config('request.jwt.claims',
  jsonb_build_object('sub', current_setting('radar.test_b'), 'role', 'authenticated', 'is_anonymous', false)::text, true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.radar_watchlist_items WHERE symbol='ZZTEST')
     OR EXISTS (SELECT 1 FROM public.radar_research_notes WHERE symbol='ZZTEST')
     OR EXISTS (SELECT 1 FROM public.radar_history_datasets WHERE id='00000000-0000-4000-8000-00000000d001')
     OR EXISTS (SELECT 1 FROM public.radar_daily_bars WHERE dataset_id='00000000-0000-4000-8000-00000000d001')
     OR EXISTS (SELECT 1 FROM public.radar_research_reports WHERE source='test') THEN
    RAISE EXCEPTION 'Cross-owner read accepted';
  END IF;
  UPDATE public.radar_research_notes SET note='B overwrite' WHERE symbol='ZZTEST';
  IF FOUND THEN RAISE EXCEPTION 'Cross-owner update accepted'; END IF;
  DELETE FROM public.radar_watchlist_items WHERE symbol='ZZTEST';
  IF FOUND THEN RAISE EXCEPTION 'Cross-owner delete accepted'; END IF;
  BEGIN
    INSERT INTO public.radar_daily_bars (dataset_id, session_date, close_price)
    VALUES ('00000000-0000-4000-8000-00000000d001', DATE '2024-01-03', 12);
    RAISE EXCEPTION 'Cross-owner dataset link accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.radar_paper_portfolios (user_id, initial_cash)
    VALUES (current_setting('radar.test_b')::uuid, 100);
    RAISE EXCEPTION 'Paper portfolio client write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.radar_paper_audit_events
      (user_id, portfolio_id, event_seq, kind, payload)
    VALUES (current_setting('radar.test_b')::uuid, gen_random_uuid(), 1, 'fill', '{}');
    RAISE EXCEPTION 'Paper event client write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- Anonymous sign-in has the authenticated role but must see no user records.
SELECT set_config('request.jwt.claim.sub', current_setting('radar.test_a'), true);
SELECT set_config('request.jwt.claims',
  jsonb_build_object('sub', current_setting('radar.test_a'), 'role', 'authenticated', 'is_anonymous', true)::text, true);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.radar_watchlist_items WHERE symbol='ZZTEST') THEN
    RAISE EXCEPTION 'Anonymous sign-in access accepted';
  END IF;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.radar_watchlist_items;
    RAISE EXCEPTION 'Anonymous Data API access accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

-- Rollback all fixtures.
ROLLBACK;
```

Following a successful disposable run, review Supabase security/performance advisors and validate authenticated requests through the actual Data API with each test account. The five intentionally private SEC tables may produce an informational no-policy advisory; do not add permissive policies to silence it. Any hosted rollout requires confirming the no-cost plan and explicitly verifying permission scopes and authenticated synchronization.

### Watchlist categories

Apply the additive `drizzle/0030_watchlist_category.sql` before deploying the categorized watchlist. Existing rows default to normal; the primary key remains (user_id, symbol), and the existing owner read/insert/update/delete RLS policies are unchanged. The owner can explicitly move a saved symbol between normal and volatile; the volatile label is user-selected, not a measured risk score. Legacy imports only add new symbols with normal defaults and cannot overwrite an existing category. Other watchlist features continue to use the union of both lists.

### Holdings account copy

Apply the additive `drizzle/0031_holdings_snapshots.sql` before deploying the account copy of My Holdings; without it the website and app say that holdings storage is not set up yet. It adds `radar_holdings_snapshots`: one row per user and day with that day's holdings, removed-holding keys and update time. Only the signed-in, non-anonymous owner can read, add, change or delete their rows, and the owner and day of a row cannot be changed. Nothing is stored until the owner presses "Save holdings to my account"; later edits in that browser are then saved too. Each save names the version it replaces, so an outdated save is refused, and a difference between the browser and the account is left for the owner to settle. The owner can delete the account copy; the browser copy stays.
