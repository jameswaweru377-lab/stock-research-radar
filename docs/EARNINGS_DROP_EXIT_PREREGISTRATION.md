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
