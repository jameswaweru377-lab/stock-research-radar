# Ranked list v3: larger, spread-out companies (pre-registration)

Written 18 Dec 2026 before running. Code: `quant/ranked_v3.py` (the rule) and `quant/phase7_ranked_v3.py`
(the test). Workflow `research-ranked-v3.yml`.

## Why

The owner found the Ranked list hard to use: in the 30 Nov 2026 ranking 12 of the top 20 were oil and gas
companies, and several were small. The score itself (v2, `EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md`) stays
exactly as it is. Only how the list is taken from the score changes.

## The two rules (v3)

1. **Bigger companies only**: a company is listed only if it is worth at least **$2 billion** at the month-end
   close (unadjusted close × latest SEC shares outstanding, the same figure the value part already uses).
2. **At most 3 from one industry in the top 20** (Fama-French 49 industries, as the score uses). A fourth or
   later company from that industry moves to just below the top 20, in score order.

## Test

Same data, months, cost model and ways to hold as `TRADING_COSTS_TEST_PREREGISTRATION.md`, with the frozen
v2 code. v2 and v3 are run side by side in one run. Main comparison: **top 20 with the buffer** (keep while in
the top 40), after costs. Periods: 2017–21 (reported), **2022–25** and **Dec 2025 – Oct 2026** (forward).

## Decision rule (fixed now)

v3 replaces v2 on the site only if, with the buffer and after costs:

1. v3 beats SPY on average in **2022–25** and in the **forward** months (the bar v2 passed), and
2. v3 gives up **at most 0.25% a month** against v2 in 2022–25, and
3. v3's largest fall in 2022–25 is **at most 5 points deeper** than v2's.

Otherwise the list keeps the v2 order, and the page says plainly what it ranks. Reported, not deciding: the
monthly way to hold, most companies from one industry and number of small companies in the top 20.

## Known limits

Same as the cost test: some delisted stocks are missing from Alpaca's list, dividends are not included, and
the forward period is short (11 months), so its result is wide.

## Result (run once, 18 Dec 2026, workflow run 50360781358, 33 minutes) — PASS

Top 20, after costs, vs SPY bought and held (same run for both lists):

| Way to hold | List | 2017–21 net / SPY | **2022–25 net / SPY** | **Dec 2025–Oct 2026 net / SPY** | Largest fall 2022–25 | Swaps a month (2022–25) |
|---|---|---|---|---|---|---|
| **Buffer** | v2 | +98% / +127% | +69% / +52% | +23% / +8% | −26% | 3.2 |
| **Buffer** | **v3** | +109% / +127% | **+56% / +52%** | **+34% / +8%** | **−23%** | 2.9 |
| Monthly | v2 | +110% / +127% | +49% / +52% | +25% / +8% | −23% | 6.6 |
| Monthly | v3 | +112% / +127% | +60% / +52% | +33% / +8% | −24% | 5.4 |

Decision checks (buffer): beats SPY 2022–25 (+0.21%/month, t 0.49) ✓; beats SPY forward (+2.01%/month, t 1.39) ✓;
gives up 0.18%/month vs v2 in 2022–25 (limit 0.25%) ✓; largest fall 3 points shallower ✓. **v3 replaces v2.**

Reported: v2's top 20 held on average 3.7 companies under $2B and up to 3.4 from one industry; v3 none under
$2B and at most 3. Neither edge is statistically sure, and both lists lagged SPY in 2017–21. The industry
rule uses Fama-French 49 industries, where pipelines count as utilities, so an oil-and-gas tilt can remain
across several industries.
