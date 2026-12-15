# Pre-registration: do small stocks that jump 20%+ in a day keep rising? (written before any run)

**Why.** The Movers page shows stocks like ESYN after a one-day jump. Before treating such a jump as an
opportunity, test what usually happens next.

**Stocks.** US-listed common stocks on NYSE, Nasdaq, NYSE American, NYSE Arca and Cboe BZX, **active and delisted**
(Alpaca asset list), excluding funds, warrants, rights, units, notes and preferreds (same filters as the momentum
tests). Daily SIP bars adjusted for splits and dividends, Jan 2016 – the latest full day.

**A jump (event).** Day t with:
- close(t) ÷ close(t−1) − 1 ≥ **+20%**;
- close(t−1) ≥ **$1**;
- traded value on day t (close × volume) ≥ **$1 million**;
- **small or thinly traded:** average traded value over the 20 trading days before t < **$25 million**;
- at least 21 earlier bars, and the bar before t no more than 5 calendar days earlier (guards against a reused
  ticker or a long halt joining two unrelated price series).

**What happens next.** Bought at the jump day's close: return to the close 1, 5 and 20 trading days later.
Also bought at the next day's open: return to that day's close and to the 5th day's close.
A next bar more than 5 calendar days away counts as missing (reported; often a delisting or halt).

**Compared with.** The average return over the same days of all other small or thinly traded stocks that meet the
same price and history rules but did not jump ("baseline"). Excess = event return − baseline for that day.

**Costs.** Round trip = 2 × the one-way cost from the trading-costs test by the jump day's traded value
(0.05% / 0.15% / 0.30% / 0.60% for ≥ $100M / ≥ $20M / ≥ $5M / below) + 0.10% broker/currency per side.
Spreads in jumping small stocks are often wider, so real costs are likely higher than this.

**Statistics.** Events on the same day are averaged first (one number per day), then the mean over days with a
Newey-West t-statistic, so a busy day does not count many times.

**Periods.** Development 2016–2021; test 2022–2025; forward 2026 to the latest full day.

**Verdicts (decided now).**
- **"Keeps rising"** if in the test period the next-day excess after costs is > 0 with t ≥ 2, and it is > 0 in the
  forward period. Then the Movers page may describe such jumps as historically continuing.
- **"Falls back"** if in the test period the next-day excess before costs is < 0 with t ≤ −2, and < 0 in the forward
  period. Then the Movers page adds a historical note to jumps of 20%+ in small stocks.
- Otherwise **"No reliable pattern"**: Movers stays a watch list with its warnings.

**Also reported (not part of the verdict).** 5- and 20-day results; buying at the next open; jump size bands
(20–50%, 50–100%, 100%+); jumps after a fall of 30%+ over the prior 20 days (the "fell, then jumped" pattern);
price under $5 vs $5+; share of jumps followed by a down day; events missing a next bar.

**Known limits.** Alpaca's list of delisted stocks may be incomplete, and a reused ticker can still join two series
despite the gap rule. Halts within the day are not visible in daily bars. Daily bars cannot show what price
was actually available at the close of a halted or fast-moving day.
