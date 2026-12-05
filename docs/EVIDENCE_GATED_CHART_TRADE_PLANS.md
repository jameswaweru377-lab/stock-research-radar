# Evidence-gated chart trade plans

The stock and crypto chart analysis panel exposes a research-only BUY, SELL or WAIT assessment. It is deliberately separate from descriptive candle labels and the older directional evidence score.

## Four confirmation groups

A confirmed plan requires all four groups on the latest completed candle:

1. Trend: EMA 9 above EMA 20 with price above EMA 20 for BUY; inverse alignment for SELL.
2. Momentum: RSI between 50 and 68 and rising for BUY; between 32 and 50 and falling for SELL.
3. Relative volume: latest completed candle volume at least 1.2 times the previous 20 completed candles' average. Tick bars do not claim relative volume.
4. Price confirmation: a structure event (BOS, CHoCH or liquidity sweep) or a close beyond the immediately preceding candle high/low.

Three groups produce WATCH only. Fewer than three, conflicting direction, or fewer than 60 completed candles produce WAIT. A hammer, doji, engulfing candle or any other single pattern cannot create a BUY or SELL plan.

## Reference levels

- Entry reference: latest completed candle close.
- Invalidation reference: the more conservative of the completed candle extreme and 1.2 ATR away from the close.
- Target references: 1.5R and 2R.
- The reference levels are not orders or guaranteed fill prices.

## Freshness gate

The chart UI suppresses actionable status unless the relevant market feed is confirmed fresh. Historical analysis remains available when the feed is paused, disconnected, stale or using a fallback without a fresh observation.

## Limitations and next validation

The gate is a deterministic heuristic, not a fitted predictive model or a probability of success. It does not account for spread, market impact, queue position, slippage beyond the historical backtest assumption, halts, gaps, short borrow, exchange fragmentation or news. ATR references can be invalidated by a gap.

Before using any plan operationally, run instrument-specific, chronological out-of-sample tests with realistic execution costs and adequate sample sizes. Crypto intraday results must be validated separately from US equity daily results. Paper trading must follow before any live execution integration. No orders are placed by this feature.
