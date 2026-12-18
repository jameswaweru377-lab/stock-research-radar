# New 52-week highs — pre-registration

**Question.** Do $2B+ stocks that close at a new 52-week high beat the average stock over the next 20 trading days?

**Rule.** Signal = first close at a 52-week high after at least 60 days without one. Buy at the next day's close, hold 20 trading days, compare with the average eligible $2B+ stock over the same days.

**Pass bar (all needed).** Test period: mean 20-day excess after costs above 0 with t ≥ 2.0. Forward: mean above 0. 

**Cadence:** weekly, Sundays.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: scheduled, first run pending.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.

## Exact method (added 19 Dec 2026, before the first run)
- New high = close above every close of the previous 252 trading days (at least 200 of them traded). Signal only if no such high in the previous 60 trading days. $2B+ at the signal.
- Bought at the next day's close, held 20 trading days. Benchmark: the average $2B+ stock bought that day, held the same 20 days.
- Removed before the first run: the extra report without Momentum-list stocks. The Momentum list's history is built by a different program and is not available to this test; reporting it would mean rebuilding that list here, which is a different test.
- Code: `quant/events.py` (rules) and `quant/phase8_events.py` (data), unit-tested in `quant/test_events.py`.
- Returns are compared over the same trading days; a stock that stops trading keeps its last close. A round trip of the trading-costs test's costs is subtracted.
- **t** is taken from the monthly averages of the events (grouped by signal month, Newey-West), not from single events, because events in the same weeks overlap. "Mean" in the pass bar is that monthly mean. Fewer than 3 months gives no mean yet.
- An event counts only once its holding window has finished, so recent events join a later run.
- Market value = price at the latest month-end before the event's month × shares reported to the SEC at that month-end (fallback: the month-end before that while the newest is not built yet). Market values start Dec 2016, so the development period for $2B+ tests effectively starts in 2017.
- Card status: supported needs the pass bar plus forward t ≥ 2 with at least 30 events over 24 forward months (docs/CONTINUOUS_RESEARCH.md).
