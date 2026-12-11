# Momentum: should it switch off when the market is weak? (pre-registration)

Written 11 Dec 2026 before running. Code: `scripts/research-momentum-backtest.mjs --regime`, workflow
`research-momentum-switch.yml`. Everything else as in `TRADING_COSTS_TEST_PREREGISTRATION.md` (live 40% rule,
top 20 with the top-40 buffer, same costs).

## Rule tested

At each month-end: if the S&P 500 (SPY) closes **above its 200-day average**, hold the Momentum top 20 (buffer
rule). If **below**, sell them and either
- **hold SPY** instead ("switch to SPY"), or
- **hold cash** ("switch to cash").
Every switch pays the trading costs. Compared with **always** holding Momentum.

## Periods

2022–2025 (test) and Dec 2025 – Oct 2026 (forward, unseen).

## Decision (fixed in advance)

The switch "helps" only if *switch to SPY* has a **higher net return and a smaller largest fall** than *always
Momentum* in **both** periods. Then the Momentum page shows a clear warning whenever the S&P 500 is below its
200-day average. Otherwise no switch, and the page keeps its general warning.

Reported: both switch versions, months spent in Momentum, and how Momentum did vs SPY in up and down markets.

## Same rule for the Ranked list (added before either result was seen)

`python -m quant.phase5_costs --regime` applies the identical switch and decision rule to the Ranked v2 top 20
(top-40 buffer, same costs), periods 2017–21 (reported), 2022–25 and Dec 2025 – Oct 2026.

## Results (run once each, 11 Dec 2026)

**Momentum** (run 48766943271): switching to SPY when the S&P 500 was below its 200-day average gave +52% vs +49%
(always) in 2022–25 but −15% vs −13% in the forward months, with the same largest fall (−32%). Cash was worse.
→ **Does not help; no switch.** Momentum vs SPY: +0.31%/month in up markets, −0.21% in down markets.

**Ranked v2** (run 48767562313): switching hurt — 2022–25 +39% vs +69% (always), forward +24% vs +24%.
Ranked actually did **better** than SPY in weak markets (+1.15%/month, beat SPY in 65% of 20 such months)
than in strong ones (≈0). → **No switch.**
