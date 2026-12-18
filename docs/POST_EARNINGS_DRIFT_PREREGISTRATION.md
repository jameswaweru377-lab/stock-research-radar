# After a big good results day — pre-registration

**Question.** After a $2B+ company jumps 10% or more on the day it reports results, does it keep beating SPY over the next 20 trading days?

**Rule.** Results day from SEC 8-K item 2.02 (same event list as EARNINGS_DROP_EXIT_PREREGISTRATION.md). Reaction = close of the reaction day divided by the previous close, minus 1. If ≥ +10%, buy at that close, hold 20 trading days, compare with SPY over the same days. Market value ≥ $2B at the time.

**Pass bar (all needed).** Test period: mean 20-day excess return after costs above 0 with t ≥ 2.0. Forward: mean above 0.

**Cadence:** monthly, 8th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: first run done 18 Dec 2026 — no edge (pass bar not met; test t −0.74, forward t −1.08, monthly mean vs SPY −0.39% and −1.11%).** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.

## Exact method (added 19 Dec 2026, before the first run)
- Results day = reaction day of an 8-K Item 2.02 (accepted before 16:00 New York → that day, otherwise the next trading day), as in quant/earnings_exit.reaction_day. Reaction vs the previous close (looking back up to 5 trading days for a gap). One event per symbol per reaction day.
- Bought at the reaction day's close, held 20 trading days, against SPY over the same days.
- Periods by reaction day: development 2016–2021, test 2022–2025, forward 2026 onward.
- Code: `quant/events.py` (rules) and `quant/phase8_events.py` (data), unit-tested in `quant/test_events.py`.
- Returns are compared over the same trading days; a stock that stops trading keeps its last close. A round trip of the trading-costs test's costs is subtracted.
- **t** is taken from the monthly averages of the events (grouped by signal month, Newey-West), not from single events, because events in the same weeks overlap. "Mean" in the pass bar is that monthly mean. Fewer than 3 months gives no mean yet.
- An event counts only once its holding window has finished, so recent events join a later run.
- Market value = price at the latest month-end before the event's month × shares reported to the SEC at that month-end (fallback: the month-end before that while the newest is not built yet). Market values start Dec 2016, so the development period for $2B+ tests effectively starts in 2017.
- Card status: supported needs the pass bar plus forward t ≥ 2 with at least 30 events over 24 forward months (docs/CONTINUOUS_RESEARCH.md).
