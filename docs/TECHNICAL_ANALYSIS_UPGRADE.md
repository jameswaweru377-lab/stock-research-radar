# Technical analysis upgrade (research draft)
Base: 4d63345. Owner approved balanced, early-confirmed, long exits and short setup semantics. No trade execution, new API, subscription, infrastructure redesign or scanner cadence changes.

## Delivered
- Shared Wilder RSI/EMA and ATR in legacy chart analysis, explicit closed minute selection in scanner chart context, conventional short accounting and independent chart backtest horizons.
- Seven opt-in chart studies. AVWAP begins at loaded history start; volume profile is a candle typical-price estimate over the last 240 completed candles, not consolidated trade-level volume. ADX/DMI, OBV and squeeze currently have numeric readouts; Supertrend/AVWAP lines and confirmed divergence detection markers are chart overlays.
- Versioned experimental directional evidence engine, capped weighted categories (20/15/20/15/15/15), 40/55/70/85 stages, distinct position-aware actions, 5m/15m primary context and hourly context when available. Exact bucket gaps are not filled. Confirmation requires 60 closed minutes, complete observed session history, timely feed, known spread <=100 bps, valid ATR and aligned 5m/15m context. These are conservative provisional rules, not calibrated probability.
- Current research marker and explanation on 1m stock chart, optional technical evidence in existing Momentum Radar feature snapshots, no ranking or paper-order changes. Both new signal paths are disabled by default. Chart uses provider minute candles and existing quote data; server uses existing scan observations.
- Offline session replay, stage-transition audit records, next-bar entry, conservative stop-before-target on ambiguous OHLC bars, adverse cost, 5/15/30/60/120 minute outcomes; incomplete horizons unavailable. This is an outcome engine, not live calibration or durable signal history.
- Existing scanner PR #80 and Strategy Lab PR #150 remain separate. No modifications to ingestion, storage, stream subscriptions, workers, or deployment configurations.

## Remaining before production release
1. Review data quality, signal timing and warmup. IEX missing minute bars and incomplete quotes deliberately block confirmation. Add prior-session warmup, daily context and separate explicit countertrend rules. Review same-history RSI warmup and legacy ranking RSI independently; legacy ranking formula intentionally unchanged.
2. Add configurable parameters, explicit session/swing/breakout/manual AVWAP anchors, actual trade-level volume profile where existing data lawfully permits, and full ADX/OBV/squeeze subplots.
3. Persist stage episodes and immutable audit records with input provenance, expiry, invalidation, deduplication, historical selectable markers and separate position-aware exit research; current markers alone do not supply a permanent history.
4. Run actual authorized historical datasets with chronological out-of-sample and walk-forward splits, baseline comparisons, subgroup coverage, execution sensitivity, drawdown and probability calibration if justified. Synthetic tests are not accuracy evidence. Do not promote strategies on sample count/expectancy/profit factor alone.
5. Complete directional/stage radar filters, live feed and market-status integration review, CPU/request benchmarks against current Cloudflare production, preview/browser evaluation and deployment after review. Keep both flags false until the rollout gate passes.

## Enable only in controlled test environments
Set RADAR_TECHNICAL_SIGNALS_ENABLED=true on the existing scanner backend and NEXT_PUBLIC_RADAR_TECHNICAL_SIGNALS_ENABLED=true at UI build time. Indicators are opt-in and need no extra fetches. These flags do not enable orders or alter momentum score. Never deploy experimental confirmation as proven trade advice.
