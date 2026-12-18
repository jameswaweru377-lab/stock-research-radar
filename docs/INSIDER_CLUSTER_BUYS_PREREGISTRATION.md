# Insider cluster buys — pre-registration

**Question.** When three or more different officers or directors of a company buy its shares on the open market within 30 days, does the stock beat the average stock over the next 60 trading days?

**Rule.** Signal day = the date the third purchase is filed (SEC Form 4, code P, not option exercises or gifts). Buy at the next day's close; compare with the average eligible stock over the same 60 trading days. Companies priced under $2 or trading under $1M a day are excluded. One signal per company per 90 days.

**Pass bar (all needed).** Test period: mean 60-day excess return after costs above 0 with t ≥ 2.0. Forward: mean above 0 (sign only until 30 signals exist).

**Data.** quant/historical_insider_evidence.py already collects the filings. **Cadence:** monthly, 7th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: not yet run.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.
