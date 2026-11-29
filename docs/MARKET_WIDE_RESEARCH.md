# Market-wide financial research

The SEC exchange association catalog defines the supported universe, not the personal watchlist or fixed research seeds. The existing daily SIP scan considers every supported ticker association. A separate credential-protected, no-AI daily job screens distinct SEC filers for financial health and earnings/revenue growth, without applying price or momentum filters.

## Coverage and costs

- The job uses the existing SEC shared request limiter and report-store token. No new service, subscription or AI call.
- The new Vercel cron runs once daily at 08:00 UTC (11:00 EAT), within normal free-tier cron frequency. Scheduling may be approximate. The database claims at most one run per New York date across hosts.
- The maximum is 100 distinct issuers and 150 seconds of provider work per run. Actual completed attempts may be fewer. With 6,041 distinct catalog filers, a first pass would need at least 61 daily runs at full throughput. Catalog changes and source failures can lengthen this.
- Each issuer's most recent completed attempt, verified metrics, fiscal date and SEC CIK are retained in a compact private table. Repeated share classes share issuer financial evidence, while prices remain ticker-specific. Unsupported issuers, incomplete records and unavailable data remain explicitly identified. Unattempted issuers take priority, then oldest attempts.
- The existing 40-profile deep research pool remains bounded. Up to half the dynamic candidate slots can come from screened financial health/growth, independent of positive momentum, using the existing 30:25 component weights only to prioritize research. Other discovery slots remain price/trend or exploration driven. Current price validity and existing risk screens still apply. No historical financial screen is used as an overall score or bypasses fresh SEC, price, valuation, risk or news checks.
- The market discovery page reports actual current-catalog issuer coverage, and SEC association pages display their latest screen when available.
- SEC associations can include ADRs, funds, units, warrants and other securities; they are not an exhaustive list of buyable US common shares. Financial institutions, non-operating entities and unsupported classification need specialised evidence. No OTC or unverified provider mapping is added.

## Deployment

Apply `drizzle/market_wide_issuer_screen.sql` after the daily report migration (0005). It reuses the restricted report token and private schema; no new secret is required. A missing store or limiter blocks the job without processing issuers. Existing endpoints and scores remain functional when the archive is unavailable. On deployment verify the protected cron, market discovery page, issuer profile and actual stored counts. Never claim verified full-market coverage merely from a queued or price-scanned association.
