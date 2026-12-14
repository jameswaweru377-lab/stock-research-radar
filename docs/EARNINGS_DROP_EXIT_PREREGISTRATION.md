# Pre-registration: sell a Ranked stock after bad results? (written before any run)

**Question.** The Ranked list (v2) is rebuilt once a month. If a company in the held top 20 reports results
during the month and the stock falls hard, is it better to sell right away (and hold cash until the next
monthly update) than to wait for the monthly update?

**Portfolio (unchanged from the trading-costs test).** Ranked v2 rebuilt point in time at every month-end
Dec 2016 – Oct 2026 with the frozen code (`quant/phase4_test.py`). Top 20, equal weight, followed the live way:
keep a holding while it stays in the top 40, refill from the top ("buffer"). Costs as in
`docs/TRADING_COSTS_TEST_PREREGISTRATION.md` (0.05–0.60% by liquidity + 0.10% broker/currency per side).

**Results event.** An SEC Form 8-K with Item 2.02 ("Results of Operations and Financial Condition") filed by the
company while it is held. Reaction day: the filing date when accepted before 16:00 New York time on a trading day,
otherwise the next trading day. Reaction = close of the reaction day ÷ close of the trading day before it − 1
(prices adjusted for splits and dividends).

**Rule tested (primary).** If the reaction is −10% or worse, sell at the reaction day's close, hold cash (0%) until
the next month-end, then follow the list normally (the stock can be bought again if the list still holds it,
paying the cost again). Only one decision per holding per month.

**Periods.** Development Dec 2016 – Nov 2021; test Dec 2021 – Nov 2025; forward Dec 2025 – latest month.

**Primary measure.** For each triggered sale: benefit = −(stock return from the sale close to the month-end close)
− the sale cost (the stock would otherwise have been held to month-end with no cost). Positive = selling helped.

**Pass bar (all three needed).**
1. Test period: mean benefit per sale > 0 with t ≥ 2.0 (sales treated as independent).
2. Forward period: mean benefit per sale > 0 (sign only; few events).
3. Test period: the whole portfolio after costs earns at least as much per month with the rule as without it.

If it passes, the rule becomes the official "sell on bad results" note on the Ranked page. If it fails, the
Ranked list stays monthly and only the warning flags are added.

**Also reported (not part of the verdict).** Same rule with −5% and −15%; selling at the next day's close
instead; parking the cash in SPY instead of cash; all results events (any reaction) split by reaction size;
number of events and sales per period; portfolio totals, largest fall, months beating SPY.

**Known limits, stated now.** Item 2.02 8-Ks are the formal record of a results release; a few companies file
them a day late, which makes the measured reaction day late too. SEC acceptance times are New York time.
Stocks that stop trading after a sale count from their last close.

## Results (run 49290907225, 14 Dec 2026, 28 minutes) — verdict: FAIL

Baseline matches the trading-costs test (test period +69% vs SPY +52%; forward +24% vs SPY +8%).
535 symbols ever in the top 40; 41,341 results 8-Ks found for 517 companies.

| Rule | Period | Sales | Mean benefit per sale | t | Sales that helped | Portfolio per month (base) |
|---|---|---|---|---|---|---|
| −10%, same-day close (primary) | 2017–21 | 26 | +1.72% | 0.88 | 69% | 1.29% (1.31%) |
| | **2022–25** | 15 | **−2.98%** | −1.06 | 33% | **1.33% (1.36%)** |
| | **forward** | 8 | **−1.04%** | −0.80 | 38% | 2.21% (2.09%) |
| −5% | 2022–25 / fwd | 51 / 20 | −0.69% / −0.82% | −0.51 / −0.72 | 43% / 35% | 1.24% / 1.71% |
| −15% | 2022–25 / fwd | 7 / 4 | +0.03% / −3.84% | 0.01 / −2.71 | 43% / 25% | 1.38% / 2.04% |
| −10%, next-day close | 2022–25 / fwd | 14 / 7 | −0.31% / +2.82% | −0.12 / 2.97 | 50% / 71% | 1.37% / 2.30% |
| −10%, park in SPY | 2022–25 / fwd | 15 / 8 | as primary | | | 1.33% / 2.17% |

Pass bar: test benefit t ≥ 2 — no; forward benefit > 0 — no; portfolio not worse in the test period — no.

What happened after a results day, all held stocks (mean return from the reaction-day close to month-end):
2022–25: fell 15%+ → −0.3% (7); fell 10–15% → +5.4% (8); fell 5–10% → −0.7% (34); 0 to −5% → +1.8% (96).
2017–21: fell 10–15% → −2.4% (19), fell 15%+ → −0.7% (7). Big drops kept falling a little in 2017–21, then
mostly bounced in 2022–25 and in the forward months.

Conclusion: selling a Ranked stock right after a bad results day did not help after costs; on average the
stock recovered part of the drop by the monthly update. The Ranked list stays monthly. Per this document,
results warnings (no sell signal) are added to the Ranked and stock pages instead.
