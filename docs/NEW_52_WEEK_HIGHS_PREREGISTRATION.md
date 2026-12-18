# New 52-week highs — pre-registration

**Question.** Do $2B+ stocks that close at a new 52-week high beat the average stock over the next 20 trading days?

**Rule.** Signal = first close at a 52-week high after at least 60 days without one. Buy at the next day's close, hold 20 trading days, compare with the average eligible $2B+ stock over the same days.

**Pass bar (all needed).** Test period: mean 20-day excess after costs above 0 with t ≥ 2.0. Forward: mean above 0. Because this overlaps with Momentum leaders, the result is also reported after removing stocks in that list.

**Cadence:** weekly, Sundays.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: not yet run.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.
