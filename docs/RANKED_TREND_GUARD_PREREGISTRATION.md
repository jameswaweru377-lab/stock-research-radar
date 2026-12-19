# Ranked trend guard: pre-registration

Written 19 Dec 2026, before any run. The rules and the decision rule below are fixed; the result is appended after the run.

## Why

On 18 Dec 2026 the live Ranked top 10 (v3) had mostly peaked between August and October 2026 and was falling:
8 of 10 were down over 3 months, several by 20% or more. The v2 score is the plain average of five ranks
(profit, growth, value, 12-1 month trend, few new shares). Its trend part stops a month before the ranking
date and is a single 12-month number, so a stock that rose hard a year ago and has been falling for three
months can still rank at the top. Low P/E on peak-cycle profits (refiners, fertilizer, oil) adds to this.

## The rule (v3 + guard)

At each month-end m, a ranked stock passes the guard when both hold, using month-end closes (dividend- and
split-adjusted, the same prices as the score):

1. **Above its 10-month average:** close(m) >= the average of the 10 month-end closes m-9 .. m
   (the monthly stand-in for a 200-day average).
2. **Not falling faster than the market:** its return from m-3 to m >= SPY's return from m-3 to m.

A stock with too little price history to check counts as failing. Stocks that pass keep their v2 score order;
stocks that fail move after them, also in score order. The v3 rules (worth $2B or more, at most 3 per
industry in the top 20) are then applied to that order, unchanged.

Holding rule, costs, months and periods are those of the cost test (quant/phase5_costs.py, quant/costs.py):
top 20, swap only when a stock leaves the top 40 ("buffer"), development 2016-12..2021-11, test
2021-12..2025-11, forward 2025-12 onward.

## Decision rule (buffer, after costs)

The guard replaces v3 only if all four hold:

1. It beats SPY in 2022-25 (test period).
2. It beats SPY in the forward period.
3. Its return per month in 2022-25 is at least v3's (it has to improve the list, not just keep up).
4. Its largest fall in 2022-25 is no more than 5 points deeper than v3's.

Reported for information only, never used to decide: the development period, the monthly holding rule, and
each half of the guard on its own (10-month average only; 3-month vs SPY only).

## Result (run 50450627934, 19 Dec 2026, 41 minutes)

**The pre-registered guard did not pass.** Buffer holding, after costs:

| | 2016-21 | 2022-25 | Forward (Dec 2025-Oct 2026) | Largest fall 2022-25 | Swaps a month |
|---|---|---|---|---|---|
| SPY | +127% | +52% | +8% | | |
| v3 (live) | +109% | +56% | +34% | -23% | 3.2 |
| Guard (both rules) | +124% | +60% | +37% | -24% | 7.1 |
| 10-month average only (information) | +125% | +72% | +38% | -21% | 4.5 |
| 3 months vs SPY only (information) | +103% | +58% | +36% | -27% | 6.9 |

Checks: beats SPY 2022-25 yes; beats SPY forward yes; return per month 2022-25 at least v3's **no**
(1.18% vs 1.18%, a hair lower); largest fall within 5 points yes. The guard moved about 9 of v3's top 20 out
each month and more than doubled trading.

The 10-month-average rule on its own did better than v3 in all three periods with buffer holding, and had the
smallest fall. It was not the pre-registered rule and was chosen after seeing these results, so it is a lead
to test on new months, not a proven improvement. With monthly holding it was weaker than v3 in 2022-25
(+51% vs +60%).

## Adopted, and the re-test (written 19 Dec 2026, before any new month is seen)

On 19 Dec 2026 the owner chose to use the 10-month-average rule on the live list now and re-test it on new
months. The live order is v2 score order, then companies under their 10-month average moved after the rest,
then the v3 rules (quant/ewom_live.py `listed_order`, quant/ranked_guard.py mode "average").

Re-test, fixed now: months from 2026-11 onward, which no run had seen when the rule was chosen (the run above
ended at 2026-10). Buffer holding, after costs, the same simulation as above. Once at least 4 new months exist
(month 2027-02's return is known in early March 2027), the rule holds if both are true over those months:

1. Its total return is at least v3's (the list without the rule).
2. Its total return beats SPY's.

If it fails, the live list goes back to v3. Four months is a small sample: a pass keeps the rule, it does not
prove it. The workflow `research-ranked-guard.yml` re-runs on the 6th of each month and prints the result as
`new_months` in the `GUARD_JSON` line of its log.
