# Strong but down: pre-registration

Written 19 Dec 2026, before any run. The rules and the decision rule below are fixed; the result is appended after the run.

## Why

The site shows a "Strong but down" list: big, profitable companies whose price has fallen well below its
high. The owner finds it useful. No test has ever checked whether buying strong companies after a fall did
better than SPY, or better than the same strong companies that had not fallen. This test asks both.

## The rule (monthly stand-in for the live list)

The live list (src/lib/market/strong-but-down.ts) uses daily bars. This test has month-end closes only, so at
each month-end m a company is on the list when all hold:

1. **Strong:** it has a Ranked (v2) score that month, is worth **$10 billion or more**, made a profit over the
   last four quarters, and its sales over the last four quarters did not shrink against a year earlier.
2. **Down:** its month-end close is **15% to 60% below** the highest of its last 12 month-end closes, and below
   the average of its last 10 month-end closes (the monthly stand-in for the 200-day average). At least 10 of
   the 12 month-end closes must exist.

Order: Ranked score, best first; ties by the deeper fall, then symbol (the live order).

The highs are month-end highs, not daily highs, so falls read smaller than on the site. That is a known limit.

## Compared with, in the same run

- **SPY**, bought and held.
- **Strong, not down:** every company that passes rule 1, whatever its price did, in the same Ranked order.
  This is the fair control: it tells whether waiting for a fall adds anything to "strong".

## Test

Same data, months, cost model and ways to hold as `TRADING_COSTS_TEST_PREREGISTRATION.md`
(quant/phase5_costs.py, quant/costs.py): active and delisted stocks, equal weight, top 20, next-month return,
costs on every stock bought or sold. Main way to hold: **top 20 with the buffer** (keep while in the top 40).
When fewer than 20 stocks pass, the empty places are held in SPY (with SPY's cost), so no month is skipped.
Periods: development 2016-12..2021-11 (reported), **test 2021-12..2025-11**, **forward 2025-12 onward**.

## Decision rule (buffer, after costs)

The list "has an edge so far" only if all four hold:

1. It beats SPY on average in the test period.
2. It beats SPY on average in the forward months.
3. It beats Strong, not down on average in the test period.
4. It beats Strong, not down on average in the forward months.

If it fails, the list stays on the site as a place to start research, and the result is shown as it is.

The card on the track-record page follows docs/CONTINUOUS_RESEARCH.md: it can only show as supported once the
forward months reach 24 and their t-value against SPY is 2 or more. Until then a pass shows as "not proven yet".

Reported, not deciding: the development period, the monthly way to hold, how many companies pass each month,
months with fewer than 20, and the largest fall.

## Known limits

Some delisted stocks are missing from Alpaca's list; dividends are in the adjusted prices; month-end highs and
the 10-month average are coarser than the site's daily figures; the forward period is short (11 months).

## Result (run once, 19 Dec 2026, workflow run 50478940392, 34 minutes) — FAIL

Top 20, after costs, vs SPY bought and held (same run for both lists):

| Way to hold | List | 2016–21 net / SPY | **2022–25 net / SPY** | **Dec 2025–Oct 2026 net / SPY** | Largest fall 2022–25 | Swaps a month |
|---|---|---|---|---|---|---|
| **Buffer** | **Strong but down** | +85% / +131% | **+4% / +52%** | **+9% / +8%** | −31% | 7 |
| Buffer | Strong, not down | +102% / +131% | +65% / +52% | +28% / +8% | −22% | 3 |
| Monthly | Strong but down | +90% / +131% | −3% / +52% | +13% / +8% | −34% | 10 |

Decision checks (buffer): beats SPY in 2022–25 **no** (−0.67% a month, t −1.6); beats SPY in the forward months
yes (+0.08% a month, t 0.1); beats Strong, not down in 2022–25 **no** (+0.31% vs +1.23% a month); beats it in the
forward months **no** (+0.87% vs +2.46% a month). **The rule is not met.**

Reported, not deciding: on average 80 companies passed a month in 2022–25 and 104 in the forward months (1 month
under 20 in 2022–25). Buying strong companies after a fall did worse than simply holding the strong companies,
in every period. "Strong, not down" beat SPY in 2022–25 and the forward months, but not surely (t 0.6 and 1.0).
The list stays on the site as a place to start research, not as a buy list.
