# Migration ledger (2026-12-18)

The dedicated Stock Research Radar Supabase project's migration history was reconciled during the audit and again after the owner-approved migration application on 18 December 2026. The repository does not run automatic Drizzle migrations; the SQL files are applied by the database owner (see DATABASE.md and feature setup docs). Some history entries use different names from the files or combine scripts. Use the recorded timestamp (UTC), not filename sorting, as historical execution order. This is a name-to-file reconciliation, not a statement-by-statement checksum verification. Do not run these older files again.

| File in drizzle/ | Recorded migration version / order | Status |
|---|---|---|
| 0001_sec_fundamentals.sql | 20261128192813 (with 0002) | Recorded |
| 0002_research_workspace.sql | 20261128192813 (with 0001) | Recorded |
| 0003_sec_fact_identity.sql | 20261128194749 | Recorded |
| 0004_sec_shared_limiter.sql | 20261128205620 | Recorded |
| 0005_studio_daily_reports.sql | 20261128205742 | Recorded |
| 0007_studio_score_archive.sql | 20261128214823 | Recorded |
| 0006_studio_web_push.sql | 20261128215105 | Recorded |
| 0008_studio_score_archive_forty.sql | 20261129071203 | Recorded |
| 0009_studio_durable_score_archive.sql | 20261129092830 | Recorded |
| 0010_free_provider_quota.sql | 20261129095821 | Recorded |
| 0011_sentisense_quota.sql | 20261129105750 | Recorded |
| 0012_luna_event_budget.sql | 20261129111553 | Recorded |
| 0014_luna_provider_token_accounting.sql | 20261129161539 | Recorded |
| 0012_historical_evidence.sql | 20261129181635 | Recorded |
| 0013_historical_sec_facts.sql | 20261129183616 | Recorded |
| market_wide_issuer_screen.sql | 20261129183930 | Recorded |
| 0014_recurring_sec_archive.sql | 20261129193707 | Recorded |
| research_workflow_coordination.sql | 20261129195731 | Recorded |
| licensed_analyst_intake.sql | 20261129202856 | Recorded |
| historical_company_events.sql | 20261129204524 | Recorded |
| foreign_issuer_disclosures.sql | 20261129211921 | Recorded |
| issuer_screen_slots.sql | 20261130160044 | Recorded |
| 0015_issuer_screen_batch_25.sql | 20261130200107 | Recorded |
| 0016_momentum_signal_store.sql | 20261201105123 | Recorded |
| 0017_momentum_spread_unknown.sql | 20261201110807 | Recorded |
| 0018_momentum_partial_liquidity.sql | 20261201110927 | Recorded |
| 0019_momentum_scan_slots.sql | 20261203151742 | Recorded |
| 0020_momentum_signal_outcomes.sql | 20261203155423 | Recorded |
| 0021_momentum_research_calibration.sql | 20261203175652 | Recorded |
| 0022_momentum_pattern_v2.sql | 20261204142004 | Recorded |
| 0023_momentum_scan_capacity.sql | 20261205173113 | Recorded |
| 0024_radar_notifications.sql | 20261218061909 | Recorded; inbox table and prune RPC verified |
| 0025_notification_server.sql | 20261218061920 | Recorded; server RPC verified |
| 0026_notification_engine.sql | 20261218061921 | Recorded; settings table and engine RPC verified |
| 0027_notification_web_push.sql | 20261218061932 | Recorded; alert and push-claim RPCs verified |
| 0028_luna_review_history.sql | 20261218061941 | Recorded; history RPC verified |
| 0029_news_usage.sql | 20261220193548 | Recorded; atomic aggregate counters, read/write token denial, RLS and rollback smoke test verified |
| 0030_watchlist_category.sql | 20261223080738 | Recorded; normal default, category CHECK, authenticated column update and owner RLS verified |
| 0031_holdings_snapshots.sql | 2026-12-23, about 13:16 UTC | Applied by hand in the Supabase SQL editor, so it has no recorded migration version; RLS, owner policies, column-limited update, and anon and service-role denial verified |

The app's production authentication redirect was confirmed to target the dedicated project before applying 0024–0028 in order. The migration history and catalog checks confirmed all five applications. The inbox and private configuration/settings tables have row-level security enabled; all six new public RPCs rejected missing authorization. No old migration was rerun, and no existing owner data or credentials were changed. One attempt at 0027 rolled back because two migration timestamps matched; its later recorded retry succeeded.

Schema installation is not delivery activation. The notification and original push configuration tables are empty and the live notification settings still report unavailable. Follow [NOTIFICATIONS_SETUP.md](NOTIFICATIONS_SETUP.md) and the original [push setup](NOTIFICATIONS_MOBILE.md) if the owner wants delivery configured. Luna history is installed without enabling Luna or making a paid model call.

For new migrations, use the next unused four-digit prefix (start at 0031) and lowercase snake_case descriptive name, e.g. `0031_example.sql`. One prefix per new file. Document prerequisites and record the actual applied timestamp after owner verification; prefer additive forward repairs over editing already-published SQL. CI runs `node scripts/check-migration-names.mjs`, with only the exact legacy 0012/0014 pairs and six unnumbered files grandfathered.
