# Ranked list v2: an "investable" quality rank — pre-registration

Written 10 Dec 2026 before running. Code: `quant/phase4_test.py`, workflow `research-phase4-test.yml`.

## Why a v2

The v1 score (passed its test, see `EWOM_FULL_MARKET_TEST_PREREGISTRATION.md`) produced a top of the list that
an investor rightly rejected: it averaged only the parts a company happened to report, ranked everything only
against the same industry, and ignored whether the company makes money at all, whether it grows, what it costs
and what its share price is doing. v2 fixes this by design, from standard published research, and is tested anew.

## Rule

**Gate (must pass to be ranked):** positive net income over the last 12 months **and** positive operating
income over the last 12 months (both from SEC filings known at the date). Loss-makers are not ranked.

**Five parts, each a 0–1 rank:**

| Part | Measure | Ranked against | Better is |
|---|---|---|---|
| Profitability | operating profit / assets (12 months) | same industry | higher |
| Growth | revenue, last 12 months vs the 12 months a year earlier | same industry | higher |
| Value | earnings yield = net income / market value (the inverse of P/E) | same industry | higher (cheaper) |
| Price trend | share price return over 12 months, skipping the latest month | all ranked stocks | higher |
| Few new shares | change in shares outstanding over a year | same industry | lower |

Industry = Fama-French 49. When an industry has fewer than 5 ranked peers with a value, that part is ranked
against all ranked stocks instead. Market value uses the **unadjusted** share price at the month-end times the
latest reported shares outstanding, so later stock splits cannot leak in.

**Score = average of the parts. Profitability, Value and Price trend are required, and at least 4 of the 5.**
No part is skipped silently: a company missing a required part is not ranked.

## Data, universe, periods

Same as v1 (point-in-time SEC facts by acceptance date, listed + delisted universe, Alpaca SIP daily bars,
price ≥ $5, ≥ $5M a day; funds and ETFs excluded). Periods: development Dec 2016–Nov 2021, holdout Dec 2021–Nov
2025, **forward Dec 2025–Oct 2026** (never used by v1 or v2 design).

The 2022–2025 holdout was already used to judge v1, so it is not fully fresh for v2. That is why v2 must also
hold on the forward months.

## Pass test (all three must hold)

1. Holdout (48 months): mean monthly rank IC of the score vs next-month return among ranked stocks > 0, with
   Newey-West t ≥ 2.0.
2. Holdout: the top 10% of ranked stocks beat the average eligible stock (all eligible, including loss-makers
   and unranked) by more than 0 per month on average.
3. Forward (11 months): mean IC > 0 and the top 10% beat the average eligible stock on average.

PASS → v2 replaces v1 on the site (Ranked page and stock pages). FAIL → v1 stays, and the Ranked page says
plainly that its top is not a buy list.

Reported: top 20 vs average stock and vs SPY, each part's IC, coverage, yearly results.

## Result (run once, 10 Dec 2026, workflow run 48633295654, 43 minutes) — PASS

| | Development 2017–21 | Holdout 2022–25 | Forward Dec 2025–Oct 2026 |
|---|---|---|---|
| Ranked / eligible per month | 832 / 1,769 | 947 / 2,023 | 1,064 / 2,400 |
| IC (ranked stocks) | +0.004 (t 0.4) | **+0.024 (t 2.65)** | +0.010 (t 0.6) |
| Top 10% vs average stock, per month | +0.15% | **+0.75% (t 3.46)** | **+1.36% (t 1.70)** |
| Top 20 vs average stock, per month | +0.39% | +1.30% (t 3.24) | +1.42% (t 1.17) |
| Top 20 total / average stock / SPY | 142% / 91% / 127% | 75% / −2% / 52% | 20% / 4% / 8% |

All four checks hold. Development years were weak, as for v1. Parts: few new shares and value helped most in
holdout and forward; revenue growth did not help.

### Changes after the test (data quality only, before going live)
- Revenue also read from `RevenueFromContractWithCustomerIncludingAssessedTax` (refiners report revenue
  including excise taxes; their growth was missing).
- Earnings above half the market value (P/E under 2) is treated as missing value — in practice a wrong share
  count or a one-off gain (first live list showed SanDisk at P/E 0.7). Such a stock is not ranked and the stock
  page says why.
- Companies with several share classes (e.g. Cricut) have no cover-page share count in SEC's company data, so
  their value (P/E) part was missing and they were left unranked. They now use the latest weighted-average
  diluted share count, which covers all classes (checked against SEC for Cricut). The cover-page count is still
  used whenever it exists.
- Assets that Alpaca marks as not tradable are no longer linked to a company, so they cannot be ranked.
These do not change the rule; they will be judged with everything else on the forward months.
