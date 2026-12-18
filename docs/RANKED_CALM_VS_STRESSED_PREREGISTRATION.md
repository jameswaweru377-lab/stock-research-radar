# Ranked in calm and stressed markets — pre-registration

**Question.** Does the Ranked top 10% beat the average stock in calm markets and in stressed markets, or only in one of them?

**Rule.** At each month-end, a month is **stressed** if SPY's 20-day realised volatility is above its median over 2016–2021 (median fixed now, from development data only), otherwise **calm**. For each group, report the Ranked top 10% minus the average stock next month.

**Pass bar (all needed).** The difference is above 0 in both groups in the test period, and above 0 in both in the forward months that exist. If it holds in only one group, the page says which and the site says Ranked is not used in the other.

**Cadence:** monthly, 9th.

## Rules of the test (frozen before the first run)
- Written 18 Dec 2026. **Status: scheduled, first run pending.** Nothing below may change after the first run; a changed rule is a new test with a new document.
- Periods: development 2016–2021 (reported only), test 2022–2025, forward 2026 onward (grows with every scheduled run).
- Data: US common stocks that existed at the time (delisted included), prices adjusted for splits and dividends, point-in-time only, same cost model as TRADING_COSTS_TEST_PREREGISTRATION.md.
- Verdict words: **supported** (pass bar met in test and forward), **not proven** (test passes, forward not yet sure), **no edge** (test fails), **worked the other way** (test t ≤ −2 and forward below zero).
- Re-runs only add newly arrived days or months. They never change the rule, the periods' start dates or the pass bar.

## Exact method (added 19 Dec 2026, before the first run)
- Uses the Ranked months of the other Ranked tests (development Dec 2016–Nov 2021, test Dec 2021–Nov 2025, forward Dec 2025 onward), not calendar years.
- Volatility = annualised standard deviation of SPY's last 20 daily log returns at each month-end. Median taken over development month-ends only.
- Top 10% and the average stock exactly as the Ranked quality test (docs/EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md); months with fewer than 30 ranked stocks are skipped.
- Supported needs both groups above 0 in the test and forward months, and forward t ≥ 2 in both groups with 24+ months each.
- Code: `quant/events.py` (calm_report) and `quant/phase8_events.py`.
