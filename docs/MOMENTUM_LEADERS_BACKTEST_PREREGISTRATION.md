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
