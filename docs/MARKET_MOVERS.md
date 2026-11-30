# Market Movers

Last audited: 2026-12-01
Production host: https://stock-research-radar.jameswaweru377.workers.dev
Page: /market-movers
API: /api/market-movers

## Purpose

Market Movers reports the largest provider-returned daily percentage gainers and losers for the current US regular session, or the last completed session outside market hours. It is a descriptive ranking of moves already in progress, not an early-warning or buy-signal system.

## Verified implementation

- The page and authenticated API route exist in the main branch.
- The browser UI requests /api/market-movers every 10 seconds while visible during regular market hours. Outside regular hours it checks at a slower cadence.
- The server calls Alpaca's stocks market-movers endpoint with top=50 and separately loads active, tradable US-equity assets.
- The server filters provider-returned symbols against the active asset directory, excludes named warrants, units, rights, preferred and depositary-share instruments, sorts the returned candidates by percentage change and displays up to 10 gainers and 10 losers.
- The API refuses to show a regular-session snapshot if its timestamp belongs to another session date or is more than three minutes old.
- The UI shows a last-completed-session state outside regular hours.
- The API requires the private owner session and Alpaca credentials.

## Critical coverage limitation

**Do not describe the current implementation as a complete ranking of every eligible US listing.**

The provider request asks for the top 50 movers per side before the application's asset validation and final sorting. The page therefore ranks the eligible securities present in that provider response. It does not independently calculate a full-market ranking from every active US common-stock listing.

The separate asset directory is a validation/filtering universe, not proof that every listing was scanned for the ranking. Full-universe coverage, provider entitlement, symbol exclusions and completeness still need to be measured.

The current implementation uses the Alpaca market-movers screener endpoint. It is not a direct all-symbol WebSocket scanner. Ten-second browser polling is not the same as ten-second underlying market-data ingestion, and does not guarantee the provider updates every ten seconds.

## Not implemented

- Independently computed all-US-listings intraday ranking.
- Continuous all-market trade/quote ingestion.
- 1m, 5m, 15m and 1h acceleration analysis.
- Relative volume normalized to time-of-day baselines.
- Liquidity, dollar-volume, spread, halt and stale-symbol quality scoring beyond current validation.
- Event-driven early-momentum detection.
- Durable signal history, deduplication and alert lifecycle.
- Browser push notifications or email notifications.
- AI catalyst verification linked to each detected event.
- Point-in-time backtesting of detection latency, false positives and missed movers.

## Completion estimate

**50% engineering completion**, assessed 2026-12-01. This is a planning estimate, not a measured accuracy or reliability score.

Completed: page, authenticated API, Alpaca mover integration, active asset validation, top-10 presentation, session-aware freshness checks and visible-page polling.

Remaining: prove provider coverage and entitlement, implement an independently measured broader universe scan, build signal-quality calculations and historical baselines, add alert lifecycle and notifications, validate with point-in-time backtests, and test production failure cases.

## Next implementation order

1. Verify Alpaca account permissions, actual feed entitlement, screener response limits, symbol coverage and update cadence. Do not assume SIP entitlement merely from the endpoint name or a successful response.
2. Compare provider-returned candidates against the active US listing directory. Quantify missing listings, excluded instrument types and top-10 ranking agreement using a permitted reference dataset.
3. Decide whether the existing screener endpoint can meet the desired coverage and latency. If not, select a permitted market-wide feed/stream with documented symbol limits and cost. Do not activate a paid subscription or trial without approval.
4. Build market-wide discovery and a bounded candidate monitor. Track 1m, 5m, 15m and 1h returns, acceleration, relative volume versus same-time-of-day baseline, dollar volume, VWAP, ATR, spread, halt state and stale data.
5. Keep deterministic quantitative signals separate from AI news/SEC catalyst summaries.
6. Add deduplicated, opt-in neutral alerts only after detection and delivery are tested.
7. Backtest with point-in-time universe membership and data. Report lead time, false-positive rate, missed movers, maximum adverse excursion, spread/cost sensitivity and results by liquidity/market-cap cohort.

## Ranking and safety principles

- Rank by verified percentage change for the existing descriptive Market Movers page.
- Do not label a stock an early opportunity solely because it has already risen sharply.
- Quantitative calculations must be deterministic and reproducible.
- AI can summarize cited catalysts; it cannot invent a catalyst or substitute for market-data validation.
- A high momentum score means research priority, not probability of profit or an instruction to buy.
- Flag low float, dilution, reverse splits, low liquidity, wide spreads, volatility halts and binary-event risk.
- Do not claim full-market coverage, real-time delivery or predictive accuracy without measurements.
