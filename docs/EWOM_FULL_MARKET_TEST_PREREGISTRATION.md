# EWOM full-market test (Phase 3) — pre-registration

Written 10 Dec 2026, before any full-market result exists. Code: `quant/phase3_test.py`, run by the
manual workflow `research-phase3-test.yml`. Builds on Phase 1 (`quant/point_in_time.py`, facts dated by
SEC acceptance time), Phase 2 (`quant/industry.py`, Fama-French 49 industries and industry momentum) and
Phase 3 step 1 (`quant/phase3_universe.py`, listed + delisted universe).

## Question

Do stocks that rank well within their own industry on published, well-known accounting signals earn
more over the next month than stocks that rank badly — on US data, point in time, including delisted
companies?

## Signals and expected direction (fixed in advance from published research)

| Signal (Phase 1 feature) | Direction | Source idea |
|---|---|---|
| Gross profit / assets | higher is better | Novy-Marx 2013 |
| Operating profit / assets | higher is better | Fama-French 2015 (RMW) |
| Accruals (net income − operating cash flow) / assets | lower is better | Sloan 1996 |
| Asset growth (1 year) | lower is better | Cooper, Gulen, Schill 2008 |
| Share growth (1 year) | lower is better | Pontiff, Woodgate 2008 |
| Interest expense / operating profit | lower is better | distress / financial constraint |
| Industry momentum (12-1, French data, 2-month publication lag) | higher is better | Moskowitz, Grinblatt 1999 |
| Leverage (liabilities / assets) | reported only, no direction, not in the score | mixed evidence |

Each signal is turned into a 0–1 rank **within its Fama-French 49 industry** (at least 5 peers with a
value), flipped where "lower is better". **Score = average of the available flipped ranks**, needing at least
3 of the 7. Equal weights, no fitting: this is the "literature prior" score.

## Data and universe

- Companies: SEC bulk submissions (every 10-K/10-Q/20-F/40-F filer), linked to Alpaca symbols — active by
  ticker, delisted by unique company name (Phase 3 step 1).
- Facts: SEC bulk companyfacts. A fact is usable from the first weekday after its filing was accepted;
  restatements only from the amending filing's acceptance (Phase 1 rules). For speed, features are computed
  at each filing date and carried to later month-ends; they are dropped when the newest balance sheet is
  more than 460 days old (same staleness rule as Phase 1).
- Prices: Alpaca consolidated (SIP) daily bars, adjusted for splits **and dividends**, Jan 2016 – Dec 2025.
  A delisted symbol's prices are only used between the company's first and last SEC report (+1 year), so a
  ticker later reused by another company is not mixed in.
- Eligible at a month-end: price ≥ $5 and average daily dollar volume over the last 20 trading days ≥ $5M,
  an industry, and a score.
- Return: next month-end close / this month-end close − 1. If trading stops during the month, the last
  close is used (so missing delisting losses make results slightly flattering — stated as a limit).

## Periods

- Development: month-ends Dec 2016 – Nov 2021 (returns 2017–2021). Used only for the secondary fitted model.
- **Holdout: month-ends Dec 2021 – Nov 2025 (returns 2022–2025, 48 months). Decides the verdict.**

## Primary test (one)

Monthly Spearman rank correlation (IC) between the score and next-month return across eligible stocks,
averaged over the 48 holdout months, with a Newey-West standard error.

- **PASS** if the mean IC is positive with t ≥ 2.0.
- **FAIL** otherwise. The site keeps calling its scores "Evidence: Exploratory".

Reported, not deciding: top-10% minus bottom-10% equal-weight monthly return; each signal's IC and t in
development and holdout; a ridge-weighted score fitted on development only and scored on holdout;
coverage counts each month.

## Limits stated in advance

- SIC (industry) is each company's current code, not the code at each date.
- Delisted companies are linked by unique name only; unmatched ones are missing.
- No trading costs. Monthly rebalancing of the extremes would cost real money.
- One holdout period of 4 years; results can be specific to it.
- Even a PASS only moves the score to "supported by our data"; going live needs a further forward check.

## Result (run once, 10 Dec 2026, workflow run 48615926106, 17.5 minutes)

Coverage: 46,430 SEC filers; 8,654 linked to an Alpaca symbol with an industry (5,834 active, ~2,900 delisted);
5,764 had prices since 2016; 5,000 had point-in-time features. On average 1,635 (development) and 1,960 (holdout)
eligible stocks per month.

| | Development 2017–2021 (60 months) | **Holdout 2022–2025 (48 months)** |
|---|---|---|
| **Score IC (primary)** | +0.019 (t 1.57) | **+0.035 (t 3.14), positive in 71% of months** |
| Top 10% minus bottom 10%, per month | +0.15% (t 0.28) | +0.99% (t 1.73) |
| Gross profitability | +0.021 (t 2.07) | +0.029 (t 3.59) |
| Operating profitability | +0.027 (t 1.94) | +0.064 (t 5.83) |
| Low accruals | +0.009 (t 1.54) | −0.017 (t −2.82) — wrong way |
| Low asset growth | −0.007 (t −0.62) | +0.002 (t 0.14) |
| Low share growth | +0.015 (t 1.13) | +0.032 (t 3.35) |
| Low interest burden | +0.002 (t 0.22) | +0.007 (t 0.75) |
| Industry momentum | +0.004 (t 0.31) | +0.011 (t 0.77) |
| Leverage (reported only, higher) | +0.019 (t 2.47) | +0.023 (t 4.29) |

Secondary: weights fitted on development only (ridge) scored on holdout: IC +0.052 (t 5.32). Largest
weights: operating profitability, share growth, gross profitability, accruals.

**Verdict: PASS** (holdout IC positive, t 3.14 ≥ 2.0). Honest reading: the score ranks stocks better than
chance, mainly through profitability and low share issuance; the gap between the very top and very bottom
10% (about 1% a month) is not yet statistically sure, development years were weak, accruals worked the wrong
way in 2022–2025 and asset growth, interest burden and industry momentum added nothing. Next: a forward
check from 2026 on months this test never saw, before the score drives anything on the site.
