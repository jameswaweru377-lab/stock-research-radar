# Momentum Radar

Last audited: 2026-12-05
Production host: https://stock-research-radar.jameswaweru377.workers.dev
Page: /momentum-radar
Main navigation label: Momentum Radar

## Purpose

Momentum Radar is intended to identify unusual price and volume activity early, before a stock has already become a large daily percentage mover. It complements Market Movers:

- Market Movers describes what has already moved on a daily basis.
- Momentum Radar should detect developing intraday activity, acceleration and potential breakouts.
- AI research should investigate candidates after deterministic detection, not delay detection itself.

## Current implementation

The main branch contains an end-to-end deterministic detection and persistence pipeline:

- A dedicated `/momentum-radar` page and navigation entry.
- Five lifecycle stages: unusual activity, early momentum, confirmed breakout, overextended and momentum reversal.
- A private owner-session API backed by restricted Supabase RPCs.
- Durable per-session signal rows, stage-transition events, scan-run coverage metrics, delayed SIP outcomes and research snapshots. Private tables use RLS, no direct client table grants and 60-day retention.
- The page reads persisted signals, refreshes every 10 seconds during regular market hours, slows to 60 seconds outside the session, and pauses polling while hidden. During an active session it no longer presents the previous session's signals as today's feed.
- A scheduled Alpaca ingestion path scans the supported active US common-equity directory through IEX. It is market-wide by symbol discovery, not consolidated by trading venue.
- Discovery screens up to 50 fresh symbols, builds history for up to 30, and fully assesses up to 12. It retains up to two prior current-session candidates and prioritizes selected SIP gainers when that optional feed is available.
- The asset directory is filtered for tradable US common/ordinary shares, including supported class shares and ADRs. The name-based security filter remains a heuristic. The scan has a 10,000-symbol request cap and rotates the directory only if the eligible universe exceeds that cap.
- Latest IEX bars are requested in 300-symbol batches with bounded concurrency and a 120-second freshness gate. Minute-bar history follows Alpaca pagination with a four-page ceiling and fails closed if a request remains incomplete.
- Baselines use up to seven prior regular sessions, require at least five valid same-time-of-day sessions, and include prior daily dollar-volume evidence. Missing spread data remains unknown; IEX-only liquidity remains explicitly partial-venue.
- The 15-minute scan schedule uses Vercel Schedules with a 15-minute Hobby jitter window. A private quarter-hour claim prevents duplicate runs. The schedule does not depend on opening the UI.
- The existing feed-health diagnostic reports IEX freshness, SIP entitlement and corporate-action access without exposing credentials.

The Supabase signal store, scan ledger and outcome/research stores are private and token-gated. The scanner does not place orders or generate automatic BUY/SELL actions. Browser push delivery and AI catalyst enrichment are not part of this implementation. IEX detection is not consolidated SIP coverage, and the initial scoring thresholds are not calibrated predictive probabilities.

## Agreed operating preferences

- Coverage target: all eligible US-listed equities, including small caps.
- Risk profile: balanced. Keep speculative stocks discoverable but enforce and display liquidity, spread and volatility risk checks.
- Alert timing: early momentum, before a large daily move is complete.
- Alert stages: unusual activity, early momentum, confirmed breakout, overextended and momentum reversal.
- Notification preference: notify on early momentum, then on confirmed breakout or material reversal. Deduplicate repeated alerts and allow re-arming only after a defined reset/cooldown.
- Do not automatically buy, sell or place orders. Human decision and approval remain mandatory.
- Keep costs within existing approved/free infrastructure. No paid data plan, trial, or new subscription without explicit approval.

## Proposed detection architecture

1. **Universe and entitlement validation:** enumerate eligible common/ordinary US equities; record exclusions, active status, tradability and provider coverage. A current Alpaca asset-directory query returned 14,455 active US-equity assets; a first name-based common/ordinary filter returned 3,245 candidates. That filter is provisional and needs stronger instrument classification.
2. **Market-wide discovery:** Alpaca's Basic plan is free and provides IEX real-time equity data, not the consolidated SIP tape. Alpaca documents IEX as approximately 2.5% of US equity volume; SIP covers all US exchanges and requires the $99/month Algo Trader Plus plan. The project must not upgrade or subscribe. Basic supports 200 historical API requests/minute and 30-symbol trade/quote WebSocket subscriptions; minute-bar subscriptions have a separate broader allowance. The connected Alpaca tool returned SIP data in a test, but that does not prove the Cloudflare Worker's server-side key has SIP entitlement. Keep production scanning on explicit IEX until the Worker key is verified.
3. **Candidate monitor:** batch-poll IEX latest one-minute bars and reject stale timestamps. A 300-symbol batch request returned 300 symbol entries, but their latest timestamps ranged from 2025-10-01 to 2026-11-30. A returned symbol is therefore not proof of fresh coverage. Use session freshness gates and report the fraction of symbols with current bars.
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

1. Verify the first production scan after the updated deployment. Check requested, fresh, screened, assessed, detected and stored counts, plus schedule timing and API pagination.
2. Compare the live eligible-symbol directory against a point-in-time security master. Measure false inclusions and exclusions, especially class shares, ADRs, recent listings and small caps.
3. Build a broader point-in-time market-wide mover cohort. Measure missed movers, detection lead time, stale-bar coverage and false-positive rates across liquidity and market-cap groups.
4. Keep the thresholds fixed for a holdout period. Report results by market regime before considering calibration changes.
5. Consider news/SEC evidence enrichment and browser push only as separate, explicitly approved work. They must not delay deterministic detection.
6. Keep Momentum Radar research-only. No automatic orders, broker actions or paid market-data subscription.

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


## Bounded IEX scheduled ingestion (updated 2026-12-05)

Vercel Schedules dispatches the owner-protected `GET /api/studio/momentum-cron` path every 15 minutes on weekdays during the UTC window covering US regular sessions. The Hobby schedule uses a 15-minute jitter window. The application maps each dispatch to the current UTC quarter-hour, and the private scan claim accepts that bounded delay while preventing duplicate claims. The exchange calendar remains authoritative: no provider work occurs before the first 15 completed regular-session minutes, after the regular close, on weekends or on exchange holidays. Opening the UI never triggers a scan.

The active Alpaca US-equity directory is filtered to eligible tradable common/ordinary shares. The scanner requests up to 10,000 symbols per slot in 300-symbol latest-bar batches with bounded concurrency. If the eligible directory exceeds the safety cap, the scanner rotates the requested slice between slots. The current production ledger before this update reported 3,487 eligible symbols in its latest recorded scan; this is a point-in-time observation, not a permanent universe size.

For each slot, discovery ranks fresh completed IEX bars and screens up to 50 candidates. The history stage builds current and prior-session context for up to 30 symbols. The deterministic engine fully assesses up to 12 observations. Alpaca minute-bar history is paginated with a four-page hard limit; incomplete pagination invalidates the affected history request instead of silently using a partial page. Historical baselines require at least five of the preceding seven valid same-time-of-day sessions. Corporate-action checks, six contiguous current bars, session freshness and shortened-session boundaries remain enforced.

The private scan ledger stores actual universe, requested, fresh, candidate, assessed, detected and stored counts. The signal store retains current-session signal state and deduplicated stage-transition events. The API exposes the latest persisted session, scan status and delayed outcome evidence only to the verified owner. On an active session it returns an empty current-session feed rather than showing yesterday's signals as if they were current. No simulated data, order execution, automatic trade alerts or paid data subscription is used. Detection uses IEX single-venue bars, not consolidated US market volume; the separate Market Movers feed may provide SIP gainers as a bounded prioritization input when available.

### Fixed-cohort historical diagnostic

On 2026-12-03, retrieved actual raw Alpaca IEX one-minute and daily bars for preselected AAPL, NVDA, TSLA, November 19 through December 2, 2026 (nine regular sessions, including November 27 early close). Corporate action lookup returned no forward/reverse splits in the period (queried October 20 through December 2). Used November 30, December 1 and December 2 as evaluation dates; only prior sessions entered each baseline. At each quarter hour, replay used completed bars available at that time. The aggregate was 75 slots, 225 selected candidates, 225 usable assessments, one overextended condition (NVDA on November 30), zero unusual activity, early momentum, confirmed breakouts or reversals. That observation's subsequent IEX close-to-close mark was -0.202% after five minutes and +0.794% after fifteen minutes. These are retrospective marks, not fills. No cost-adjusted performance or directional trading edge can be inferred. No thresholds were tuned. The fixed liquid cohort is not the historical mover population; test broader point-in-time mover history and multiple regimes before interpreting the signals as reliable. Retain paper/research-only status.

### Fixed-cohort historical diagnostic (2026-12-03)

IEX input: 123,520 one-minute bars in 17 regular sessions, Nov 9 to Dec 2, 2026. Warm-up uses seven earlier sessions; 238 quarter-hour evaluation slots from Nov 18 to Dec 2, including the shortened Nov 27 session. Fixed sample: AAPL, NVDA, TSLA, AMD, MSFT, AMZN, META, GOOGL, PLTR, SMCI, COIN, MSTR, HOOD, SOFI, IONQ, QBTS, RGTI, RKLB, ASTS, ACHR. Corporate-action query found no splits. Outcomes use 74,400 independently retrieved historical consolidated SIP minute bars. No paid data, future bars, or adjusted future prices are used for input. The next bar open at the decision time is the historical reference; exact consecutive completed bars determine marks (not executable trades). Count at most one observation per symbol/stage/day; non-signal baseline includes repeated eligible assessments. No transaction costs, spread, slippage, or probability claim.

| Selection | Assessment target | Assessed | Six-assessment slots |
| --- | ---: | ---: | ---: |
| Original | 1428 | 1299 | 137/238 |
| Wider screen | 1428 | 1428 | 238/238 |
| Positive cohort movers | 1100 | 1078 | 149/238 |

| Stage (wider) | n | Positive 15m | Negative 15m | Flat | Median 5m % | Median 15m % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Unusual | 11 | 5 | 6 | 0 | +0.129 | -0.306 |
| Early | 2 | 1 | 1 | 0 | +0.266 | -0.904 |
| Breakout | 0 | 0 | 0 | 0 | N/A | N/A |
| Reversal | 6 | 4 | 1 | 1 | -0.512 | +1.049 |
| Overextended | 34 | 12 | 22 | 0 | -0.012 | -0.260 |
| Other eligible assessments | 1294 | 604 | 684 | 6 | -0.012 | -0.031 |

The separate positive cohort mover selection yielded unusual 6/8 positive, early 1/1 positive, no breakouts, reversal 1 positive/1 negative/1 flat, overextended 20/37 positive. This is not the actual historical market-wide ranking. Results do not establish a reliable predictive edge; keep formulas unchanged. The current scanner screens up to 50 fresh symbols, builds histories for up to 30, and assesses up to 12. Alpaca minute-bar pagination is bounded to four pages per request. The historical replay figures above were produced by earlier six-assessment versions and must not be presented as validation of the expanded scanner. Replay API: `replayMomentumCohort(sessions,daily,testDates,symbols,{mode:"coverage",outcomeSessions:sip})`, with date/symbol keyed normalized raw minute bars and symbol-keyed daily bars. No raw licensed data checked into the repository.

New recorded stage transitions have delayed SIP research outcomes, using the first complete minute after actual recorded time, measured only after the 15-minute horizon is at least 15 minutes old. A scheduled scan processes up to 12 due events in four time groups, at least 32 minutes after recording; next slot may add delay. Outcomes cannot cross regular-session close; missing/duplicate bars invalidate affected horizon. Provider failures retry on future scans; unavailable moments remain N/A, never fabricated. Rows are immutable, private, RLS-enabled, and token-gated with fixed search paths. No orders, notifications, or automatic strategies are enabled.

### Share-class listing eligibility (2026-12-03)

The IEX Market Movers listing, consolidated SIP mover classification and scheduled Momentum Radar universe now accept explicit terminal names of the form "Class A Shares", "Class B Shares", or another single-letter class followed by "Share" or "Shares". The previous name test omitted ReTo Eco-Solutions, Inc. Class A Shares (RETO), despite its active listed equity status. Existing exclusions for preferred shares, warrants, units, funds and other non-common securities remain in force; the mover filter also explicitly excludes ETNs. Ambiguous class-only labels are not accepted. Cache keys for the mover results and momentum universe are versioned so cached old eligibility cannot silently persist. No signal thresholds, ranking order, data entitlements, or scheduling frequency changed. Name-based classification is still a heuristic; verified security-type metadata and a point-in-time directory comparison remain research priorities.


## Classical patterns and activity discovery (December 3, 2026)

The 13 versioned pattern rules run independently of paper BUY/SELL decisions. Pattern detections use contiguous completed regular-session IEX 1- and aligned 5-minute candles, with prior trend, ATR-scaled distance and wick/body checks. See the [design](superpowers/specs/2026-12-03-classical-patterns-design.md) for rule geometry and source references. Doji is neutral. Stars distinguish strict body gaps from intraday adaptations. Chart breakouts require a close through a prior level; flags also require volume expansion. Pattern evidence becomes unavailable on stale or broken source data.

Discovery now requests up to 10,000 eligible instruments and screens 50/30/12 candidates every 15 minutes. The mixed discovery lane reserves positions for high observed one-minute dollar turnover and optional SIP gainers, while retaining price-velocity leaders and up to two prior current-session candidates. This is a candidate-diversification hypothesis, not a calibrated improvement. The original historical replay modes retain their original discovery ordering; `mode:"mixed"` evaluates the new lane. Same-venue premarket context is bounded to 30 symbols and 330 minutes. It never drives a paper action or score. The scanner still runs only during regular hours, records 2- and 5-session raw price changes against actual prior trading sessions (if present), and premarket observed volume, bar count and change from first observed trade. Premarket history is partial-venue, not an active premarket monitoring schedule. The top-ten monitor uses the existing two-second sampled snapshots; pattern geometry updates on candle close.

### Actual causal replay

Sample: AAPL, ARQQ, BTQ, IONQ, LAES, NVDA, QXL, RETO, SLGL, TSLA, November 25, 27, 30 and December 1, 2, 2026. 50 symbol-session pairs, 17,700 possible regular minutes. Raw Alpaca IEX detection data contained 10,443 bars (59.0%); delayed consolidated SIP mark data contained 14,422 (81.5%). A no-trade minute is not necessarily a missing provider record. QXL had no IEX bars on two dates. RETO had a reverse split before this sample, not within it. No across-session forward marks or raw licensed bars in the repository.

The reproducible offline script `node scripts/replay-classical-patterns.mjs <normalized-history-directory>` evaluates each pattern at its first occurrence per symbol/session/frame. Uses next SIP minute open to horizon close only if every future minute exists. Flat directional marks count as non-matches; Doji is neutral and missing bars remain missing. Across 298 detections (52 neutral), direction matched 132/245 at 5 minutes, 118/237 at 15 minutes, and 109/219 at 60 minutes. The five existing paper setups are also measured as closed-bar setups, not the full quote-aware action engine. Report: `src/lib/market/classical-validation.json`. These are descriptive, retrospective results and do not establish calibrated probabilities, execution returns, or independent 90% accuracy. The research page displays all pattern/timeframe/horizon counts and current stored stage marks. A 90% target requires independently annotated detection labels for precision/recall, a fixed future test cohort, and larger samples across liquidity/volatility regimes, without repeatedly tuning on this test data. No rule scores or actual trading actions changed. No extra subscription or AI spend.

The eight ongoing priorities: Class A/common-stock identity fix remains in place; coverage metrics distinguish requested and fresh symbols; the new activity-priority lane broadens discovery; two- and five-session and premarket evidence are shown when available; five existing setups and 13 patterns have historical mark reports; 10-second snapshots and 5/15/60-minute observed changes remain separate; classical patterns are displayed without converting them into entries; the accuracy panel shows actual counts and missing data. 100% real-time venue coverage and 90% independently measured classifier/forecast accuracy remain unmet.


## Classical patterns V2 and agreement evaluation (2026-12-04)

Added Inverted Hammer, Hanging Man, Three White Soldiers, Three Black Crows, Piercing Line, Dark Cloud Cover, Ascending Triangle, Descending Triangle, Rising Wedge, and Falling Wedge to the original 13. Candle reversals require prior trend context. Piercing/cloud rules distinguish a classic gap from an explicitly intraday-adapted open. Structure rules require confirmed alternating swing pivots, contracting boundaries, a close breaking the expected trendline, and at least 1.15x recent volume. Both one-minute and aligned five-minute frames use completed contiguous candles without looking into future bars.

Agreement separates bullish, bearish, conflicting, neutral and unavailable evidence. Same-family and same-frame patterns are correlated; distinct families or timeframes are displayed separately. A stale or future candle cannot create a fresh agreement trigger. Existing quote-aware paper action thresholds are unchanged. The recorder migration extends the private token-checked rule allowlist to include the ten names on both frames without changing table policies or grants.

Replay uses eight fixed names (AMD, ARQQ, BTQ, CRWV, LAES, NVDA, QBTS, TSLA), seven complete regular sessions November 23 through December 3 (56 stock-session windows; 17,397 IEX and 21,222 delayed SIP minute bars). First four sessions form the development cohort; December 1–3 are the fixed holdout (24 windows). Candidate rules use first occurrence per stock, session and direction; individual patterns use first per stock, session, pattern and frame. Entry is next SIP minute open and marks are closes 5, 15, and 60 minutes later; all future minutes must be available. Neutral, missing and measured counts are explicit. A separate mark counts signed changes exceeding an illustrative 20 bps round-trip allowance.

Holdout: the any-pattern baseline matched 25/42, 26/42 and 21/39 at 5, 15 and 60 minutes. Pattern plus existing same-direction closed-bar strategy matched 14/27, 17/27 and 17/26. At 15 minutes only 24/42 and 12/27 respectively exceeded the cost allowance. Cross-family and cross-timeframe rules did not consistently improve results. No combination is promoted. All ten additions appeared over the full sample; descending triangle had no holdout observation. Signals overlap and are not independent; no calibrated probabilities, execution profitability, or detection precision/recall can be inferred from this replay.

Reproduce using `node scripts/replay-pattern-agreement.mjs <normalized-history-directory> 2026-12-01`. Aggregate data in `src/lib/market/pattern-agreement-report.json` contains cohort, per-pattern, timeframe and bullish/bearish counts; no raw licensed bars or credentials are committed. Continue prospective validation across market regimes. No subscription or order changes.



## Market-wide scheduled scanner and persistence (2026-12-05)

The scheduled scanner runs during US regular trading hours on a 15-minute cadence. Vercel Hobby dispatch may be delayed within its documented scheduling window, so the scan ledger accepts the current quarter-hour slot for up to 16 minutes and rejects duplicate claims. The production schedule is defined in `vercel.json`; the route is `GET /api/studio/momentum-cron`.

The ingestion pipeline is deliberately bounded: it requests up to 10,000 eligible active US equity symbols from the configured Alpaca asset directory, screens up to 50 discovery candidates, retrieves additional history for up to 30, and fully assesses up to 12 per scan. The latest persisted feed retains up to 100 signals and their stage-transition events. Scan counts distinguish the eligible directory, requested symbols, fresh bars, candidates, assessments, detections and stored signals. The UI reads the stored feed and scan status; it does not depend on the scheduled job running in the same browser session.

The scheduled endpoint is excluded from interactive owner-login middleware only by its exact path. The route still requires the existing `CRON_SECRET` bearer credential. Lookalike paths are not exempt. The database scan-slot claim remains token-checked and idempotent.

Coverage means the supported eligible asset directory and fresh data returned by the configured Alpaca IEX feed. It does not mean consolidated SIP venue coverage or every US-listed security. IEX is one venue; the faster SIP top-mover monitor remains a separate feed. A scan with stale or missing bars is reported as incomplete rather than treated as a confirmed absence of market activity. The scanner is research-only and does not place orders.
