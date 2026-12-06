# Existing holdout gross/net audit (2026-12-05)

All rows are already-observed research, not the reserved final period. Gross mean is reconstructed exactly from directional means using the existing simulator formula: grossPct = ((1 + side*c)*netPct + 200*c)/(1 - side*c), where c=0.0012 and side=+1 long/-1 short. Weighted by closed outcome counts; directional denominator verified. Costs do not alter fills/exits in these simulators. Gross PF and win rate cannot be reconstructed from aggregates and require replay. Not portfolio return. No new data consulted.

| Holdout starts | Strategy | Outcomes | Gross | Net 12bps/side | Net 25bps/side | Net PF | Result |
|---|---|---:|---:|---:|---:|---:|---|
| 2026-09-14 | momentum-baseline | 250 | 0.13251% | -0.10785% | -0.36827% | 0.685 | FAIL |
| 2026-09-14 | structure-breakout | 72 | 0.04709% | -0.19321% | -0.45324% | 0.531 | FAIL |
| 2026-09-14 | trend-pullback | 62 | 0.03950% | -0.20044% | -0.46010% | 0.516 | FAIL |
| 2026-09-14 | range-reversal | 13 | 0.16477% | -0.07551% | -0.33597% | 0.753 | FAIL |
| 2026-09-14 | opening-range-breakout | 15 | 0.08417% | -0.15624% | -0.41622% | 0.668 | FAIL |
| 2026-09-14 | relative-strength-breakout | 1 | -1.80610% | -2.05073% | -2.31641% | 0.000 | FAIL |
| 2026-09-28 | momentum-baseline | 220 | 0.01526% | -0.22472% | -0.48485% | 0.448 | FAIL |
| 2026-09-28 | structure-breakout | 46 | 0.10960% | -0.13036% | -0.39037% | 0.679 | FAIL |
| 2026-09-28 | trend-pullback | 43 | 0.04074% | -0.19948% | -0.45980% | 0.491 | FAIL |
| 2026-09-28 | range-reversal | 12 | 0.00885% | -0.23186% | -0.49284% | 0.372 | FAIL |
| 2026-09-28 | opening-range-breakout | 5 | 0.06318% | -0.17555% | -0.43430% | 0.679 | FAIL |
| 2026-10-12 | momentum-baseline | 929 | 0.08548% | -0.15449% | -0.41451% | 0.475 | FAIL |
| 2026-10-12 | structure-breakout | 107 | 0.12771% | -0.11227% | -0.37230% | 0.600 | FAIL |
| 2026-10-12 | trend-pullback | 88 | 0.09755% | -0.14247% | -0.40257% | 0.488 | FAIL |
| 2026-08-17 | mover-reversal | 12 | 0.00327% | -0.23717% | -0.49764% | 0.469 | FAIL |
| 2026-08-17 | mover-breakout | 54 | -0.05831% | -0.29817% | -0.55778% | 0.458 | FAIL |
| 2026-08-31 | mover-reversal | 2 | 0.34569% | 0.10623% | -0.15384% | 1.294 | FAIL |
| 2026-08-31 | mover-breakout | 32 | -0.04434% | -0.28378% | -0.54269% | 0.402 | FAIL |

All fail. Ablation and matched random controls not run: raw licensed cohorts not committed and exact inputs unavailable in current checkout. Do not infer those results from aggregate returns. Existing minute engine and daily Strategy Lab gross audits require their own execution formula and directional outcome data. Reserve 2027-01-04 through 2027-04-09 untouched per preregistration.
