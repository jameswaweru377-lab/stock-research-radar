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

## Half-hour screening rollout (2026-11-30)

Cloudflare now dispatches issuer screening at each regular US market half-hour
(13 slots on a full session), subject to the exchange calendar. The native
Hobby Vercel cron remains a single daily fallback at 15:00 UTC, sharing the
same slot lock. The legacy daily issuer ledger is preserved and its 100-issuer
reservation counts against the day/month during rollout.

Apply `drizzle/issuer_screen_slots.sql` before releasing the backend. Each
slot reserves up to 20 issuers, at most 260/day and 6,000/month (including
legacy reservations). A private SQL lock prevents overlapping duplicate
claims. No source requests occur without the grant. Completed records and
eligible normalized financial facts are saved in the existing issuer and
historical filing tables. First-time issuers come first; unavailable attempts
become due after one day, incomplete attempts after seven, verified or
unsupported records after 90 days. The maintenance phase does not repeatedly
screen fresh records.

The slot guard uses a conservative screening-only budget of 30 minutes
estimated active CPU per NY calendar month, reserved CPU before each slot,
and 64,800 seconds of wall allowance (at most 72 GB-hours at 4 GB). CPU is
measured with Node process CPU and padded for archive work; unfinished slots
retain their full reservations. This is an internal estimate, not Vercel's
account-wide billing metering. At 250 MiB database size or elevated provider
failures the batch is reduced to 10; at 350 MiB or exhausted budget it pauses.
An outage (75% unavailable) skips the next slot. Provider Fair Access and
existing shared SEC limiter still apply. No new calls to OpenAI, no upgrade,
no automatic purchase. Platform-wide quotas remain in effect.
