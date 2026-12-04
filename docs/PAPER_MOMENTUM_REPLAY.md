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
