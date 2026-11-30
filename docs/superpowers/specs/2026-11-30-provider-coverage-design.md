# Expanded free-provider evidence

Jimmy approved a single coordinated upgrade to existing Stock Research Radar data coverage. Long-term shortlist remains research only, independent from a future Market Movers page. Strong returns alone cannot establish durable growth or predict future returns.

## Approach
- Reuse the SEC company-facts payload and existing issuer-screen workflow for more accounting evidence. Parse typed, dated comparable facts, and distinguish missing, partial, and unsupported coverage. Expand source-linked ownership disclosures without treating a filing as a confirmed transaction or inventing amounts.
- Reuse Alpaca snapshots and existing bars for richer market evidence. Keep current-session IEX quotes distinct from completed consolidated SIP sessions. Add bounded, authorized free market-data capabilities only; no additional polling loop.
- Reuse Finnhub's private-owner integration and shared daily/minute permit to expose relevant free endpoint categories. Use independently validated observations to corroborate SEC and price evidence, not silently replace either. Fetch only supported endpoints, cache normalised results, handle quota/authorization failure without retries or billing. No provider subscription change.
- Make the research score and new evidence separate, preserve current model weights and existing material-event review gates until prospective validation exists. Surface useful quality and risk information in research shortlist and detail, with provenance, and show missing coverage honestly.
- Add a data coverage inventory that distinguishes supported adapters, partial capability, and remaining gaps; no fabricated provider percentages or claims of live completeness.

## Constraints
No paid service, free trial, new AI request, scraping, terms barrier bypass, brokerage, public redistribution of licensed data, credentials in Git, or new trading alerts. Keep SEC fair access and Vercel/Cloudflare/Supabase/Luna quotas unchanged. Preserve the current website and its other features. Endpoint entitlement and storage rights must be validated before new historical licensed retention. Read-only calls must fail closed. No arbitrary source URLs or raw provider text in durable storage. All data sources/units/dates/methods explicit.

## Alternatives
Considered adding new premium data vendors (rejected: cost), scraping TradingView (rejected: terms and reliability), and maximizing existing authorized feeds (selected: lowest cost and compatible with existing architecture).

## Acceptance
Unit and integration tests for provenance, missing values, incorrect dates/units/identity, permissions/quota and stale data. Full typecheck, lint, unit suite, build and CI. Feature branch and one reviewed pull request. No deployment unless the selected exact commit passes verification and the controlled release process allows it. Report remaining coverage gaps rather than claim 90–100% without verification.
