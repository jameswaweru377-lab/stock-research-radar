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
