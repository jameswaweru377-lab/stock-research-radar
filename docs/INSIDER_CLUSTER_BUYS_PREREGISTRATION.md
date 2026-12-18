# Insider cluster buys — pre-registration

**Question.** When three or more different officers or directors of a company buy its shares on the open market within 30 days, does the stock beat the average stock over the next 60 trading days?

**Rule.** Signal day = the date the third purchase is filed (SEC Form 4, code P, not option exercises or gifts). Buy at the next day's close; compare with the average eligible stock over the same 60 trading days. Companies priced under $2 or trading under $1M a day are excluded. One signal per company per 90 days.

**Pass bar (all needed).** Test period: mean 60-day excess return after costs above 0 with t ≥ 2.0. Forward: mean above 0 (sign only until 30 signals exist).

**Data.** quant/historical_insider_evidence.py already collects the filings. **Cadence:** monthly, 7th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: scheduled, first run pending.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.

## Exact method (added 19 Dec 2026, before the first run)
- Data: SEC Insider Transactions Data Sets, every quarter from 2016 Q1 (posted a few weeks after each quarter ends, so the forward period lags). Only original Form 4s; owners marked Director or Officer; non-derivative rows with code P and acquired.
- Signal: on a filing date, the company has 3 or more different such insiders whose purchase is already filed and dated within the 30 calendar days up to that date. Bought at the close of the next trading day; the company's most traded listed symbol. Benchmark: the average stock priced $2+ with $1M+ average daily dollar volume, bought the same day, held the same 60 trading days.
- Periods by signal date: development 2016–2021, test 2022–2025, forward 2026 onward.
- Code: `quant/events.py` (rules) and `quant/phase8_events.py` (data), unit-tested in `quant/test_events.py`.
- Returns are compared over the same trading days; a stock that stops trading keeps its last close. A round trip of the trading-costs test's costs is subtracted.
- **t** is taken from the monthly averages of the events (grouped by signal month, Newey-West), not from single events, because events in the same weeks overlap. "Mean" in the pass bar is that monthly mean. Fewer than 3 months gives no mean yet.
- An event counts only once its holding window has finished, so recent events join a later run.
- Market value = price at the latest month-end before the event's month × shares reported to the SEC at that month-end (fallback: the month-end before that while the newest is not built yet). Market values start Dec 2016, so the development period for $2B+ tests effectively starts in 2017.
- Card status: supported needs the pass bar plus forward t ≥ 2 with at least 30 events over 24 forward months (docs/CONTINUOUS_RESEARCH.md).
