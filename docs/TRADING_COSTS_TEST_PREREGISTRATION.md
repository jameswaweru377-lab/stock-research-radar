# Do the Ranked and Momentum edges survive trading costs? (pre-registration)

Written 11 Dec 2026 before running. Code: `quant/phase5_costs.py` (Ranked v2) and
`scripts/research-momentum-backtest.mjs --costs` (Momentum, 40% rule). Workflow `research-costs.yml`.
Rules, data and universe are exactly those of the live lists (`EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md`,
`MOMENTUM_MIN_GAIN_PREREGISTRATION.md`).

## Cost model (one way, per stock bought or sold)

Spread plus price impact, by the stock's average dollar volume over the last 20 trading days:

| Daily dollar volume | Cost each way |
|---|---|
| ≥ $100M | 0.05% |
| $20M – $100M | 0.15% |
| $5M – $20M | 0.30% |
| < $5M | 0.60% |

Plus **0.10% each way** for broker and currency fees (a Kenyan investor buying US shares). A full swap of one
holding therefore costs two one-way costs on its 5% weight. Equal weights are restored monthly at no extra
cost (small). SPY, the comparison, is charged 0.10% once at the start and held.

## Three ways to hold the top 20

1. **Monthly**: hold this month's top 20, swap every month.
2. **Monthly with a buffer**: keep a holding while it is still in the top 40; fill empty places with the
   best-ranked stocks not held. (Fewer swaps.)
3. **Quarterly**: swap only at the end of March, June, September and December.

## Periods

2017–2021 (development, reported; Ranked only — the Momentum price history starts in 2020), **2022–2025** (test) and **Dec 2025 – Oct 2026** (forward, unseen).

## Verdict per list (fixed in advance)

**Real edge after costs** if the *monthly with a buffer* portfolio, after costs, beats SPY on average per month
in **both** 2022–2025 and the forward months. Otherwise: no proven edge after costs, and the site says so.

Recommended way to follow a list = the way with the best net result in 2022–2025 among those that also beat SPY
after costs in the forward months (none if none).

Reported: gross and net returns, swaps per month, cost per month, totals, largest falls, intervals.
