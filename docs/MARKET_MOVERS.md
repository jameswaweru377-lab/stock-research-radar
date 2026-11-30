# Market Movers

## Current implementation

The Market Movers page reuses the existing full-catalog daily price-discovery pipeline. It displays close-to-close movements from completed, split-adjusted historical SIP bars where the configured Alpaca account is entitled and the observations pass validation.

It is **not** an intraday early-warning scanner. The current market quotes endpoint uses Alpaca IEX snapshots for explicitly requested batches of up to 30 symbols. IEX is a single-exchange feed and does not establish full US-market coverage. The historical discovery pipeline uses SIP daily bars and must remain disabled unless the account's entitlement and permitted use have been verified.

## Not enabled

- Minute-level scanning of every US-listed common stock.
- Premarket and after-hours mover detection.
- Automated market-mover push notifications.
- AI-generated buy recommendations or personalized trade instructions.

The existing browser-push configuration is disabled by default. Do not enable it or provision new credentials without verifying owner consent, security configuration, delivery support and zero-cost operation.

## Recommended next stage

1. Select and verify a permitted, no-cost intraday feed with explicit coverage, delay, symbol limits and personal-use terms. If none meets the requirements, keep the live scanner unavailable rather than purchasing or trialling a service.
2. Build a bounded streaming/polling worker with session-aware 1-minute bars, previous-close comparisons, relative volume by time-of-day, dollar volume, VWAP, halt/stale-data handling and deduplication.
3. Enrich candidates with SEC filings and permitted issuer/news sources. Treat catalysts as evidence, not proof of a future move.
4. Rank with a transparent rules-based score. Show each component and missing coverage. Keep risk flags for low float, dilution, reverse splits, illiquidity and binary biotech catalysts.
5. Backtest against point-in-time data, include false positives and missed movers, and publish measured detection latency.
6. Add opt-in, neutral event notifications only after the feed and delivery path are verified. Notifications must prompt research, not tell the user to buy.

## Ranking principle

Use deterministic calculations for price, volume and technical signals. AI may classify or summarize a cited catalyst, but it must not invent a market signal or replace quantitative validation. A high score is a research priority, not a probability of profit or a buy recommendation.
