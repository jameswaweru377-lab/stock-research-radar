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
