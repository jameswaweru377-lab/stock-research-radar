# Stock Research Radar — product and architecture design (2026-11-28)

## Why this exists
This project serves a Kenyan individual investor who researches US stocks using TradingView, Yahoo, filings and broker apps. He wants a separate mobile-friendly research website (not an extension of PesaTrack) to scan thousands of listed US equities, study past 100%–1000%+ movers without chasing them, find profitable undervalued or recovering companies, understand clinical-stage opportunities, and monitor catalysts. He prefers transparent evidence and gradual investing, with a strict **$0 software-service budget**. The product is a **research assistant**, not an exchange, CFD broker, account aggregator, or automated trading bot.

## Decisions and tradeoffs

| Approach | Strength | Tradeoff | Choice |
| --- | --- | --- | --- |
| Add market analytics to PesaTrack | One product to open | Couples Android spending/offline app to market APIs, heavy operational burden | Reject |
| Standalone Vercel site with full paid financial feed | Broad current data and simpler quote coverage | Violates $0 budget | Reject |
| Standalone Next.js, free Postgres, compliant official and free feeds, CSV fallback | Independent, testable, extensible, zero recurring cash fee at modest usage | Incomplete or delayed pricing and extended-hours coverage; quotas require careful management | **Choose** |

## User experience
Global shell: responsive top nav and collapsible mobile nav; muted deep-navy/graphite design, high contrast, large text, persistent symbol search, usable tables, chart placeholders, theme toggle. Home provides featured research names, market status and data freshness, selected leaders/laggards **only when backed by comparable timestamped prices**, and recent SEC filings. Watchlist starts with EXEL, EPAM, ANF, SN, TGTX, VNT, KNSA, CGON, CHKP, BBIO, and optionally SNDK; the list is a research seed, *not a recommendation*.

Screener columns: ticker/company, sector, industry, market cap, price, returns (1d/3d/5d/1m/3m/6m/1y/5y/10y), revenue/sales growth, EPS/earnings quality, FCF, debt, valuation, ROIC/margins, dividend, short interest, dilution, technicals and catalysts, but display columns only if provider licensing/coverage allows. Unavailable values show `—` plus reason; user can sort and filter without treating unknown as zero. Saved filter presets in localStorage. Display total universe, number covered for the selected metric, last refresh, and exclusions; highlight splits, reverse splits, symbol/CIK changes, IPOs, illiquidity and survivorship bias.

Company detail tabs: Overview; Price/Performance; Financials (income, balance sheet, cash flow and ratios, annual/quarterly/TTM); Technicals; Ownership & dilution; Catalysts/Filings; Risks & Scenarios. Each metric includes source, as-of and retrieval dates. Link to primary SEC filings and direct provider pages. Build disclosure: one-year percent increase is past performance and cannot predict future doubling. Explanatory score 0–100 broken into quality, valuation, momentum, risk, catalysts and data completeness; distinct model for clinical-stage biotech where absent revenue/profit is expected, with binary regulatory/financing risks.

Settings: USD default, optional Kenya Shilling calculator using a *sourced dated rate*, recurring contribution examples (KSh 1k/2k/10k), fee and FX assumptions and position sizing warning; never access or submit brokerage credentials. In-app watchlist and optional alert subscriptions only after authentication/consent and a no-cost delivery mechanism. Users can import authorized TradingView CSV Overview/Performance/Technicals exports (read and normalize only; do not scrape TradingView) and export their own tracked symbols.

## Architecture
```
Browser/PWA (Next.js App Router, TypeScript, Tailwind)
  -> Next.js read-only pages/API routes on Vercel Hobby
  -> Data access layer (Drizzle with PostgreSQL / Neon free tier)
  -> Normalized provider adapters and provenance ledger
       - SEC EDGAR / data.sec.gov (primary issuer financials and filing metadata)
       - permitted free end-of-day adjusted-price provider (validate terms first)
       - voluntary TradingView screener CSV imports (no automation)
       - optional free sourced FX and news/catalyst feeds (validate terms first)
  -> Nightly idempotent GitHub Actions ingest (within free minute/rate limits)
```

No paid third-party API, crawler evasion, raw restricted copying, authenticated external brokerage session or fake price feed. If Neon cannot be provisioned without credentials, implement a repository-local adapter behind the same interfaces to demonstrate UI and tests, prominently label it **Demo data**, and leave deployment read-only. This is an honest MVP, not a claim to cover the exchange. Prefetch/caching and bounded batch queries to fit free quotas; do not put a nightly full SEC bulk ZIP into Vercel request handlers. If scheduled ingestion would exceed free GitHub Actions minutes or database storage, reduce scope and show coverage. Prefer GitHub Actions once daily; Vercel Hobby cron may be only once/day and approximate.

### Data model (PostgreSQL)
- `issuers`: canonical id, CIK, legal name, sector, industry, description and `updated_at`.
- `securities`: symbol, venue, issuer link, security type, active/delisted flags, effective dates; never assume symbol uniqueness across exchanges/times.
- `price_bars`: security, trading date, OHLCV, adjusted close, provider, currency, adjustment version, retrieval timestamp, with composite uniqueness for provider and date.
- `corporate_actions`: split, dividend and symbol changes with effective dates and source links.
- `financial_facts`: CIK, taxonomy/tag, unit, numeric value, accession, period start/end, filing date, form, frame, fiscal year/quarter, amended/superseded status and source.
- `derived_metrics`: security, as-of trading date/reporting period, metric key/value, calculation version, source coverage and retrieval timestamp.
- `events`: issuer, kind, date/window, evidence URL, status (announced/expected/completed/cancelled), uncertainty and source.
- `ingestion_runs`, `data_sources`, `coverage_snapshots`: transparency, task status, row counts, errors and metrics coverage.
- `users`, `watchlist_items`, `saved_screens`, `alerts`: only when auth is justified; server-side row ownership required. Phase 1 keeps watchlist/presets in localStorage so no unauthenticated account database is necessary.

Use UTC for instants and America/New_York exchange day labels; never label UTC midnight as a trading session. Track USD/other native reporting units and explicitly normalize for financial ratios. Price and financial reporting dates differ; do not combine stale figures as if same-day. Numeric currency stored as database `numeric`, volume as integer/bigint, precise shares outstanding; no binary floats for monetary calculations where rounding matters.

### Adapter contract and calculation rules
Use `DataResult<T>` = `{status: 'ok'|'stale'|'unavailable'|'error', data: T|null, source: string, asOf: string|null, retrievedAt: string|null, notes?: string[], coverage?: number }`. For all price-dependent calculations, require known quote date and adjustment policy; quote source's license and free-tier access must be checked before activating. `periodReturn = (adjusted_last / adjusted_first - 1) * 100` on actual available close dates; clearly state trading-calendar sampling. The first close must be at/before target boundary within tolerance, else unavailable. Multi-year returns need split-adjusted/total return distinction. Don't mix dividends into price return silently.

SEC financial adapters: `companyfacts` and `submissions` by CIK; SEC no API key, but server fetch only because SEC CORS unavailable. Use descriptive contactable User-Agent configured server side, 10 requests/sec maximum across jobs (practically lower), retries on 429/503, cache/ETag where applicable. XBRL period selection must distinguish instant from duration, unit and amended forms, FY fiscal calendar, cumulative YTD to discrete quarter, restated filings and shares issued vs basic/diluted weighted average. Avoid blindly multiplying quarters. For large universes prefer published nightly bulk archives and incremental EDGAR metadata rather than thousands of repeated polling calls.

Scores: keep raw metrics separate from score computation; show a component breakdown, formula version and risk exclusions. Fail closed when coverage is insufficient (`unscored`). Special-risk flags: pre-revenue, FDA binary catalyst, material issuance, warrants/convertibles, auditor going concern, highly leveraged, reverse splits, narrow float, extremely illiquid, unreliable period comparisons, recent IPO. User can compare ideas, not see a fabricated probability of 10x returns.

## Security and privacy
Default repo private; production preview protection where possible without additional charges; avoid putting private watchlist data in server logs. Client-side data may be lost if the browser storage is cleared—tell user. Future auth can use free compatible provider; no passwords implemented ad hoc. Validate imports against header and size, neutralize spreadsheet formula injection on export, sanitize all text, rate-limit public API, protect server-only env vars and CSRF-sensitive mutations, no unauthenticated watchlist data in Postgres, no collection of brokerage account numbers.

## Milestones and explicit non-goals
1. **Phase 1:** credible accessible UI + transparent demo/provider boundary + search/sort/filter, company pages, local watchlist, source labeling, CI. Pass production build and meaningful tests.
2. **Phase 2:** SEC integration, CIK map, issuer filings and accounting facts, Drizzle migration against free Postgres once available, fundamental ratios with exact provenance.
3. **Phase 3:** licensed/permitted EOD price adapter, split-adjusted histories, 1d–10y performance and technical indicators, full market universe and gap lists *only where data is actually available*. Benchmark sampling and data quality.
4. **Phase 4:** catalyst watch, clinical trial sources where lawful, screened scenarios, alert log, investment calculators; paid or automated brokerage connectivity remain out of scope.

Non-goals: executing stock orders, futures/CFDs, financial advice, promising 200%/1000% gains, exhaustive live real-time coverage without a permitted feed, illegal scraping, automated cryptocurrency trading, PesaTrack modification, paid domain/API/hosting.

## Acceptance criteria
- Repo has reproducible `npm` scripts for `typecheck`, `test`, `build` and clear setup; CI verifies them. No accidental secrets or paid dependencies.
- Desktop and mobile navigability, keyboard accessibility, empty/loading/error/stale states, no misleading fake gains; sample watchlist clearly marked research/demo.
- Every displayed percentage/score has source/date/method or is explicitly unavailable; source matrix is visible and documented.
- Screening filters and sorting work for missing fields, search tolerant of case, only qualifying records appear, data coverage counts accurate.
- Provider calls are dependency-injectable and mockable, rates bounded, timeouts and failures handled; individual invalid data never crashes the whole site.
- At least one end-to-end user path tested: search symbol → detail → add to watchlist → saved preference → return to screener.
- Verified preview/production URL required before saying deployed. Explicit record of no-cost integration blockers if any.


Owner-approved scope extension (2026-12-05): a separate read-only crypto market and chart for research during US-market closures; no new paid service, brokerage access, or stock strategy assumption changes. See docs/CRYPTO_MARKETS.md.
