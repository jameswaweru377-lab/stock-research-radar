# Lifecycle phase, version lifecycle-v1

Committed before any label, distribution or return was looked at. The rules below are frozen for
`lifecycle-v1`; any change ships as a new version with its own pre-registration. Code:
`src/lib/sec/lifecycle-phase.ts` (rules), `src/lib/studio/lifecycle-shadow.ts` (shadow score).
Framework: the five-phase corporate life cycle (startup, hyper growth, operating leverage, capital
return, decline) as described by Aswath Damodaran and stocksimplifier.com. Thresholds are this
project's own choices, set from that framework and not tuned on returns.

The label is research context, not advice. Until the forward test passes and the owner approves,
it is display only and the live research priority does not read it.

## Inputs

Company totals in USD from annual reports (10-K, 20-F, 40-F; an amendment replaces the original).
Never per-share figures or share counts, so stock splits cannot change a label.

| Symbol | Meaning | Stock pages (Company Facts) | Screener (XBRL frames) |
| --- | --- | --- | --- |
| R | Revenue | `Revenues`, ASC 606 tag, `SalesRevenueNet` | `Revenues`, then ASC 606 tag |
| OI | Operating income | `OperatingIncomeLoss` | same |
| OCF | Operating cash flow | `NetCashProvidedByUsedInOperatingActivities` | same |
| Capex | Capital spending | `PaymentsToAcquirePropertyPlantAndEquipment` | same |
| Div | Cash dividends | `PaymentsOfDividendsCommonStock`, then `PaymentsOfDividends` | same |
| Buyback | Share repurchases | `PaymentsForRepurchaseOfCommonStock` | same |
| Acq | Acquisitions | `PaymentsToAcquireBusinessesNetOfCashAcquired` | same |

A missing figure is unknown, never zero. One exception: dividends, buybacks or acquisitions that the
company never reports are counted as zero (stock pages: no fact at all in its history; screener: no
value in any of the three calendar years). Reported in some years but not others, the item stays
unknown. Non-USD reporters have no USD facts and so come out Unclear.

## Periods

Year t is the latest annual report that ended and was filed on or before the as-of date, covering
330 to 400 days, and ending within 500 days of the as-of date. t-1, t-2, t-3 are the annual periods
before it, each ending 335 to 395 days before the next. A gap ends the chain. The screener uses
SEC calendar-year frames (CY t, CY t-1, …), consecutive by construction; a year with neither revenue
nor operating income ends the chain there.

## Formulas

Computed values are rounded to 1e-6 before any comparison, so a value exactly on a threshold counts.

- g = (R_t / R_t-k)^(1/k) − 1, k = 3 with four years, k = 2 with three (needs both revenues > 0)
- g1 = R_t / R_t-1 − 1
- m_y = OI_y / R_y (R_y > 0)
- M = median(m_t, m_t-1, m_t-2)
- ΔM = ½(m_t + m_t-1) − ½(m_t-2 + m_t-3) with four years; m_t − m_t-2 with three (percentage points)
- C = Σ(Div + Buyback) / Σ OCF over t, t-1, t-2 (needs Σ OCF > 0)
- FCF_y = OCF_y − Capex_y

## Rules, first match wins

0. **Not labelled:** SIC 6000–6799 (banks, insurers, REITs, funds), or SEC entity type not "operating".
1. **Startup:** OI_t < 0 and FCF_t < 0, and either R_t < US$50M or no revenue reported in any year. Needs only year t.
2. Fewer than three years: **Unclear** ("too little history"). Revenue base missing, zero or negative: **Unclear**.
3. **Hyper growth:** g ≥ 20% and g1 ≥ 15%.
4. **Decline:** g ≤ −10%, or g ≤ −3% with ΔM ≤ −2 points or M < 0.
5. **Operating leverage:** g ≥ 5%, ΔM ≥ +2 points and m_t > 0.
6. **Capital return:** −3% < g < 10%, M ≥ 10%, FCF > 0 in at least 2 of the latest 3 years, and C ≥ 40%.
7. **Unclear:** anything else, with the measured values named.

## Confidence, flags and movement

High confidence needs four years and no flag; otherwise "early read". Flags never change the label:

- One-off suspected: the operating margin moved 15 points or more between two consecutive years.
- Growth may be acquired (four years only): Acq over t..t-2 ≥ 50% of R_t − R_t-3.
- Revenue line changed: the revenue tag differs between two years and revenue jumped over 50%.

The same rules run on the chain starting at t-1. If both are labelled and differ, the page says
"moved from X"; a move earlier in the order startup → hyper growth → operating leverage → capital
return → decline is "moved back". No smoothing.

## Shadow score (lifecycle-v1-shadow)

Computed only for companies the live Durable model scored, from the live model's own components
(health, growth, valuation, trend, risk, each 0–100, after peer valuation). Trend 10% and
volatility 15% are unchanged.

| Phase | Health | Growth | Valuation | Change inside a component |
| --- | --- | --- | --- | --- |
| Startup | – | – | – | No score |
| Hyper growth | 20% | 35% | 20% | Valuation = P/S bucket (≤3: 100, ≤8: 65, else 30) when market cap / revenue exists; health = ½ health + ½ min(100, runway months / 36 × 100) when a cash runway exists |
| Operating leverage | 25% | 25% | 25% | Health = ¾ health + ¼ clamp(50 + 5 × ΔM) |
| Capital return | 35% | 15% | 25% | Valuation = average of valuation and shareholder-yield bucket ((Div + Buyback)_t / market cap: ≥6%: 100, ≥3%: 65, else 30) |
| Decline | 35% | 10% | 30% | Valuation = FCF-yield bucket (≥8%: 100, ≥4%: 65, else 30); health = 0.7 health + 0.3 clamp(100 − 2 × debt/assets) |
| Unclear, Not labelled, no phase | 30% | 25% | 20% | None (same as Durable v2.1/v2.2) |

Market cap here is the latest price × reported common shares outstanding (`marketCapEstimate`).
Each daily score archive also writes `research/score-archive/lifecycle-v1-shadow/<session>.json`.

## Yardsticks (display)

Under the phase chart, the stock page shows the measures that suit the phase, from SEC facts and the
latest completed-session close. Market value = that close × the latest reported common shares
outstanding (within 180 days). Annual figures are from year t. A measure that cannot be computed shows
"Unavailable" with the reason; a non-positive base is "not meaningful", never zero. Display only.

| Phase | Measures |
| --- | --- |
| Startup | Cash runway (cash ÷ monthly operating cash burn), price to sales (rough guide) |
| Hyper growth | Price to sales, revenue growth a year |
| Operating leverage | Price to earnings, price to operating income |
| Capital return | Price to earnings, free cash flow yield, shareholder yield (dividends + buybacks ÷ market value) |
| Decline | Free cash flow yield, price to book |

## Bias check

- **Look-ahead:** live labels use only facts filed by the as-of date. Any historical check must use
  filings accepted before the test date (`historical_sec_filings.available_at`), as filed then.
- **Survivorship:** a historical universe must include companies that later delisted, or say it does not.
- **Snooping:** thresholds are fixed above and were not fitted to returns.
- **Coverage:** the history archive (`drizzle/0013`) has no dividends, buybacks or `Revenues` tag, so
  capital return cannot be labelled historically; any historical check covers the other phases only.
- **Restatements:** the live label uses the latest amended value; history uses the as-filed value.

## Label sanity check (no returns)

After release, record the share of each phase and of Unclear across the screener, and how many labels
differ from the label one year earlier (the "moved from" check). Limits: Unclear under 40% of companies with
four years of figures, and under 25% of labels changing a year. Missing either limit means a new
version of these rules before any return test.

## Phase history (display)

The stock page shows where the company sat at each of its last four fiscal year ends. Each year is
classified with `lifecyclePhaseHistory` from the raw Company Facts, keeping only facts filed by
`year end + 125 days` (`HISTORY_FILING_WINDOW_DAYS`), so later restatements and later years never
leak in. A year whose annual report was not filed in that window is shown as unclear with that reason.
Display only: it does not feed the live score or the shadow archive.

## Phase change alerts

Each weekly SEC frames refresh compares every company's phase with last week's file and saves the
moves to `fundamentals/phase-changes-v1.json` (served at `/phase-changes` by the listings worker).
Rows the data check holds back are skipped on either side. The alert cron sends a watchlist alert
for each move within 8 days of the refresh, moves into decline first, at most five a run, once per
move (dedupe key `phase:SYMBOL:from:to:date`). Banks and insurers are skipped by industry code.
It can be turned off with "Watchlist lifecycle phase changes" in notification settings.
