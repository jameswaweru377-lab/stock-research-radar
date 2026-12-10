# Momentum leaders backtest, 2022–2025 (pre-registration)

Written 10 Dec 2026, before any result is seen. The rules being tested are the live ones in
`src/lib/market/momentum-leaders.ts` (`momentumMetrics`, `passesMomentum`, `scoreLeaders`) and
`src/lib/market/sec-quality.ts` (`buildQuality`). They were designed from published momentum
research, not fitted to this data. Nothing in those files is changed because of this test.

## Question

If, at the end of every month, you had taken the stocks the Momentum page would have shown,
would they have done better over the next month than an ordinary stock of the same kind?

## Data

- Alpaca consolidated SIP daily bars, split-adjusted, Nov 2020 – Dec 2025.
- Universe each month: every US common stock Alpaca lists as **active or inactive** (so stocks
  that were later delisted are included as far as Alpaca still has them; if the listings endpoint is
  closed to our data keys, today's Nasdaq Trader directory is used instead and the report says so), symbol and name filters as
  on the site, ETFs/funds removed by name, price ≥ $5 and average daily dollar volume over the last
  20 trading days ≥ $10M. (The live page uses one day's dollar volume; 20 days is steadier for a backtest.)
- Profit (point in time): SEC XBRL frames, using only quarters that ended ≥ 45 days before the
  month-end and annual figures only ≥ 90 days after the year ended. Tickers are matched with today's
  SEC ticker list, so renamed or delisted companies get "unknown" and are kept, as on the site.

## Portfolios, rebalanced at each month-end Dec 2021 … Nov 2025 (48 months)

| Name | Holdings |
|---|---|
| **Top 20 (primary)** | the 20 highest scores among stocks that pass, as shown first on the page |
| All leaders | every stock that passes |
| Top 20, no profit filter | same, ignoring SEC profit |
| Top 20, no one-day jumps | same as primary, but dropping stocks where one single day made more than 40% of the 12-month gain (log terms) |
| Universe | every eligible stock, equal weight (the "ordinary stock" benchmark) |
| SPY | S&P 500 ETF |

Equal weight. Return = close at next month-end / close at this month-end − 1. If a stock stops
trading during the month, its last available close is used. No costs, no dividends (both sides).

## Primary test (one test)

Mean monthly return of **Top 20 minus Universe** over the 48 months. 95% interval from a
moving-block bootstrap over months (block 3, 20,000 draws, seed 10122026).

- **PASS**: lower bound above 0 → the list picked better-than-ordinary stocks.
- **FAIL**: otherwise. The page then says plainly that the list is a description of past strength,
  not tested as a stock picker, and the score is not used to rank.

Reported, but not deciding: the other portfolios, 3-month returns, hit rate (months beating the
universe), worst month, largest fall from a peak, versus SPY, and each year separately.

## Honest limits, stated in advance

- 48 months is short; one bad regime can dominate.
- Some delisted stocks are missing from Alpaca's list, so results are likely a little flattering.
- Any later change to the rules counts as new development and needs a new, fresh test period.

## Result (run once, 10 Dec 2026, workflow run 48604175484)

Data: Alpaca listings 6,544 stocks (1,041 inactive/delisted), 4,072 ever liquid enough, SEC profit
point-in-time for 24 quarters. On average 1,954 eligible stocks and 234 passing leaders per month.

| Portfolio | Per month | Total, 48 months | vs universe per month (95%) | Months beating universe | Worst month | Largest fall |
|---|---|---|---|---|---|---|
| **Top 20 (primary)** | +1.47% | +82% | **+1.34% (+0.09% to +2.75%)** | 58% | −16.1% | −16.7% |
| All leaders | +0.69% | +31% | +0.55% (−0.21% to +1.26%) | 65% | −12.3% | −20.8% |
| Top 20, no profit filter | +1.91% | +123% | +1.78% (+0.43% to +3.24%) | 65% | −15.7% | −15.7% |
| Top 20, no one-day jumps | +1.62% | +94% | +1.49% (+0.19% to +2.96%) | 60% | −17.5% | −18.9% |
| Universe (equal weight) | +0.13% | −1% | — | — | −10.7% | −28.7% |
| SPY | +0.86% | +44% | +0.73% | 65% | −9.6% | −24.8% |

By year (rebalanced Dec of the year before): 2022 Top 20 +5.5% vs universe −7.1% vs SPY −9.7%;
2023 +18.4% vs +0.2% vs +18.8%; 2024 +43.2% vs +13.7% vs +24.6%; 2025 (11 months) +17.6% vs +2.1% vs +13.3%.
The very first month (Jan 2022) was −13.3%.

**Verdict: PASS** (lower bound +0.09% > 0), but only just. The ranking adds value (Top 20 ≫ all
leaders). Secondary, not decided by this test: leaving out loss-makers did not improve returns in
this period; leaving out one-day jumps was slightly better. Any change made because of these
secondary numbers is new development and needs a fresh test period (2026 onward, forward).
