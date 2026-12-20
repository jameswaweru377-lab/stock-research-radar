# Earnings and events calendar

The `/calendar` page is a read-only planning tool. It offers ticker/company search and 7-day, 30-day and 3-month date windows. `/api/calendar` returns the same filtered evidence, coverage, and bounded pagination. Neither changes research rankings nor initiates trades.

## Sources and coverage

| Source | Evidence | State |
| --- | --- | --- |
| Issuer investor-relations announcements | Existing manually verified NVDA and JPM investor presentations and a JPM earnings call. Exact times with official URLs. | Available only before the scheduled time and within seven days of manual verification; expired or absent announcements are not proof of no scheduled events. |
| [Alpha Vantage EARNINGS_CALENDAR](https://www.alphavantage.co/documentation/#earnings-calendar) | Optional provider **expected** earnings dates, not issuer-confirmed release times. | Disabled by default; no requests are made without explicit configuration. |

The provider calendar does not supply listing exchange, security type, CIK, or release time. The app checks the CSV schema and date ranges but does not assume all provider rows are US equities, or that matching a ticker verifies issuer identity. Display is limited to existing curated research symbols and does not claim exhaustive market coverage. Dates are New York calendar dates, not generated timestamps. Official announced times are independently displayed in EAT and UTC. When source dates disagree, check the official issuer announcement.

No data is synthesized from prior reporting cadence. Unavailable dates and fiscal period ends stay unavailable. A malformed, rate-limited, oversized, unrecognized or entirely invalid feed yields an unavailable state. Individual invalid/ambiguous rows are excluded and the response is labeled partial when appropriate. Estimates of earnings per share are not used or displayed. No raw CSV is persisted.

## Optional activation

Only enable this integration if the owner already has an authorized key, has directly confirmed that the current account permits the earnings calendar endpoint without any charge, and has confirmed that the intended site display and caching comply with the provider's data-use terms. An API key alone does not establish entitlement, license to redistribute data, and zero-cost access.

Set private server environment variables:

- `RADAR_EARNINGS_CALENDAR_ENABLED=true`
- `ALPHA_VANTAGE_API_KEY=<existing authorized API key>`

Do not create a paid account, activate a trial, add billing, expose credentials via `NEXT_PUBLIC_` variables, or commit credentials. Disable the feature by removing the flag or setting it to `false`. No key or entitlement was verified during implementation.

## Request limits and caching

- One fixed HTTPS request to the 3-month calendar endpoint on a cold daily cache miss. No automatic retries, per-symbol API requests, polling, scraping, or fallback to unauthorized providers.
- Eight-second fetch timeout, no redirects, maximum 2 MiB decoded response bytes, 30,000 rows, bounded CSV fields, strict schema. Only the normalized research-list subset and safe coverage/status metadata are cached.
- Next's shared Data Cache uses a new key per UTC day and a 24-hour revalidation interval. Warm-process concurrent requests coalesce. Unavailable results cache too; the page does not let each filter request refresh the feed.
- The framework cache is not an atomic distributed quota reservation. Simultaneous cold instances or cache invalidation can make additional requests. Leave the feature disabled if the provider's free/request limits cannot tolerate this; add an atomic daily reservation before high traffic or strict quota use. No scheduler or paid cache has been activated.
- Past expected dates are hidden on access. A returned snapshot with a prior-day timestamp is rejected. No global claims about expected earnings can be inferred from missing coverage.

Test locally with `npm test -- src/lib/calendar src/components/earnings-calendar.test.tsx src/app/api/calendar/route.test.ts`. Tests use local fictional CSV fixtures and mocked transport only.

## Active Finnhub calendar (December 2026)

The live calendar currently uses the authorized Finnhub earnings-calendar integration, not the legacy Alpha Vantage CSV loader above. Each bounded request reserves the existing shared Finnhub quota before sending. Seven-day ranges are split if the provider cap is reached, with at most 18 requests per refresh and a ten-second provider deadline. A quota refusal or rate limit stops further batches. Partial coverage is labeled on the Calendar; official dated events and holidays remain visible. Successful or partial snapshots are cached for the UTC day. Unavailable responses are not committed to the shared daily cache; a warm instance coalesces requests and waits 15 minutes before checking again. A cold instance may recheck the shared quota, but cannot send a provider request without its permit. No limits are raised and no new API entitlement is activated.
