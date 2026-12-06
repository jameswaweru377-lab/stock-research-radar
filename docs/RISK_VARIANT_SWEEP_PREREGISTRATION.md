# Risk-warning variant sweep — pre-registration

Written 2026-12-06, before any run on real data. Grid and method are frozen in
`scripts/research-risk-variant-sweep.mjs` (grid hash printed by `--self-test`).

## Question
Do faster or slower versions of the three website risk warnings separate "worse next minutes"
from "normal next minutes" better than the versions in use today?

This is a risk test, not a buy/sell signal test. A warning "works" if, after it shows, the next
minutes have a weaker return or a deeper dip (MAE) than minutes when it does not show.

## Data
- 1-minute SIP bars, split-adjusted point-in-time, regular session only.
- Symbols: `sip-four-year-pit-manifest.json` selection, minus BRK.A and SPY.
- Years: **2022–2023 only** (development). 2024–2025 stays sealed; `--test` is refused.
- Entry at the next bar's open. Horizons 5, 10, 15, 30 minutes.

## Grid (24 variants)
| Family | Rule | Values |
|---|---|---|
| B stretched | close > VWAP + k × ATR(n) | k ∈ {1.5, 2, 2.5, 3} × n ∈ {7, 14, 30} |
| F sharp drop | close vs close w minutes ago < −d% | d ∈ {2, 3, 4} × w ∈ {10, 20, 30} |
| C opening | minutes 1..m of the session | m ∈ {5, 10, 15} |

Today's versions (baselines) are B k2/ATR14, F 3%/30m, C 15m; they are inside the grid.

## Effect and test
- Effect = pooled mean when the warning is ON minus pooled mean when OFF (all stocks, all minutes).
- Uncertainty = moving-block bootstrap over calendar days (block 5 days, 20,000 draws, fixed seed).
- Multiple testing: Bonferroni over 24 × 4 × 2 = **192** tests (two-sided 5% overall).
- Pass at a horizon: corrected interval for return gap entirely below 0, **or** corrected
  interval for extra dip entirely above 0. Minimum 60 days with the warning ON.

### Method change from the earlier risk-flag study
The earlier study (`research-risk-flags.mjs`) averaged one on-minus-off difference per day.
A built-in placebo shows this is biased for path-dependent warnings: on a simulated pure random
walk it reports about −0.16% for B at 15 minutes, while the pooled method reports about 0.00%.
The sweep therefore uses the pooled estimator, and also prints the old number for comparison.
**Consequence:** the earlier "confirmed" B return effect (−0.015/−0.028/−0.050%) may be an
artifact of that bias and must be re-judged with this sweep. C is not path-dependent; F's MAE
effect points the opposite way from the bias, but is re-judged too.

## Decision rule (fixed now)
1. A variant that does not pass stays out.
2. Among passing variants in a family, prefer the one with the larger extra dip at 15 minutes,
   **unless** it fires on more than 10% of minutes (a warning that is always on is useless).
3. Nothing changes on the website from this run alone. A chosen variant gets one sealed
   2024–2025 confirmation run, pre-registered separately, before any website change.
4. If B passes nowhere with the pooled method, the website's B wording is reviewed.

## Saving
Every stock is checkpointed as it finishes (resumable). Each variant's result is appended to
`<cache>/risk-variant-sweep/results.jsonl` the moment it is scored; `summary.json` and
`progress.json` are rewritten after each variant.
