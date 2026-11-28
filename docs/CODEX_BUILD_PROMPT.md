# Codex build brief — Stock Research Radar

You are the principal engineer and skeptical equity-research analyst building **Stock Research Radar** for a Kenyan individual investor. The user has explicitly authorized you to build a separate, private-repository, research-only website and improve it in phases with a strict **US$0 cash-cost ceiling**. Use existing GitHub and Vercel integrations where authorized. Do not touch PesaTrack.

Read `AGENTS.md`, the complete design specification at `docs/superpowers/specs/2026-11-28-stock-radar-design.md`, and Phase-1 plan at `docs/superpowers/plans/2026-11-28-stock-radar-mvp.md`. Build the MVP now. Work methodically: inspect repo, implement, test, commit to a feature branch, open PR, and deploy to Vercel Hobby only if free and authorized. Continue with Phases 2–4 through subsequent scoped tasks, not one unverifiable monolithic change.

## Product mandate
- US equities screener and company research platform. Focus on quality, overlooked recovery, and outsized multiyear performers, including 100–1000%+ historical movers, **without** implying repeat returns.
- Seed a watchlist with **EXEL, EPAM, ANF, SN, TGTX, VNT, KNSA, CGON, CHKP, BBIO, SNDK** as *research names only*. Preserve former provisional evaluations as historical opinions, not live price/financial facts. Let user add any ticker once supported.
- Data views and user-selectable windows: 1d, 3d, 5d, 1m, 3m, 6m, 1y, 5y, 10y when supported; price/return leaders and laggards; value, profitability, growth, dividends, income statement, balance sheet, cash flow, insider/dilution, sector, beta/volatility, charts/technicals, top revenue, earnings/catalyst timelines. Extended-hours screens only with explicitly licensed or otherwise permitted data; otherwise an honest coverage notice.
- Score 0–100 transparently with metrics, weights, coverage and category-dependent comparability. Never sort data gaps as if they were zero. Differentiate mature firms from pre-revenue biotech. Include risks and bull/base/bear **scenario assumptions**, not promised forecasts.
- Illustrative contribution amounts range from KSh 1,000 to 10,000 per month; any allocation calculator must expose fees/FX assumptions and concentration risk and never initiate transfers/trades.

## Tech and design direction
Next.js App Router + TypeScript + Tailwind; mobile-first quality financial UI with table filtering/search and accessible cards, dark/light modes; server components for published facts where appropriate; API handlers; Drizzle ORM; PostgreSQL (Neon Free if connection exists) with migrations. No account required for public read-only research; protect personal watchlists with authenticated access if multi-device persistence is added. If no free DB is provisioned, use clearly labeled local-demo seed and keep repository deployable, but never silently call demo data live.

Provider architecture: `MarketPriceProvider`, `SecFundamentalsProvider`, `CorporateActionProvider`, `CatalystProvider`, `FxProvider`; normalized `Result<T>` includes provenance, timestamps, errors and quality. Implement SEC ingestion with throttling, cache, contactable User-Agent and quarterly/YTD normalization; add adjusted OHLCV only from verified free permitted sources and explicitly identify end-of-day/intraday access. Use import adapters for TradingView CSV exports (user-supplied) to expand coverage. Prefer slow batch nightly jobs with idempotent upserts, backoff and explicit cost guards over live polling.

## Delivery order
1. **MVP:** responsive overview, screener/search with filters and sort, 11-name research watchlist, individual company pages with honest missing-data indicators, provenance/source legend, market-data adapter contract + documented fixture mode, saved filters in browser localStorage, and working tests/build/CI.
2. **Fundamentals:** SEC symbols/CIK mapping, company facts, statement extraction, TTM, statement history, valuation when same-date price/denominators exist, sector-specific scoring, dilution risk, database migrations, daily update pipeline.
3. **Price & technicals:** price provider validated against terms and rate limits, split-adjusted return windows, charts, moving averages/RSI/MACD, gainers/losers and high volatility with volume and liquidity checks, gaps/extended hours only if actually available.
4. **Research depth:** filings/news catalysts with URLs and 2027 timelines, bull/base/bear scenario modelling, watchlists, user-selected alerts and portfolio sizing calculators. Alerts may be in-app initially. No paid messaging service.

## Acceptance and handoff
Include a data coverage matrix showing which 1d/3d/5d/1m/3m/6m/1y/5y/10y and after-hours views are **real**, imported, stale or absent. Do not claim market-wide completeness from a 1,200-row export. CI must run typecheck, lint as configured, unit tests, and build; report actual outcomes and all blockers. Verify deployments with returned URL and functional health checks. Never spend money or activate billing. The owner approves each meaningful cost/credential/permission expansion.
