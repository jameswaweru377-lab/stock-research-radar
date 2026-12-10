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
