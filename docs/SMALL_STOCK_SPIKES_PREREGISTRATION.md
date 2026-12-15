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

## Results (run 49486148454, 15 Dec 2026, 10 minutes) — verdict: FALLS BACK

6,492 symbols with bars (5,503 active, 1,041 delisted in Alpaca's list — likely incomplete), 1,224 requests.
Mean excess = event minus the same-day average of other small stocks. Costs averaged 0.8% round trip (model; real
spreads are likely wider).

| Period | Jumps | Days | Mean jump | Next day vs others | After costs | 5 days | 20 days | Down next day |
|---|---|---|---|---|---|---|---|---|
| 2016–2021 | 8,243 | 1,425 | +41% | −1.44% (t −4.6) | −2.21% (t −7.0) | −3.81% (t −7.4) | −5.52% (t −5.9) | 62% |
| **2022–2025** | 12,056 | 1,003 | +45% | **−1.79% (t −6.4)** | −2.59% (t −9.2) | −3.73% (t −6.4) | −8.67% (t −10.6) | 61% |
| **2026** | 3,793 | 239 | +48% | **−1.24% (t −1.9)** | −2.00% (t −3.0) | −5.45% (t −5.5) | −14.01% (t −10.4) | 60% |

Verdict rule: test-period next-day excess before costs < 0 with t ≤ −2 (−1.79%, t −6.4) and forward < 0 (−1.24%) →
**Falls back.**

Not part of the verdict:
- Bigger jumps fell back more. 2022–25 next day: +20–50% → −0.8%; +50–100% → −5.0%; +100%+ → −6.5%; 5 days: −2.2%, −6.9%, −14.3%.
- "Fell 30%+ over 20 days, then jumped" (the ESYN pattern) also fell back: −3.0% next day and −5.7% over 5 days in
  2022–25; −3.0% and −9.6% in 2026.
- Jumps from under $5: about flat the next day in 2022–25 (+0.2%, t 0.4) and 2026 (+0.2%), but still down after costs.
- Buying at the next open instead: 2022–25 −0.35% that day (t −1.6), 2026 +0.94% (t 2.3); 5 days later still
  −2.2% and −3.3%. Not tested as a rule.
- The largest "jumps" include likely data artifacts (e.g. a +3,661% day), so the 100%+ band is the least reliable;
  the 20–50% band, which holds most events, still falls back.

What changes: Movers adds a historical note to jumps of 20%+ in small or thinly traded stocks. No sell signal.
