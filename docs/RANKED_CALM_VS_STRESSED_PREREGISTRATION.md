# Ranked in calm and stressed markets — pre-registration

**Question.** Does the Ranked top 10% beat the average stock in calm markets and in stressed markets, or only in one of them?

**Rule.** At each month-end, a month is **stressed** if SPY's 20-day realised volatility is above its median over 2016–2021 (median fixed now, from development data only), otherwise **calm**. For each group, report the Ranked top 10% minus the average stock next month.

**Pass bar (all needed).** The difference is above 0 in both groups in the test period, and above 0 in both in the forward months that exist. If it holds in only one group, the page says which and the site says Ranked is not used in the other.

**Cadence:** monthly, 9th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: not yet run.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.
