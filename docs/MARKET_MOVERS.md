# Market Movers

Last audited: 2026-12-01
Production host: https://stock-research-radar.jameswaweru377.workers.dev
Page: /market-movers
API: /api/market-movers

## Purpose

Market Movers reports the largest verified daily percentage gainers and losers across the eligible active US common-stock directory. It is a descriptive ranking of moves already in progress, not an early-warning or buy-signal system.

## Implemented IEX full-universe scan

- The server loads the active Alpaca US-equity asset directory and applies a deterministic common/ordinary-share filter. Funds, ETFs, warrants, units, rights, preferred shares, depositary-share instruments and unsupported exchanges are excluded.
- The eligible directory is scanned in 300-symbol batches against Alpaca's multi-symbol stock snapshots endpoint using the IEX feed.
- Snapshot batches run with bounded concurrency of four. The result is cached for 15 seconds, so the browser's 10-second polling does not trigger a full scan on every request.
- Price, previous close and daily percentage change all come from the same IEX feed. The application no longer combines the SIP movers screener's reference price with an IEX last trade.
- The previous close must come from the immediately preceding US trading session. Older IEX bars are rejected rather than treated as yesterday's close.
- Alpaca corporate-action data is queried in 300-symbol batches for the preceding 30 process-date days. Verified forward and reverse splits effective on the ranked session adjust the previous close using old-rate divided by new-rate. A failed or paginated corporate-action response withholds the ranking.
- A candidate is included only when its latest trade and daily bar belong to the expected US regular session, its previous daily close is available, and its trade is fresh during market hours.
- Outside regular hours, the last completed session is used. A trade from an earlier session is rejected even if a quote has updated more recently.
- The UI displays eligible-universe size, returned snapshots, fresh trades, stale/invalid records and missing snapshots.
- The table displays price, IEX volume, estimated IEX turnover and daily percentage change.
- The authenticated API still requires the private owner session and the configured Alpaca credentials.

## Data coverage and limitations

The ranking now scans every eligible symbol in the configured Alpaca active asset directory, rather than ranking only the provider's top 50 SIP candidates.

The scan uses IEX data only. IEX is one US trading venue and does not represent consolidated volume or price discovery across all US exchanges. Turnover is an estimate based on IEX daily volume multiplied by the latest IEX trade price. It is not consolidated dollar turnover.

The common/ordinary-share directory is a name-based classification and remains provisional. Coverage counters make missing snapshots and stale trades visible. A full directory scan does not guarantee every eligible symbol has a fresh IEX trade.

The IEX snapshot's raw previous close is adjusted for verified forward and reverse splits effective on the ranked session. Other corporate actions, incomplete provider records and name-based instrument classification remain potential sources of error. Split-adjusted rows are labelled in the table.

The API scans in 300-symbol batches with four concurrent requests. A failed batch causes the full ranking to be withheld rather than displaying a partial universe as complete. The cached scan refreshes every 15 seconds. The browser polls every 10 seconds during the regular session, but this is not a promise that IEX publishes a new trade for every symbol every 10 seconds.

## Validation completed for this change

- A connected Alpaca data probe returned all 300 requested IEX snapshots in a single request.
- A 100-symbol IEX snapshot probe returned 100 snapshots; some had stale trades and were correctly identifiable from their timestamps.
- The previous implementation could mix the SIP mover screener's reference price with an IEX trade price. A live JEM comparison showed that this could materially distort the displayed daily percentage change.
- The new normalizer derives current price and previous close from IEX snapshots, requires the immediately prior trading session, and applies verified split ratios. Tests cover same-feed calculations, stale trades, excluded instruments, session transitions, 300-symbol snapshot batches, corporate-action split ingestion and fail-closed behavior.
- Production deployment and Worker credential verification are pending CI and Cloudflare deployment.

## Next steps

1. Verify the deployed Worker's IEX snapshot entitlement and full-universe scan counters.
2. Compare the top 10 IEX rankings against TradingView and explain differences caused by venue coverage, stale trades, corporate actions and listing filters.
3. Verify corporate-action coverage and split adjustments in the deployed Worker, including TRUG's 1-for-5 reverse split effective December 1, 2026.
4. Add same-time-of-day relative volume and 1m/5m/15m/1h momentum features in Momentum Radar, keeping them separate from daily mover ranking.
5. Run point-in-time validation and report coverage, detection lead time, false positives, missed movers, maximum adverse excursion and spread/cost sensitivity.

## Ranking principles

- Rank by IEX current trade versus IEX previous-session close.
- Never mix prices or reference closes from different feeds.
- Display IEX volume and turnover as single-venue estimates, not consolidated US-market totals.
- Do not label a stock an early opportunity solely because it has already risen sharply.
- Do not claim predictive accuracy or consolidated-market coverage without measurements.
- A high momentum score means research priority, not probability of profit or an instruction to buy.
