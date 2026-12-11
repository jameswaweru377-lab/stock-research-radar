# Momentum: should the minimum 12-month gain be higher than 15%? (pre-registration)

Written 11 Dec 2026 before running. Code: `scripts/research-momentum-backtest.mjs --thresholds`,
workflow `research-momentum-thresholds.yml`. Everything else is the live rule and the setup of
`MOMENTUM_LEADERS_BACKTEST_PREREGISTRATION.md` (active + delisted stocks, point-in-time SEC profit, equal
weight, monthly, next-month return, no costs).

## Question

The Momentum list admits stocks up at least 15% over 12 months (skipping the latest month). Concern: slow
risers. Would a higher minimum give a better list?

## Candidates

Minimum 12-1 month gain of **15% (current)**, 25%, 30% or 40%. Each month the leaders are re-ranked among the
stocks that pass, as the page would.

## Periods

- Test: month-ends Dec 2021 – Nov 2025 (the same 48 months as the original momentum test).
- Forward: month-ends Dec 2025 – Oct 2026 (11 months, never used by any momentum test).

## Decision (fixed in advance)

Primary measure: the **whole list** (all leaders, equal weight) — candidate minus current, mean per month.
1. Take the candidate with the best test-period difference.
2. Adopt it only if its difference is above 0 in **both** the test period and the forward months, **and** the
   top 20 does not get worse by more than 0.10% a month in either period.
3. Otherwise keep 15%.

Reported: average number of leaders, totals, largest falls, intervals (block bootstrap over months), and
each candidate's results vs the average stock.
