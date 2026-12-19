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
