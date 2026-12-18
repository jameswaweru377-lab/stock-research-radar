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
