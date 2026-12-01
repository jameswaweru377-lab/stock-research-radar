# Momentum Radar

Last audited: 2026-12-01
Production host: https://stock-research-radar.jameswaweru377.workers.dev
Page: /momentum-radar
Main navigation label: Momentum Radar

## Purpose

Momentum Radar is intended to identify unusual price and volume activity early, before a stock has already become a large daily percentage mover. It complements Market Movers:

- Market Movers describes what has already moved on a daily basis.
- Momentum Radar should detect developing intraday activity, acceleration and potential breakouts.
- AI research should investigate candidates after deterministic detection, not delay detection itself.

## Current implementation

The following UI is present in the main GitHub branch:

- Dedicated /momentum-radar page and main navigation entry.
- All-eligible-US-equities coverage is the intended target, including small caps subject to balanced liquidity/risk filters.
- Early-momentum alert timing is the selected preference.
- Five lifecycle stages: unusual activity, early momentum, confirmed breakout, overextended, momentum reversal.
- UI tabs, scanner preference controls and explanatory indicator sections.
- The UI explicitly says the live signal feed is not connected and shows no fabricated opportunities.

The current component remains a presentation-only UI. The preference controls are local component state and are not persisted. Browser notification control is disabled. No live opportunity API, detection worker, signal database, push subscription flow or alert delivery pipeline is connected. A first deterministic, pure TypeScript assessment module now exists at `src/lib/market/momentum-engine.ts`, with unit tests at `src/lib/market/momentum-engine.test.ts`. It accepts supplied one-minute bars aligned from the declared regular-session open, with no missing one-minute intervals, plus externally calculated same-time-of-day cumulative-volume, dollar-volume and spread inputs. It can assess unusual activity after six complete session bars, adds 15-minute features after 16 bars, and adds 60-minute features after 61 bars. It computes 1m/5m/15m/60m returns when each window is available, 5m acceleration, relative volume, session VWAP, RSI14 when available, previous-15m high, a component score and risk flags. It classifies unusual activity, early momentum, confirmed breakout, overextension and reversal. Extreme hourly volatility remains visible with a caution flag rather than being silently filtered out. It makes no provider calls and is not connected to the page or a live feed. Its thresholds are initial engineering defaults that require historical calibration before production use.

## Completion estimate

**15% engineering completion**, assessed 2026-12-01. This is an implementation estimate, not model accuracy.

Completed: route, navigation, UI layout, signal lifecycle presentation, initial strategy definition, deterministic assessment module and initial unit-test coverage.

Remaining: provider/entitlement validation, live market-wide data discovery, historical same-time-of-day baselines, candidate API integration, calibration of initial thresholds, persisted signal lifecycle, AI catalyst research, browser notifications, historical validation and production operational monitoring.

## Agreed operating preferences

- Coverage target: all eligible US-listed equities, including small caps.
- Risk profile: balanced. Keep speculative stocks discoverable but enforce and display liquidity, spread and volatility risk checks.
- Alert timing: early momentum, before a large daily move is complete.
- Alert stages: unusual activity, early momentum, confirmed breakout, overextended and momentum reversal.
- Notification preference: notify on early momentum, then on confirmed breakout or material reversal. Deduplicate repeated alerts and allow re-arming only after a defined reset/cooldown.
- Do not automatically buy, sell or place orders. Human decision and approval remain mandatory.
- Keep costs within existing approved/free infrastructure. No paid data plan, trial, or new subscription without explicit approval.

## Proposed detection architecture

1. **Universe and entitlement validation:** enumerate eligible common/ordinary US equities; record exclusions, active status, tradability and provider coverage. Do not assume that a full asset directory means the price feed covers every symbol.
2. **Market-wide discovery:** use a provider/feed whose terms, entitlement, latency and symbol limits explicitly support the intended universe. Measure missing symbols and update latency.
3. **Candidate monitor:** subscribe to or poll a bounded candidate set at a rate supported by the provider. Use session-aware 1m bars/trades/quotes.
4. **Deterministic feature engine:** compute 1m, 5m, 15m and 1h returns; acceleration; relative volume versus same-time-of-day baseline; dollar volume; VWAP; ATR-normalized movement; spread; volatility; halt/stale-data state; and breakout persistence/exhaustion.
5. **Signal state machine:** unusual activity → early momentum → confirmed breakout → overextended or momentum reversal. Allow transitions, invalidation and re-arming to be audited.
6. **Risk filters:** flag low float where reliable data exists, dilution/offerings, reverse splits, illiquidity, wide spreads, halts, corporate actions and binary biotech catalysts. Missing evidence must be labelled unknown, not safe.
7. **Research enrichment:** on qualifying events, retrieve cited news and SEC filings, verify catalyst timing, and summarize financial/technical risk. AI must not block the real-time detector.
8. **Notification service:** persist user opt-in, deliver browser push through a service worker and optional email only after end-to-end tests. Do not send duplicate alerts.
9. **Historical validation:** use point-in-time universe and data; walk-forward testing; no look-ahead or survivorship leakage. Report detection lead time, precision/false positives, recall/missed movers, maximum adverse excursion, follow-through rates, spread/cost sensitivity and performance by liquidity/market-cap cohort.

## Important design principles

- A 20% daily gain threshold is not an early-warning strategy. Detect unusual movement relative to each security's own normal price/volume behaviour.
- Relative volume must compare equivalent times of day, not simply current partial-day volume to a full-day average.
- Separate momentum quality from fundamental quality and trade suitability. A strong momentum signal can still be a poor or dangerous investment.
- Use explainable, deterministic scores. Display feature contributions and missing data.
- News/SEC catalyst evidence must include source and timestamp. A catalyst is evidence, not proof of future returns.
- Avoid presenting an AI-generated "buy" instruction. Use research priority, risk flags and a human-reviewed decision workflow.
- Show the data timestamp, feed, session, coverage and stale-data status.

## Next implementation order

1. Audit provider plan/entitlement and decide whether Alpaca's existing APIs can support the desired market-wide discovery and stream. Record symbol limits, SIP/IEX distinctions, delays, terms and costs.
2. Implement and test universe coverage and candidate discovery.
3. Implement feature calculations and a deterministic score with unit tests.
4. Persist candidate snapshots and signal state transitions in existing approved storage.
5. Add news/SEC evidence enrichment for shortlisted candidates.
6. Implement browser push subscription and deduplicated notifications.
7. Backtest and run paper/shadow monitoring before calling signals reliable.
8. Add operational metrics for data lag, symbol coverage, dropped stream messages, API errors, candidate counts and notification delivery.

## Related work: Macro Risk Monitor

Backlog idea captured for future AI/project handover, not yet implemented or approved as a separate build.

Potential indicators:
- Banking stress, failures, emergency support and liquidity events.
- Crude oil price shocks.
- US 10-year Treasury yield changes.
- VIX and broad volatility.
- S&P 500 and Nasdaq breadth/performance.
- Credit spreads and financial conditions.

Potential output: risk-on, caution or risk-off regime with source timestamps and confidence/coverage. This could contextualize Momentum Radar scores and alerts, but must not suppress individual signals without a documented rule. Validate data availability and cost before implementation.
