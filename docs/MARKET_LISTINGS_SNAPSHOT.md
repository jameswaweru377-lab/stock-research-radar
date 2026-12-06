# Market listings snapshot

## Incident and design

Reported production baseline: 8 of 12 Markets page loads failed (66.7%), including repeats; reported response times 0.4–1.5s. The old cold request path fetched the directory, SEC associations, issuer screen and all ~13,270 symbols via ~38 SIP requests before pagination. Five cold Next clicks can consume ~190 requests. This is consistent with Workers resource pressure; no production memory trace was supplied.

The independent listings Worker builds once per completed US session, including exchange early closes and the SIP publication delay. The hourly 17:30–23:30 UTC weekday trigger checks the completed-session date and skips if already built. It does not refresh intraday: that would consume the shared Alpaca quota and the snapshot represents completed sessions. Sequential batches of 250 plus SPY, at most 60 requests/minute, about 54 daily-bar calls for 13,270 listings; abort on upstream errors, pagination, inconsistent SPY, or materially regressed coverage. Actual count depends on directory size. One atomic conditional R2 PUT publishes the versioned object, preserving the last good generation on failure. Normal 30-row pages use two small range reads and one HEAD. Search/history decompress the compact snapshot in the separate Worker and return only the selected rows. No Alpaca, SEC or directory requests on any Markets view. No upstream fallback. Extended live price and market cap are unavailable in this snapshot. Historical financial metrics require the existing optional scoped issuer-screen configuration. No user credentials or raw provider bars persisted.

## Other broad paths (audit, unchanged)

* /market-discovery and /api/market-discovery: cold daily broad SEC/SIP discovery, 250 per group, up to 120 groups, six concurrent; next candidate for scheduled precomputation.
* /api/studio (Overview and Research Board clients): research pool can invoke broad daily discovery and issuer screen. Studio report/replay/validation and Luna verification can share that path.
* /api/discover: full SEC discovery catalog on cold cache, no market-wide bars.
* /api/account/research/alpaca-history: full issuer screen read.
* /api/market-movers: SIP screener and active asset directory; not all-symbol bars in the current production path. Extended windows bounded by candidates. The unused IEX market-wide helper should not be activated.
* Overview server shell calls single SPY; chart, portfolio, crypto shell do not build broad listings. Browser hydration and APIs need separate monitoring beyond the HTML health check.

## Rollout (requires approval; not executed)

1. Confirm existing R2 Standard allowance and create bucket radar-market-listings only if available under the agreed cost constraint:
   `npx wrangler r2 bucket create radar-market-listings`.
2. Deploy the separate Worker from this branch with `npx wrangler deploy --config workers/market-listings/wrangler.toml`. Configure existing Alpaca credentials using Wrangler secret prompts, never chat or Git. Set independent random URL-safe reader and refresh tokens (32–200 characters) named MARKET_LISTINGS_SNAPSHOT_TOKEN and MARKET_LISTINGS_REFRESH_TOKEN. The reader token must also be set as a **runtime** secret on the app Worker. Both Workers must share the same reader token. Optional metadata: existing RADAR_SEC_LIMIT_TOKEN, SEC_USER_AGENT, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, RADAR_STUDIO_REPORT_ENABLED=true and scoped RADAR_STUDIO_REPORT_TOKEN. Set only the needed existing configuration; do not reuse the Alpaca secret as a token.
3. Bootstrap via POST /refresh on the listings Worker using the independent refresh token as Bearer authorization from a secure local shell. Avoid overlap with the cron. Confirm published date, total, covered and request count, then verify authenticated /listings?page=1 and search. Do not merge before a valid snapshot is available.
4. Configure an independent RADAR_HEALTH_TOKEN (runtime app secret and matching GitHub Actions secret). It permits GET HTML shells on the fixed health-test routes only, not owner authentication, APIs, mutations or RSC requests. Portfolio shell is client-only and does not include private account data. No token or owner cookie is printed. Review this limited scope before setting the token.
5. Merge only after approval, then run Production page health after successful deployment. It schedules every 3 hours and listens for successful production deployment_status events. If the Cloudflare GitHub integration does not emit that event, dispatch the health workflow manually after deployment or configure the deployment integration to send a repository_dispatch event of type cloudflare-production-deployed. No assumption that this integration already emits events.
6. Compare live 48-request health output, failures, elapsed times and Alpaca request counters after deployment. The draft cannot establish production latency. If refresh fails, keep serving the previous date and investigate Worker logs.

## Local verification

Synthetic 13,270-listing fixture, 30 normal page loads plus search and history queries, no external provider calls. In-memory R2 benchmark measures encoding/range-read overhead, not real network latency or production reliability. Health harness runs 16 paths three times, times response body, fails on non-200, 1102 text, unavailable Markets snapshot or >2 seconds. Authenticated direct testing of a real production deployment remains required.
