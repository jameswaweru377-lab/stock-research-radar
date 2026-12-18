# After a big good results day — pre-registration

**Question.** After a $2B+ company jumps 10% or more on the day it reports results, does it keep beating SPY over the next 20 trading days?

**Rule.** Results day from SEC 8-K item 2.02 (same event list as EARNINGS_DROP_EXIT_PREREGISTRATION.md). Reaction = close of the reaction day divided by the previous close, minus 1. If ≥ +10%, buy at that close, hold 20 trading days, compare with SPY over the same days. Market value ≥ $2B at the time.

**Pass bar (all needed).** Test period: mean 20-day excess return after costs above 0 with t ≥ 2.0. Forward: mean above 0.

**Cadence:** monthly, 8th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: not yet run.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.
