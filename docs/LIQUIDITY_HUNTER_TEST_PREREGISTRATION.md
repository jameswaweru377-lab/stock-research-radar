# Liquidity Hunter BUY/SELL rule — does it work on US stocks? (pre-registration)

Written 11 Dec 2026 before running. Code: `scripts/research-momentum-backtest.mjs --hunter`, workflow
`research-liquidity-hunter.yml`.

## Rule (exactly the published Pine script, "Liquidity Hunter | Clean Signals", MPL 2.0, ReubenMiles)

Daily bars. Latest confirmed pivot low / high with 5 bars on each side. **BUY** on a closed bar whose low goes
below the pivot low and whose close is back above it; **SELL** the mirror for highs. The original fires on every
such bar; our chart shows one mark per pivot — both are reported, the original decides.

## Test

- Stocks: active + delisted US stocks (Alpaca), price ≥ $5, ≥ $10M traded a day (20-day average).
- Trade: enter at the next day's open, exit at the close 5, 10 or 20 trading days later.
- Compared with the average return of all eligible stocks entered on the same day (so the market's move cancels).
- Costs: 0.5% round trip.
- Periods: Jan 2022 – Nov 2025 (test) and Dec 2025 – Nov 2026 (forward).
- Uncertainty: block bootstrap over trading days (block 5, 5,000 draws).

## Decision (fixed in advance; 10-day horizon decides)

- BUY works if, after costs, BUY trades beat the average stock over 10 days in the test period with the 95%
  interval above zero (before costs), **and** still beat it after costs in the forward months.
- SELL works if SELL trades do worse than the average stock in the same way (interval below zero).
- Otherwise the chart keeps saying the marks are descriptions only, not trading signals.
