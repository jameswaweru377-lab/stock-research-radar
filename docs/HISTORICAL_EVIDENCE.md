# Historical evidence foundation

The archive lives in `radar_studio_private`. All four tables use row-level security and revoke access from API roles. The SEC import RPC grants only the service role permission to insert into the filing archive. The database serializes imports, limits them to 500 rows per batch, and caps the filing archive at 100,000 rows.

## EDGAR filing metadata

Run the collector on demand with a downloaded official [submissions ZIP](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) and up to five CIKs per invocation. The collector reads issuer partitions directly from the ZIP, retains acceptance timestamps, keeps amendments as separate accessions, and can replay the same batches safely. The single-issuer network mode requires a contactable `SEC_USER_AGENT` and makes one request. Use the offline ZIP for repeated or broader imports.

```sh
python -m quant.historical_sec --zip /path/to/submissions.zip 320193 789019
```

Add `--write` after applying the migration and configuring the existing server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Dry runs report eligible rows. Writes also report how many new accessions the database accepted. No scheduled job is enabled.

## Forecast evaluation

`quant.analyst_history` matches the first usable completed session in a seven-day window after the 30-, 90-, 180- and 365-day anniversaries. Supply explicit trading-session rows, including unavailable prices, to avoid matching later sessions when the intended session is missing. The stated horizon is evaluated separately when supplied. Split factors must map each session price to the forecast's share basis. Benchmark closes must use the same session dates. The summary reports a Wilson interval once five observations support a rate.

Shadow evidence counts only verified, point-in-time observations. It collapses repeated event IDs and excludes known conflicts. It is an offline feature. The production score still uses its current inputs and weights.

Permanent retention and forecast-source licensing are separate from endpoint access. Historical analyst and news collection remains disabled while the account's retention permissions are unconfirmed. No provider, AI, hosting or quota settings change with this migration.

## SEC company facts

Apply `0013_historical_sec_facts.sql` after the filing migration. Use the official [EDGAR ZIPs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) to process up to five issuers at a time.

```sh
python -m quant.historical_sec_facts --submissions submissions.zip --company-facts companyfacts.zip 320193 789019 1045810
```

Add `--write` to import filing metadata first and then facts in replay-safe batches. The importer accepts eight US-GAAP concepts in USD from matching periodic reports. The database joins each fact to its filing accession and preserves EDGAR acceptance and first observed timestamps. It caps the archive at 100,000 observations. The private verified view excludes conflicting values within an accession and reporting period. When replaying decisions, filter by both timestamps and preserve the distinction between the reported period and disclosure date. No rankings consume the new table yet.

## Recurring SEC updates

Apply `0014_recurring_sec_archive.sql` after the market-wide issuer screen migration. The existing daily issuer-screen cron reuses the SEC responses it already fetched under the shared limiter. After a successful screen write, it can archive its latest periodic filing per issuer and up to eight USD observations from that filing. This adds no SEC requests, new cron, AI usage or credentials. The archive accepts at most one batch per claimed screen day. An archive failure is logged separately, so the issuer screen can still succeed. Use the offline ZIP collector for deeper history or recovery. The historical storage caps still apply.

## Offline analyst report

Run `python -m quant.analyst_report permitted-export.json --as-of 2026-11-29T18:00:00Z` on a private export whose retention and price-data rights have been checked. The input is an object with `holdout_start` (an ISO timestamp with a zone) and `forecasts`. Each forecast provides `event_key` (canonical SHA-256), `symbol`, `available_at`, `observed_at`, `published_day` (New York date), `status`, optional `target`, `currency` and `horizon_days`, and `sessions`. Each session has `day`, `completed_at`, `close`, `benchmark_close` and `share_factor`. Use null for missing prices and include the intended market session to avoid cherry-picking a later close.

The report excludes ambiguous or conflicted events, separates development and held-out publication dates, and truncates development prices at the holdout boundary. It reports pending windows separately and summarizes target hit rate, direction, returns, SPY excess return, and error with sample counts. No production weights change. The command performs no source fetches or writes. A fixture run validates the method but supplies no real analyst history.

## Licensed analyst intake

Apply `licensed_analyst_intake.sql` after the historical archive migration. The operator must confirm written retention permission before enabling any analyst source. Set its existing `permission_url` and retention deadline, then register its exact HTTPS origin including the trailing slash as `analyst_url_prefix`. Set `publisher_group` to the original publisher or reporting lineage. Syndicated copies and multiple feeds for the same reporting lineage must share one group. Leave unconfirmed sources disabled. This migration enables none.

`python -m quant.analyst_intake licensed-export.json` checks an export's envelope and counts records without contacting the database. Use `--write` for database validation and ingestion with existing server-side Supabase credentials. The JSON object has a `source` registry identifier and a `forecasts` array. Each forecast requires `source_record_id`, `source_url`, `cik` (ten-digit string), `ticker`, `analyst`, `firm`, and `published_at` (time zone required). Optional fields are `exchange`, `target`, `prior_target`, `currency`, `action`, and `horizon_days`. Prefer decimal strings for monetary precision. Never include article text. Keep exports private.

The archive preserves source record revisions and hashes canonical issuer, listing, market date, analyst and firm into an event identifier. The private reconciliation function derives a point-in-time view with a timestamp for the second independent observation. It requires agreement on the target and currency from two registered reporting lineages. Conflicting observed values suppress the event. Source enablement and retention rules apply at read time. The archive limits each write to 200 records, caps the table at 30,000 records, and stops imports at 400 MB of database usage. No network backfill or ranking change is enabled.

## Historical company events

Apply `historical_company_events.sql` after the SEC archive migration. The collector uses official SEC submission item codes to index up to five years of Form 8-K disclosures. It preserves acceptance time and the filing accession, and archives categories such as financial results, acquisitions, audit and leadership changes. The company discovery profile shows the latest 30 archived filings with source links. Category labels describe what the issuer filed and do not assign a score or infer an outcome.

```sh
python -m quant.historical_company_events --zip submissions.zip 320193 789019 1045810 723125 2023554
```

Add `--write` with the existing Supabase server credentials. A separate `--live` mode fetches one issuer, requires an identifying `SEC_USER_AGENT`, and only covers that response's recent partition. Use the official archive for older partitions and retain unmatched or unreported coverage as unknown. Replays skip duplicate accession/item pairs. No source articles, AI processing, or paid subscriptions are required.

### Foreign issuer disclosures

Apply `foreign_issuer_disclosures.sql` after the company events migration. The same collector also archives 6-K current reports and 20-F or 40-F annual filings, including amendments. Each result has the SEC acceptance time and original filing link. Foreign reports have a form-level category because these forms do not use Form 8-K item codes. The collector does not infer specific announcements from a generic form label.

```sh
python -m quant.historical_company_events --zip submissions.zip 1015922 937966 1973239 1594805 1046179
```
