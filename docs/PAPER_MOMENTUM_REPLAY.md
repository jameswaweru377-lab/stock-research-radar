# Historical seconds-level paper replay

**Status: experimental, not validated for trading.** This is an offline fixed-cohort replay of the exact v1 paper signal engine. It does not reconstruct historical market-wide top 10 rankings, simulate shorting, place orders, request market data, or require new infrastructure. Existing live labels remain research-only.

## Method

- Supply legitimate historical IEX trade timestamps/prices, bid/ask quotes and raw completed minute bars. Supply the actual regular session bounds and previous-session warmup candles. Never fill gaps with synthetic prices. Do not retain raw provider data in Git.
- At 2-second boundaries, use only the last trade and last quote known by that boundary; nanosecond event timestamps are rounded up to the first observable millisecond. Evaluate the same paper state every second. Historical candle availability is assumed at minute close plus a configured 2-second delay, not actual measured publication time or the production server's 60-second bar cache. Historical corrected bars may differ from original live publications.
- A newly created paper reference can model a hypothetical long entry at a **later** fresh usable sampled ask, plus adverse slippage/fee allowance. A cleared reference can model a later usable bid, minus the same allowance. No same-observation fills, short positions, compulsory closing-bell fills, or assumed stop-price fills. A fill window is restricted to 15 seconds; missing entries, unresolved exits and open positions are reported separately and excluded from realized returns. Quote sizes, order-book depth, queue priority, partial fills and real brokerage charges are not modeled.
- The report counts WAIT reasons, action evaluations, actual directional transitions, fresh/usable quote coverage, paper reference entries/exits and modeled round trips. It also measures fixed 60-second directional trade-price follow-through (positive means in the label's direction; no assumed transaction, spread or short execution). An unavailable future price is null, never zero. The outcome does not feed back into the engine.
- The sample is restricted to a bounded regular session of at most 7 hours and 500,000 events of each type. This is a fixed-cohort test; it deliberately does not pretend that preselected names were market-wide leaders. A valid top-movers backtest needs a timestamped, split-aware eligible universe and rankings known at each signal time.

## Run locally

Requires the existing Node.js 24 and installed project dependencies. No new packages or API keys.

```sh
node scripts/replay-paper-momentum.mjs /path/to/normalized-iex-replay.json
```

The input JSON contains:
- `symbol`, `sessionDate` (YYYY-MM-DD), `sessionStart`, `sessionEnd`, `from`, `to` (RFC3339 UTC; replay boundaries must be whole seconds).
- `bars`, `warmup`: arrays of `{timestamp, open, high, low, close, volume}` (bar timestamps mark the open).
- `trades`: array of `{at, price}`, and `quotes`: array of `{at, bid, ask}` (actual provider timestamps).
- `slippageBps`: adverse allowance **per side**, 0–100; `barDelaySeconds`: assumed candle delay, 0–60.

The CLI writes a JSON report to stdout. The caller must ensure the market-session date, data feed, corporate actions, input completeness and licensing are correct. It compiles the existing TypeScript code in a temporary directory, deletes the directory afterward and does not modify production or upload the input.

## Initial fixed-cohort pilot, 2026-12-02

For continuity, the three names were the same preselected AAPL, NVDA and TSLA cohort used in the earlier research pilot. Regular-session warmup plus current minute candles, real Alpaca IEX single-venue trades and quotes from 15:00:00–15:30:00 UTC. Data retrieved 2026-12-03. The source returned complete requested 10-minute windows (the first AAPL quote page reached past 15:20:00; a separate 15:20–15:30 request closed the remainder). Latest real observations were retained at each 2-second poll, with original timestamps. No price interpolation and no threshold tuning. Modeled additional adverse cost 5 bps on each side.

| Symbol | Evaluations | Fresh trades / 901 polls | Fresh quotes / 901 polls | Usable quotes / 901 polls | Directional transitions | Paper entries | Completed round trips |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AAPL | 1,801 | 897 | 899 | 899 | 0 | 0 | 0 |
| NVDA | 1,801 | 900 | 899 | 857 | 3 SELL | 0 | 0 |
| TSLA | 1,801 | 898 | 900 | 425 | 0 | 0 | 0 |

5,403 one-second evaluations (inclusive endpoints), 2,703 polls, 3 bearish transitions, no confirmed buy entries, no opening or closing fills. Realized expectancy and win rate are unavailable, not zero. All three NVDA signals had fresh 60-second outcomes: fair value gap +0.0696%, EMA/RSI pullback -0.0300%, MACD cross +0.2264% in their signaled direction, before any costs. Three observations are not statistical validation.

TSLA had 900 fresh quote polls, but just 425 usable quotes because the quote was invalid or outside the spread gate. The engine reported low price/wide spread in 947 second-level evaluations. This is a reason to preserve the spread filter, not loosen it to manufacture entries.

The test does **not** establish profitability or a calibrated accuracy/strong-buy probability. It did not use point-in-time market-wide gainers, measured network latency, corporate-action reconstruction or broker execution. The user-facing monitor must remain experimental paper mode until broader chronological, untouched-out-of-sample and live-session validation. No real orders were placed.

## Experimental v2 reversal candidate and measurement

The paper evaluator can additionally emit an experimental SELL when distinct fresh observations establish a recent high within 60 seconds above both EMA9 and the last completed close, followed by a drop of at least one ATR and 0.5% of the peak, loss of EMA9 and the close, and negative sampled ten-second momentum. It requires the same two-distinct-trade confirmation and the existing spread, freshness and quote-consistency gates. It cannot alone produce STRONG SELL. This is an uncalibrated candidate, not a sixth validated candle strategy.

The replay reports 60-second and 300-second directional follow-through separately for each action and the experimental reversal cohort. Each cohort includes observed, measured, missing, matched, flat and opposite counts, directional accuracy and mean signed move before costs. Null denotes no measured observations. Outcomes remain separate from simulated fills and never feed back into the evaluator. A five-minute result requires actual fresh observations at its horizon, not an interpolated price.

The previously recorded v1 pilot remains historical evidence for v1 only. The v2 candidate requires a fresh chronological out-of-sample replay and comparison against the frozen v1 baseline on the same provider inputs. No accuracy claim or promotion is justified before those data are available.

### First v2 paired-provider smoke replay, 2026-12-03

Frozen v1 and v2 were run on identical real IEX NVDA observations from 14:39–14:52 UTC, with current-session bars from 14:30 and 80 prior-session warmup minutes, 2-second assumed candle delay and 5 bps per-side adverse modeled cost. Both trade/quote requests completed without pagination: 2,561 trades and 4,477 quotes. 781 evaluations and 391 polls per engine, 294 usable quote polls. This is one exploratory, preselected symbol window, not a representative holdout cohort.

| Rule / signal | UTC | Reference price | 60s signed move | 300s signed move |
| --- | --- | ---: | ---: | ---: |
| v1 EMA/RSI sell | 14:46:10 | 147.95 | +0.0203% | -0.2839% |
| v2 independent reversal | 14:45:24 | 148.03 | +0.0507% | -0.0878% |
| v2 EMA/RSI sell | 14:46:10 | 147.95 | +0.0203% | -0.2839% |

The candidate caught a bearish move 46 seconds earlier, but the five-minute move reversed and neither 60-second signed move exceeds a simple 10 bps two-side cost allowance. No performance or promotion claim. V1 WAIT evaluations: 771/781; v2: 769/781. No new buy entries or actual orders. The next research requirement is a broader untouched cohort spanning different volatility and liquidity regimes.

### Additional frozen paired cohort, 2026-11-23–24

Preselected windows 15:00–15:15 UTC, same fixed IEX inputs and replay assumptions as above. Six symbol/date combinations were attempted. AAPL and IONQ were excluded because even three-minute quote windows exceeded the connector response limit; no incomplete quote windows were replayed. TSLA and AMD quotes were retrieved in five complete three-minute windows. LAES and BTQ had sparse trades/candles rather than synthetic fills. All four retained windows were evaluated by both frozen rule versions.

| Symbol/date | Trades / quotes | Usable quotes / 451 polls | v1 SELL transitions | v2 SELL transitions | New candidate 60s matched / measured | New candidate 300s matched / measured |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TSLA Nov 23 | 1,209 / 11,146 | 321 | 0 | 1 | 0/1 | 0/1 |
| AMD Nov 24 | 1,388 / 30,472 | 445 | 1 | 4 | 3/3 | 3/3 |
| LAES Nov 24 | 24 / 169 | 79 | 0 | 0 | 0/0 | 0/0 |
| BTQ Nov 24 | 6 / 320 | 368 | 0 | 0 | 0/0 | 0/0 |

3,604 evaluations and 1,804 polls per engine. WAIT: v1 3,602/3,604; v2 3,586/3,604. Four new candidate SELL transitions: 3/4 matched at 60 and 300 seconds; however three occurred in one AMD window and are correlated, and this is a tiny fixed cohort. The new Tesla signal moved against the label at both horizons. No buy entries or modeled completed round trips. The new AMD candidate signed moves at 60s were +0.0783%, +0.1377%, +0.2624%; at 300s +0.6419%, +1.0314%, +0.9951%. The Tesla candidate signed moves were -0.3457% and -0.2979%. Do not infer profitability or a calibrated 75% probability. Track repeated alerts within one reversal episode separately in future research. The candidate remains experimental; full paper-mode simulation and coverage across more independent sessions are required before real-money promotion.

## V3 caution, recovery watch and duplicate filtering (2026-12-04)

V3 retains all five original setups and their strong-label confirmation rules. After the same fresh/consistent trade, quote, spread and closed-candle gates, CAUTION requires a recent peak above EMA9 and last close, two declining validated samples after the peak, a retreat of at least half ATR and 0.25% of peak, and negative sampled ten-second momentum. It precedes full reversal confirmation, never changes a paper reference, and is displayed separately from the paper action. BLOCKED identifies failed data/risk gates, not a directional prediction. RECOVERY WATCH requires two distinct qualifying samples within 20 seconds, a bounce from a recent trough by at least one ATR and 0.5%, reclaim of EMA9 and closed price, positive sampled momentum, and no overextension or conflicting bearish setup. It deliberately does not create a BUY or a paper reference. The exploratory version that did create such a paper entry lost 0.9987% in one simulated NVDA round trip, so that action was not promoted.

New alert timestamps and independent experimental SELL re-emissions are rate-limited per symbol/direction to two minutes while that symbol remains monitored in the same page session; fresh named setups and immediate paper invalidation are not blocked. A new valid paper reference can still exit even during the experimental SELL cooldown. This is a fixed cooldown, not a validated episode model; reload/session/leave-ranking resets state as before. The recent history records CAUTION and RECOVERY WATCH separately. No brokerage order, notification, or extra feed subscription is used.

Frozen v2 and final v3 were replayed on the prior five exploratory fixed windows and three newly requested windows (ARQQ Dec 1 and QXL/NVDA Dec 2, 19:00–19:12 UTC). The three new windows produced no qualifying signals; IEX had 2 trades/9 quotes for ARQQ, no observations for QXL, and 598 trades/2362 quotes for NVDA. Data gaps were not filled. 6,548 one-second evaluations per engine across eight windows, including unavailable data. The real inputs were identical for v2 and v3; no tuning of v3 on these outcomes except withholding unvalidated recovery entries. No point-in-time market-wide universe reconstruction or independent profitability validation.

| Cohort | Observed | 60s matched / measured | 300s matched / measured | 60s / 300s moves exceeding illustrative friction |
| --- | ---: | ---: | ---: | ---: |
| v2 SELL, all | 7 | 5/7 | 3/6 | not calculated |
| v3 SELL, all | 5 | 3/5 | 1/4 | 0/5, 1/4 |
| v3 independent reversal | 3 | 2/3 | 1/3 | 0/3, 1/3 |
| v3 CAUTION | 7 | 4/7 | 4/7 | 1/7, 4/7 |
| v3 RECOVERY WATCH | 3 | 1/2 | 0/2 | 0/2, 0/2 |

V3 suppressed two repeat AMD SELL alerts; one NVDA caution preceded the v2 reversal by 88 seconds (14:43:56 vs 14:45:24 UTC). Directional follow-through is not a trade return. The report additionally shows signed move exceeding the observed signal spread plus 5 bps on each side, an illustrative allowance only; the exit spread and actual fees are not modeled by this directional metric. The separate quote-side round-trip simulator remains unchanged. Final v3 completed no modeled round trips. There is no evidence for a 90% accuracy claim. The sample is clustered and tiny; our changes improve interpretability and duplicate alert control, not demonstrated predictive accuracy. Further independent and forward paper tests are needed, especially for strong signals and sparse IEX small-cap coverage.


## Independent reversal-event audit (2026-12-04)

This is a new validation metric, not a change to the live V3 action rules. Supply optional `referenceBars` (array of UTC minute-open `{timestamp, close}` values from delayed consolidated SIP) in the existing replay input JSON. The CLI produces `reversalValidation` for combined caution/recovery/action alerts, confirmed actions, caution, recovery and strong actions separately; absent reference input returns null. For this optional measurement, replay endpoints must align to whole minutes. No SIP bar enters the IEX live evaluator or modeled fills.

Benchmark fixed before evaluating the new cohort: a bearish event is a strict close-price local maximum with three consecutive preceding and three consecutive following minute closes, a rise of at least 0.5% from the first close and a fall of at least 0.5% from the pivot to the final close. A bullish event is the mirror. Timestamp the pivot at the minute close, not the bar open. Only full seven-close windows within the replay period are eligible. Match a corresponding alert from one minute before through three minutes after the pivot. Assign alerts chronologically to the earliest still-unmatched eligible event, then classify further alerts matched to an already-detected event as duplicates. An unmatched alert is a non-match only if every candidate pivot has complete reference observations; otherwise unscored. Episode precision = detected / (detected + non-matching alerts), excluding duplicates and unscored alerts. Recall = detected / eligible independent events, including misses during IEX data outages. Null denominator = N/A. Signed lead seconds and missed pivot timestamps are returned for investigation. This is a deliberately bounded close-based pattern definition, not an exhaustive ground truth for all price movements or trading profitability.

Previously explored windows remain separate: eight windows from Nov 23–Dec 3 already documented above. New fixed-cohort windows (not used to tune V3 rules; not reconstructed historical top gainers) were selected by name/date/time before retrieving market observations, without optimizing the benchmark after observing results. UTC:
- 16:00–16:12, Dec 1 NVDA and AMD; Dec 2 TSLA; Dec 3 ARQQ.
- 16:30–17:00, Dec 1 BTQ; Dec 2 LAES; Dec 3 CRWV and QBTS.
- Current-session IEX minute bars plus preceding trading-day 19:00–21:00 warmup bars; genuine IEX trades and quotes retrieved in bounded three/five-minute intervals with smaller subdivisions when provider pagination was indicated. Only the returned historical observations were used; no interpolation. Assumed candle delay 2s and 5 bps adverse cost per side. First four windows used inclusive end one millisecond before each interval boundary; this can omit observations in the last submillisecond. Historical replay assumes timestamps reflect availability; it cannot measure network delay. SIP minute closes were separately retrieved after the relevant sessions.
- All replay decisions used the merged v3-caution-recovery engine. Data retrieved 2026-12-04. Raw provider data is not retained in Git.

| Cohort | Evaluations | BLOCKED | Valid-data WAIT | Usable quote polls | Measured / possible reference pivots |
| --- | ---: | ---: | ---: | ---: | ---: |
| Older exploratory 8 | 6,548 | 3,714 | 2,816 | 1,867 / 3,278 | 49 / 61 |
| Fresh 8 | 10,088 | 5,348 | 3,888 | 4,192 / 5,048 | 120 / 120 |
| Total 16 | 16,636 | 9,062 | 6,704 | 6,059 / 8,326 | 169 / 181 |

| Cohort / combined research alerts | Detected / reference | Non-matching | Unscored | Duplicates |
| --- | ---: | ---: | ---: | ---: |
| Exploratory bearish | 0 / 1 | 4 | 8 | 0 |
| Exploratory bullish | 0 / 1 | 0 | 3 | 0 |
| Fresh bearish | 0 / 3 | 2 | 7 | 0 |
| Fresh bullish | 0 / 4 | 1 | 0 | 0 |

Fresh sample: one confirmed SELL, one BUY, eight CAUTION, no recovery watches and no STRONG BUY or STRONG SELL. 60s / 300s signed follow-through was CAUTION 4/7 and 2/7 (one missing at each horizon; 2/7 exceeded spread plus allowance at both), SELL 0/1 and 0/1, BUY 1/1 and N/A (one missing). Zero completed round trips; one open simulated position, so realized win rate and mean net return are N/A. These follow-through counts measure direction, not event-matching recall or a trade win rate. In particular a BUY may match direction while not corresponding to the benchmark reversal. Strong-label predictive precision is N/A because neither strong label occurred.

Across all 16 windows, 9,062 evaluations (54.5%) blocked on actual data/risk gates: 5,645 stale/missing trades, 1,694 insufficient fresh closed candles, 1,447 low price / wide spread, 276 stale/missing quotes. Total WAIT was 15,766/16,636 (94.8%), of which 6,704 passed the data/risk gates but did not confirm an action. Alerts recorded during those WAIT periods are separately included. The seven fresh independent reversal events occurred in ARQQ (721/721 blocked evaluations), BTQ (1,783/1,801), and LAES (1,717/1,801). This establishes an important coverage limitation, not that every missed event was unobservable at every second.

Fresh event recall is 0/7 under this one stringent benchmark; strong label accuracy cannot be estimated. The thresholds and protective exits remain unchanged. The next step is broader point-in-time ranked-universe testing and live observations. Do not remove the data/risk gates or interpret missed event counts as a reason to trade. No paid feed, subscription, brokerage requests or real orders were introduced.
