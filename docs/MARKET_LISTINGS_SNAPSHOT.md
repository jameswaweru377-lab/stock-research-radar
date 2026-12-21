# Market listings snapshot

## Incident and design

Reported production baseline: 8 of 12 Markets page loads failed (66.7%), including repeats; reported response times 0.4–1.5s. The old cold request path fetched the directory, SEC associations, issuer screen and all ~13,270 symbols via ~38 SIP requests before pagination. Five cold Next clicks can consume ~190 requests. This is consistent with Workers resource pressure; no production memory trace was supplied.

The independent listings Worker builds once per completed US session, including exchange early closes and the SIP publication delay. The hourly 17:30–23:30 UTC weekday trigger checks the completed-session date and skips if already built. It does not refresh intraday: that would consume the shared Alpaca quota and the snapshot represents completed sessions. Sequential batches of 250 plus SPY, at most 60 requests/minute, about 54 daily-bar calls for 13,270 listings; abort on upstream errors, pagination, inconsistent SPY, or materially regressed coverage. Actual count depends on directory size. One atomic conditional R2 PUT publishes the versioned object, preserving the last good generation on failure. Normal 30-row pages use two small range reads and one HEAD. Search/history read the catalog in the separate Worker and return only the selected rows. Index version 6 preserves the version-5 range-array format and stores contiguous independently gzipped catalog members of at most 4 MiB inflated JSON; a catalog search uses one range GET and decodes members sequentially. Older index versions (including the v5 row-count-only chunks) use incremental gzip and JSON-array decoding, including same-session reindexing without fresh Alpaca calls. The R2 object cap remains 16 MiB. Normal page, symbol, peer and ETF reads retain their dedicated ranges. A v4 Worker cannot read the v5/v6 catalog search format; v5 understands the v6 range-array format but lacks safe large legacy reindexing. No Alpaca, SEC or directory requests on any Markets view. No upstream fallback. Extended live price and market cap are unavailable in this snapshot. Historical financial metrics require the existing optional scoped issuer-screen configuration. No user credentials or raw provider bars persisted.

## Other broad paths (audit, unchanged)

* /market-discovery and /api/market-discovery: cold daily broad SEC/SIP discovery, 250 per group, up to 120 groups, six concurrent; next candidate for scheduled precomputation.
* /api/studio (Overview and Research Board clients): research pool can invoke broad daily discovery and issuer screen. Studio report/replay/validation and Luna verification can share that path.
* /api/discover: full SEC discovery catalog on cold cache, no market-wide bars.
* /api/account/research/alpaca-history: full issuer screen read.
* /api/market-movers: SIP screener and active asset directory; not all-symbol bars in the current production path. Extended windows bounded by candidates. The unused IEX market-wide helper should not be activated.
* Overview server shell calls single SPY; chart, portfolio, crypto shell do not build broad listings. Browser hydration and APIs need separate monitoring beyond the HTML health check.

## Rollout (app merge requires approval)

The root Wrangler config and pinned OpenNext adapter replace automatic configuration, preserve runtime vars, and declare a service binding MARKET_LISTINGS to the named ListingsReader entrypoint of radar-market-listings. No reader token or public URL is used by the app. The public default entrypoint only accepts a separate refresh token on POST /refresh and a separate health token on GET /listings for deployment verification.

1. GitHub Actions repository secrets: existing CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, ALPACA_API_KEY, ALPACA_API_SECRET; new independent random URL-safe tokens MARKET_LISTINGS_REFRESH_TOKEN, MARKET_LISTINGS_HEALTH_TOKEN, RADAR_HEALTH_TOKEN (32–200 characters). Do not reuse Alpaca credentials. Optional SEC and issuer metadata secrets are passed when present. Cloudflare API token requires R2 Edit plus existing Worker deploy permissions; do not broaden an unrelated token automatically. Configure RADAR_HEALTH_TOKEN also as an app runtime secret before enabling production health checks (not needed by the listings app binding).
2. Deploy market listings snapshot workflow creates Standard R2 bucket only if verified absent, deploys only the listings Worker with its secrets, refreshes, and checks current completed session, 10k–25k listings, >=40% price coverage, page 1 and NVDA search. A failed check blocks rollout. Main push run or manual dispatch once registered. GitHub requires new workflow files on default branch before direct workflow_dispatch. Before merging #172, dispatch the existing Deploy shared market stream workflow on fix/market-listings-snapshot with deploy_listings_for_bootstrap=true; its branch version calls the new reusable workflow and skips stream deployment. No app deployment.
3. Verify the bootstrap report before merging. If absent, all Markets views render Listings are being prepared, with no provider fallback. Existing snapshot remains until replacement succeeds.
4. Workers Builds must run npm run build, then wrangler deploy using checked-in configuration (adapter invoked by build script). Check Worker preview and production binding after approval. Keep existing Cloudflare runtime secrets and build variables. GitHub health workflow schedules every 3h and responds to deployment_status or cloudflare-production-deployed repository_dispatch. Native deployment status emission is not verified.
5. Compare live 48-request health output, failures, elapsed times and Alpaca request counters after deployment.

## R2 budget

One Standard object, replaced atomically; hard cap 16 MiB (0.0168 GB), fixture 351,090 bytes. At most 23 successful trading-day writes in a typical month, plus manually triggered refreshes. Schedule up to 161 HEADs/month (23 weekdays x 7), with 3 Class B operations per normal/search page (HEAD + two range GETs). Health checks: 11 Markets URLs x 3 passes x 8 runs/day x 31 days = 8,184 views, 24,552 Class B operations. With 10,000 additional person-driven views/month, 30,000 more Class B calls; total ~54,713 plus deployment checks. Even 100,000 additional views would use ~325k Class B calls. Standard free tier: 10 GB-month, 1 million Class A, 10 million Class B per month across account. No assurance about other buckets' usage; review account metrics. No R2 paid add-on, no activation/card entry, no Infrequent Access. Cloudflare Worker requests and CPU are separately billed under existing Workers plan.

## Local verification

Synthetic 13,270-listing fixture, 30 normal page loads plus search and history queries, no external provider calls. In-memory R2 benchmark measures encoding/range-read overhead, not real network latency or production reliability. Health harness runs 16 paths three times, times response body, fails on non-200, 1102 text, unavailable Markets snapshot or >2 seconds. Authenticated direct testing of a real production deployment remains required.

## Production configuration parity audit (2026-12-06)

Read-only Cloudflare production dashboard audit, version 8071a549 (main 00c778a). Existing non-secret settings:
- Assets ASSETS; Images IMAGES; self service WORKER_SELF_REFERENCE targeting stock-research-radar. No KV, R2, D1, Durable Object or queue binding. No queue/email consumer.
- One existing trigger: `*/15 * * * *` UTC. The last ten visible cron events all returned Error; generated OpenNext worker did not export scheduled. The new wrapper preserves all OpenNext exports and adds scheduled, using the existing research-workflow policy, fixed Vercel processing endpoint, scoped report-token readiness and durable claims. It does not enable existing disabled or missing flags. The dashboard did not list RADAR_WORKFLOW_ENABLED or RADAR_STUDIO_REPORT_ENABLED; obtain explicit approval before enabling those, verify backend readiness and actual scheduled result. No live AI calls during this audit.
- Compatibility date 2026-12-01; visible global_fetch_strictly_public; nodejs_compat added because OpenNext requires it. Default placement, cache disabled, workers.dev enabled, no custom domains/routes. Logs enabled (invocation/persistence, 100% sampling), traces disabled. Existing build commands npm run build / npx wrangler deploy --keep-vars unchanged. keep_vars true preserves existing runtime variables/secrets; build-time Brandfetch variable stays in dashboard.
- Existing repository secrets verified by name only: ALPACA_API_KEY, ALPACA_API_SECRET, CLOUDFLARE_API_TOKEN, NEXT_PUBLIC_BRANDFETCH_CLIENT_ID. The new workflow also requires CLOUDFLARE_ACCOUNT_ID (copy actual account ID from dashboard, not random), MARKET_LISTINGS_REFRESH_TOKEN, MARKET_LISTINGS_HEALTH_TOKEN, RADAR_HEALTH_TOKEN. Generate the last three independently, e.g. locally with 32 random bytes hex-encoded (64 chars). RADAR_HEALTH_TOKEN must additionally match the app runtime secret for health verification. Existing API token must have R2 bucket edit access; do not silently broaden scope.

## Raw copies

The listings Worker saves what the providers sent, so any saved figure can be traced back or rebuilt
(`workers/market-listings/raw-archive.ts`). In the `radar-market-listings` bucket:

- `raw/alpaca-sip-daily/<session>/NNN.json.gz`: each Alpaca SIP daily-bars response used to build that session's
  snapshot. Kept 31 days.
- `raw/sec-frames/<date>/NNN.json.gz`: each SEC frames and ticker response used for that week's screener figures.
  Kept 366 days.

Each file is gzipped and carries, in its R2 custom metadata, the SHA-256 of the bytes as received, the request URL
and the fetch time. A `manifest.json` in the same folder lists every file and is written only after the snapshot or
SEC file it belongs to was saved, so a folder without a manifest is an unfinished attempt. Request headers (API
keys, User-Agent) are never stored. Saving is best effort: if R2 refuses a copy, the snapshot is still published.
Older folders are deleted automatically, at most 1,000 files per run. Expected size is a few tens of MB per trading
day, under R2's free 10 GB allowance alongside the rest of the bucket.
