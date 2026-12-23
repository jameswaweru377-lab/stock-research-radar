# Data sources and coverage

## Current application mode

The screener uses bundled, clearly labeled demo research profiles for company descriptions and research notes. Optional server-side data adapters provide SEC fundamentals and Alpaca IEX latest trades when credentials are configured.

| View | State |
|---|---|
| Company names, sectors and research notes | Demo, 20 research profiles |
| SEC issuer mapping, company facts and periodic filings | SEC EDGAR endpoint; requires server-side SEC_USER_AGENT |
| Latest USD stock price | Optional Alpaca IEX snapshot; refreshes every 60 seconds in the screener when credentials are configured |
| Consolidated US market-wide quote | Not included in free IEX feed |
| Studio historical returns | Completed-session IEX split-adjusted history, where validated; excludes dividends |
| Intraday history and premarket/after-hours | Owner-only chart route (`/api/market/chart`): IEX, delayed SIP (up to 15 minutes) and BOATS overnight bars, each labelled with its feed and delay |
| Technical indicators | Studio moving averages, RSI, ATR, MACD and relative volume, where validated |
| Share count | Comparable actual reported counts, where validated; not definitive split-adjusted dilution |
| Top story today | Owner-only bounded Alpaca scan (72 hours), Finnhub general news (7 days) only if no eligible current Alpaca story. Hard headline eligibility: tracked issuer concrete catalyst or concrete US macro/trade/sector event. Routine commentary, unrelated world news, promotional articles and unsupported ticker links are excluded. Current stories outrank older eligible stories (labelled Latest available); otherwise empty. Top Story refresh/cache 10 minutes during regular/pre-/after-market, 30 minutes otherwise; Finnhub general news successful cache 15 minutes. No price, score or alert changes. |
| Stock News tab | Owner-only listed-symbol news, filtered before display by issuer and concrete potential catalyst. Alpaca (72 hours, up to 50 scanned and 12 eligible displayed) first; Finnhub (7 days, up to 12 normalized reports) only when fewer than two distinct recent confirmed primary catalysts or none high-priority. CEO departures are high priority. Shared five-minute Alpaca symbol cache with Why moving; Why moving evaluates primary sufficiency against its observed move window. Existing shared Finnhub quota and cache remain. The secondary feed may contain unique headlines that are not checked when primary coverage is sufficient; the tab explicitly labels that case. Headline-only classification does not establish price impact. |
| Catalysts | Recent SEC reports; bounded opt-in while-open Alpaca news monitoring; separately sourced issuer announcements |
| Earnings calendar | Optional Alpha Vantage estimated report-date CSV; off by default; known tracked symbols only |
| USD/KES conversion | Optional daily rate from ExchangeRate-API (`/api/exchange-rate`); KES views show "unavailable" when the rate cannot be fetched |
| Second-source price check | Once per completed session, while the market is open, the last close of ten large stocks (AAPL, MSFT, NVDA, AMZN, GOOGL, META, AVGO, TSLA, JPM, LLY) in the saved listings snapshot is compared with Finnhub's previous close; a gap above 1% fails the 3-hourly health probe (`priceAgreement`). At most ten Finnhub quotes a session through the shared quota; needs the existing Finnhub evidence settings and does nothing when they are off. Results are saved in R2 at `status/price-crosscheck.json`; the probe returns booleans only in its JSON body; authorized responses also include elapsed check durations (no prices or private data). |
| CSV imports | Explicit local historical CSV import |
| Wider issuer directory | SEC ticker/exchange associations, search on demand; not a ranked universe |
| Daily discovery | Up to 40 rotating non-curated SEC associations with a dated aligned IEX/SPY price comparison; no implied common-share eligibility |

## Source policy

SEC official JSON endpoints are used for issuer and reported filing facts only. SEC facts are accounting data, not stock quotes. The SEC endpoint requires a descriptive contactable `SEC_USER_AGENT` and uses bounded server-side caching.

Alpaca's optional quote adapter explicitly requests the IEX feed during regular hours. This is a single-exchange feed, not the consolidated US tape. A stock with no IEX trade yet in the current regular session (or none measured against the previous session's close) is asked once more of the delayed consolidated SIP feed; that price is up to 15 minutes old, is used only when it is from the current session, and the watchlist marks it "15 min delayed". Prices retain their trade timestamps and are never replaced with demo values. Configure `ALPACA_API_KEY` and `ALPACA_API_SECRET` as server-only Vercel environment variables.

No automated TradingView, Yahoo Finance, or Google page scraping is used. TradingView's charting libraries require a separate market-data source; they do not provide one. See [market data](MARKET_DATA.md) and [SEC fundamentals](SEC_FUNDAMENTALS.md).

News filtering is local/server-side because upstream providers do not offer a detailed catalyst-topic filter. Provider requests stay bounded; Finnhub retains the existing shared 100/day and 20/minute application limits (UTC), not a separate per-feature guaranteed allocation. Luna rejects promotional headlines and non-material editorial noise before AI review, preserving confirmed material evidence. The independent research monitor retains its original freshness/alert safeguards. No new services or API spending.

## News usage and settings

Tools → Workspace settings → News (`/news`) reads only the private aggregate monitoring RPC, with explicit owner authorization, and links to relevant controls. It does not request provider news or activate the visible-page monitor. The existing browser toggle is shared across the News settings and research pages; the setting stays on that device. Alert rules, Luna controls, provider flags and evidence freshness are unchanged. Provider configuration remains server-only.

The app Worker aggregates attempted news HTTP requests, normalized rows examined/retained, failed requests, upstream 429s, shared-quota gate refusals, known adapter-cache hits or in-flight reuse, Today pool cache hits, editorial screening counts and fallback decisions. Editorial screening counts are evaluations, not distinct headlines; provider rows not retained include invalid data, age, duplicates and caps. Framework cache hits are not observable as adapter hits. The independent listings enrichment Worker and external provider use are not included; no credentials were copied to that Worker. Finnhub's shared database reservation count includes all app features and is distinct from observed news attempts. Its remaining permits are not a provider-account balance; fallback local permits during database outages may not appear.

Counts start at deployment, are best-effort, and use UTC database receipt day (03:00 EAT reset). The Worker batches fixed aggregate counters per invocation and uses its existing `waitUntil` background lifetime; no new provider calls, polling, scheduled jobs or paid integration. Late background work can write another batch. Ambiguous/failed writes are not retried. Only aggregate numeric metadata is stored; no headlines, symbols, watchlists, credentials or account identifiers. Store 31 UTC days, display 7; no history is fabricated. The existing `RADAR_STUDIO_REPORT_ENABLED` and server-only report RPC token configuration are required. Migration `0029_news_usage.sql` must exist before deploying. When the store cannot be read, report unavailable, not zero. No score or alert uses telemetry.

### My Holdings delayed market estimates

The Android app's Portfolio uses this same calculation and the same quote route, for the newest day saved to the account. My Holdings computes combined and per-account market estimates in the browser from saved shares and existing owner-only Alpaca delayed SIP regular-session quotes. Requests still contain verified ticker symbols only, at most once a minute when the regular-session quote window is open and the tab is visible. A current estimate excludes missing shares, unverified labels and missing or stale quotes. The day move uses the dated prior regular close from the same feed; positions without one are omitted from the change, not treated as flat. Both calculations show coverage. The estimates exclude account cash, do not adjust quantities for corporate actions and never replace saved snapshots or app-reported changes.

### Today: biggest gains among rising stocks

The Today card samples only the first 30 names from the published Ranked *Rising steadily* snapshot, without changing that ranking. It uses one existing Alpaca quote-endpoint batch per visible minute during an active session, defaults to regular IEX trades with delayed SIP fallback, and labels delayed SIP and overnight indicative observations. Each comparison needs fresh, phase/date-matched data and a dated prior close (the same day’s completed SIP close during after-hours). Stale, missing and unverified returns are not used. This is a coverage-limited market-move view, not a research score or recommendation.

### Today: Strong company session moves

The separate red/green Strong block uses the existing nightly Strong membership ($10B or more, profitable, non-shrinking sales, scored on Ranked). During regular hours it checks up to 300 alphabetically bounded members in a shared one-minute batch, first IEX and then delayed SIP only for missing or stale trade evidence. Rows need a current-session trade and a dated prior regular close from the same provider feed; live comparisons are unadjusted provider observations. Coverage is explicit when a quote or member is unavailable. Outside regular hours, or before eligible quotes arrive, it shows the separately dated completed-session snapshot, never a live label.

### Markets directory

The regular Markets directory uses the latest completed SIP session, not a moving intraday list. The default order is estimated market capitalization (completed close multiplied by qualifying SEC-reported shares); missing company sizes and ETFs are placed after sized companies. Quotes and ranks stay fixed until another completed snapshot is published. Choosing a different sort or trading session is explicit. The default directory reads one pre-ranked page of 30 listings and uses no additional quote calls.


### Alpaca quote and chart request pressure

The stock snapshot adapter (including the server-owned Strong batch) reuses validated
completed per-symbol, per-feed results for at most two seconds in the current
Worker isolate, with a 360-entry cap and an account/session boundary. Only uncached
symbols are requested; the original provider observation and retrieval timestamps
are retained. The quote response reports the oldest included retrieval time.
The authorized market health probe explicitly bypasses the snapshot cache.
Completed normal-candle responses have an eight-entry, two-second in-memory cache
because OpenNext's default data cache is ineffective on this deployment. Tick,
second and range trade payloads are not added to that cache.

Stock snapshot, chart bars/trades and overview history requests share a short
isolate-local cooldown after an upstream HTTP 429. The adapter honors Retry-After
and Alpaca's X-RateLimit-Reset epoch header (one second minimum, two minutes
maximum; 15 seconds when neither is usable). It neither sleeps nor immediately
retries a rate-limit response. Existing retry and fallback rules for non-429
errors, source distinctions and timestamp validation remain. A verified cached
observation may still be returned; unavailable data is never fabricated. This is
not an account-wide distributed quota, and other Workers and adapters may still
make requests. A fixed `[alpaca-rate-limit]` log records the endpoint category
and chosen cooldown duration only on actual provider 429 responses.

For follow-up, compare actual provider 429 logs by endpoint and existing
production-health artifacts during comparable regular market sessions before
and after this release; do not infer account-wide quota savings from isolate-local
cache behavior or compare weekend traffic with market-day traffic.


### Markets heatmap

The company universe and business groups come from the saved largest-company snapshot (up to 30 known businesses, one per verified company). Tile area defaults to saved market capitalization; Daily move sizes by the absolute displayed change with a minimum tile size. During regular US trading the visible map asks the existing bounded quote endpoint once per minute for those symbols. Only same-session last trades with a dated comparable prior close count: IEX at most 3 minutes old, delayed SIP at most 18 minutes old. Unverified moves remain grey and unavailable, never yesterday’s return. Outside regular hours the map shows the dated completed-session snapshot; no intraday requests are made. Sector names and boundaries remain while tile hue uses the same performance scale as Watchlist. No new paid source, scheduled job or market-cap estimation.

### Watchlist heatmap

Only saved Watchlist symbols appear, separately from holdings. The same business classification used by Markets frames gains, losses, flat and unavailable observations together. Area scales with absolute daily move, bounded to a 4:1 ratio for readability (not market cap, portfolio weight, rank or prediction). Group percentages are equal-weight averages of the displayed saved stocks with valid session moves, and coverage counts exclude unavailable observations. Daily-change validation, dated completed-session fallback, existing quote refresh cadence, news, research notes and price alerts are unchanged. No new API calls or subscriptions.

### Screener price direction periods
The sentence on **Screener** uses the last completed regular SIP session, not a live or calendar-month-to-date quote. The existing one-day and one-month rules use the existing snapshot's last-session and rolling 31-calendar-day close comparisons. The new five-day rule means five trading-session intervals; two weeks, six months, one year and two years use their rolling calendar boundaries, moved back to the preceding US market session (month ends are clamped). Positive/negative filters retain the original ±0.01 percentage-point limits. All periods are split-adjusted price returns, not dividends or total returns.

The listings Worker checks exact anchor dates and a fresh reference close with Alpaca SIP (`asof` the completed session; split adjustment); SPY must verify each anchor session. A stock's latest close must agree with its saved listing close, and missing anchor bars leave that return unavailable. It resumes an R2 sidecar scan covering the full priced directory, up to eight 400-symbol batches with six bounded requests each per scheduled run (paced at 1.5 seconds between requests), skipping the catalog/momentum/cheap-stock build runs. The single versioned sidecar replaces its previous generation, with no user-request provider calls or paid subscription changes. The screen reports scan progress rather than pretending incomplete results represent the market; once finished it discloses the selected period's actual coverage. Nothing from an older session or a different split basis can pass the new filter.
