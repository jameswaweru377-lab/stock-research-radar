# Free provider rollout

No trials, billing cards, paid plans, subscriptions, or public redistribution. Only enable
providers after confirming personal-use terms, endpoint entitlement, and server-only keys.
Private site owner authentication must be enabled. The existing public research sources
remain independent of these optional providers. No recommendation data changes scores.

## Activation

- FINNHUB_API_KEY and RADAR_FINNHUB_ENABLED=true: monthly recommendation counts, up to 12 periods.
- ALPHA_VANTAGE_API_KEY and RADAR_ALPHA_EARNINGS_ENABLED=true: quarterly historical EPS estimates/actuals.
- RADAR_EARNINGS_CALENDAR_ENABLED=true: existing earnings calendar, sharing the Alpha Vantage budget.
- RADAR_PRIVATE_SITE_ENABLED=true and verified owner account are mandatory.
- Existing daily-report storage config enables the shared permit RPC; if unavailable no provider call occurs.
- Keep keys out of GitHub, browser bundles, logs and `NEXT_PUBLIC_` variables. Disable flags if terms change.

Daily cache stores validated bounded responses, not secrets. Calls only occur on explicit issuer lookup
or existing daily calendar cache miss. The database reserves up to 100 Finnhub requests/day and 20/minute;
Alpha Vantage has 20/day and 5/minute across calendar and EPS requests. All attempted provider calls count,
including failures. No automated retry or usage billing. These caps are intentionally below published free
rate limits; provider limits may still be stricter. No prediction-accuracy figure exists unless dated
individual forecasts and outcomes are accessible; historical consensus counts are not predictions of
exact prices. The EPS table compares reported and estimated earnings, not individual analyst accuracy.

## Cloudflare compatibility review

Cloudflare Workers supports existing Next.js applications using OpenNext, but its free Worker CPU limit
is 10 ms, memory 128 MB, 50 subrequests per invocation, and 100,000 requests/day. Current Radar uses
Next.js Node routes, crypto/zlib, server-side cache, multi-provider discovery batches, and Vercel Cron.
A move would require testing the Node compatibility layer, replacing cache and scheduled job plumbing,
and splitting heavy discovery into bounded jobs. Do not change DNS or production hosting until a
separate no-cost compatibility preview demonstrates equivalent security, results, and quota behavior.
Keep Vercel production for now; batch changes and rely on CI rather than generating each preview build.

Official references:
- https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/
- https://developers.cloudflare.com/workers/platform/limits/
- https://www.alphavantage.co/support/api-key/
- https://www.alphavantage.co/documentation/
- https://www.alphavantage.co/terms_of_service/
- https://finnhub.io/docs/api
- https://finnhub.io/terms-of-service

## Expanded provider evidence (November 2026)

The Data coverage page counts relevant implemented capability groups, rather than pretending
that a percentage of a provider's entire dataset has been collected. It reports configuration
separately from observations and access entitlement. See the stock detail financials, filings,
ownership, technicals and owner analyst panels for dated evidence.

- SEC EDGAR: 9 of 14 groups supported, 5 partially supported. Standardized fact mappings now
  include 67 accounting facts and 22 derived accounting-quality indicators, including annual EPS
  growth, cash conversion, free cash flow margin, ROE, ROA and capital allocation. Reuses company
  facts and submissions, including recent issuer filing links and ownership-related disclosure
  metadata. No additional SEC requests per research result. See `SEC_OWNERSHIP_DISCLOSURES.md`
  for the optional offline insider transaction parser. Complete segment breakdowns, custom XBRL,
  historical archive ingestion, adjusted EPS timelines, beneficial ownership amounts and full
  institutional holding positions are not yet normalized. A missing filing is not proof of no activity.
- Alpaca: 6 of 10 groups supported, 3 partially supported, 1 remaining. Existing IEX snapshot
  requests now expose bid, ask, spread, sizes, bar OHLCV, trade count and VWAP where present.
  Raw snapshots are distinct from split-adjusted historical series. Session and observation
  timestamps identify stale and extended-hours observations. No additional automatic polling.
  `ALPACA_CORPORATE_ACTIONS_ENABLED=true` enables one bounded, owner-only, on-demand lookup
  after verifying the account's free endpoint entitlement. A 365-day window, 100-event cap and
  short process cache prevent bulk ingestion. No new full-market streaming or tick archive.
- Finnhub: 12 relevant groups have adapters, including the existing recommendation trends and
  11 additional categories: profile, basic metrics, peers, EPS surprises, earnings calendar,
  company news, market news, insider transactions, insider sentiment, quote and IPO calendar.
  Set `RADAR_FINNHUB_EVIDENCE_ENABLED=true` only after confirming the current free personal-use
  entitlement, in addition to the existing Finnhub and private-owner flags and key. New evidence
  is explicitly loaded by the owner, up to three bounded requests per group, and shares the
  existing database reservation of 100/day and 20/minute. No automatic polling, retries, permanent
  licensed-data cache, or public redistribution. Access failures remain unavailable and are
  negatively cached. Provider-labeled metrics are corroborating evidence, not a replacement for
  SEC facts or Alpaca session-aware pricing.

The existing shortlist scoring weights and gates, discovery limit, daily schedules, AI usage and
release policy remain unchanged. The expanded accounting evidence is automatically used in the
shortlist display and stock detail where matching facts exist. Company-level coverage varies;
no assertion of live provider access or fully populated rows is made from adapter coverage alone.
New optional flags are disabled by default. Do not add subscriptions or upgrade accounts.

Official references:
- https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
- https://docs.alpaca.markets/docs/about-market-data-api
- https://docs.alpaca.markets/reference/corporateactions-1
- https://finnhub.io/docs/api
- https://finnhub.io/pricing
- https://finnhub.io/terms-of-service
