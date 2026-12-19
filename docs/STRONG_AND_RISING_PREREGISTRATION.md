# "Strong and rising" list (pre-registration)

Written 19 Dec 2026 before running. Code: `quant/strong_rising.py` (the rule) and `quant/phase9_strong_rising.py`
(the test). Workflow `research-strong-rising.yml`.

## Why

The owner wants a list of companies that are doing well on every timeframe (the last month, 3, 6 and 12 months)
and whose business is growing too: rising revenue and rising profit. The Ranked list is a value screen and
Rising steadily checks price only, so neither is this.

## The rule (checked at each month-end, month-end closes adjusted for splits and dividends)

A stock is on the list when all of these hold:

1. **Rising on every timeframe:** up over the last 1 month (> 0%), 3 months (> 0%), 6 months (at least +10%)
   and 12 months (at least +25%).
2. **Above its long average:** month-end close above the average of the last 10 month-end closes (the monthly
   stand-in for the 200-day average that the repo already uses).
3. **Near its high:** within 15% of the highest month-end close of the last 12 months.
4. **Growing business:** profitable over the last four quarters (net income > 0), revenue up at least 10% on
   the same four quarters a year earlier, and net income higher than a year earlier. Point-in-time SEC facts,
   the same ones the Ranked test uses. Missing figures mean the stock is not listed.
5. **Tradable:** price at least $5, average daily dollar volume (20 days) at least $5 million, market value at
   least $300 million, still trading in the last part of the month.

**Order:** average of five ranks among the stocks that pass: 3-month, 6-month and 12-month gain, revenue growth
and net income growth. Best first.

**Tiny fast risers** (pass rules 1 to 4 but cost under $5 or are worth under $300 million) form a separate
watch list. They are never mixed into the main list and are reported only, not used to decide.

## Test

Same data, months, cost model and ways to hold as `TRADING_COSTS_TEST_PREREGISTRATION.md` and the Ranked v3
test: active and delisted stocks from Alpaca, equal weight, top 20, next-month return, costs on every stock
bought or sold. Main way to hold: **top 20 with the buffer** (keep while in the top 40 of the list). When fewer
than 20 stocks pass, the empty places are held in SPY (with SPY's trading cost), so no month is skipped.
Periods: 2017–21 (reported), **2022–25** and **Dec 2025 – latest complete month** (forward).

Compared, in the same run: SPY bought and held, Ranked v3 (top 20, buffer) and **Rising steadily (monthly
approximation)**. The live Rising steadily list uses daily bars; this test only has month-end closes, so it is
rebuilt as: price at least $5, dollar volume at least $10 million, not loss-making, 12-1 month gain ≥ 40%, 6-month gain > 0, 3-month gain > −5%, above the 10-month
average, within 20% of the 12-month high, at least 7 of 12 months up; ordered by 35% gain-over-volatility,
25% 6-month gain, 25% months up and 15% closeness to the high. It is a stand-in, not the live list. It gets the
same SPY filling when fewer than 20 pass.

## Decision rule (fixed now)

The list goes on the site only if, with the buffer and after costs:

1. it beats SPY on average in **2022–25** and in the **forward** months, and
2. it beats Rising steadily (monthly approximation) on average in **2022–25** and in the **forward** months, and
3. its largest fall in 2022–25 is at most **10 points deeper** than SPY's over the same months.

Otherwise it does not go live, and the result is reported as it is. Reported, not deciding: 2017–21, the monthly
way to hold, the average number of stocks that pass, months with fewer than 20, comparison with Ranked v3, and the
tiny watch list's average count and average next-month return.

## Known limits

Some delisted stocks are missing from Alpaca's list, dividends are in the adjusted prices but not paid separately,
the forward period is short (11 months) so its result is wide, and the 52-week high and 200-day average are
read from month-end closes, which is coarser than the site's daily figures.

## Result (run once, 19 Dec 2026, workflow run 50463561550, 27 minutes) — PASS by the rule, with warnings

Top 20, after costs, vs SPY bought and held (same run for every list):

| Way to hold | List | 2017–21 net / SPY | **2022–25 net / SPY** | **Dec 2025–Oct 2026 net / SPY** | Largest fall 2022–25 / forward | Swaps a month |
|---|---|---|---|---|---|---|
| **Buffer** | **Strong and rising** | +80% / +131% | **+81% / +52%** | **+6% / +8%** | −24% / −33% | 10–11 |
| Buffer | Rising steadily (monthly stand-in) | +70% / +131% | +78% / +52% | 0% / +8% | −20% / −33% | 6–8 |
| Buffer | Ranked v3 | +109% / +127% | +56% / +52% | +34% / +8% | −23% / −9% | 3 |
| Monthly | Strong and rising | +90% / +131% | +93% / +52% | +13% / +8% | −25% / −33% | 12 |

Decision checks (buffer): beats SPY on average 2022–25 (+0.55%/month, t 0.69) ✓; beats SPY on average in the forward
months (+0.60%/month, t 0.20) ✓; beats the Rising steadily stand-in in both (+1.53% vs +1.50% and +1.40% vs +0.83% a
month) ✓; largest fall 2022–25 −24% vs SPY −24% (limit −34%) ✓. **The rule is met.**

Warnings, reported as they are: in the forward months the list's monthly average beat SPY but its total did not
(+6% vs +8%), because it fell 33% at one point while SPY fell 6%. It lagged SPY badly in 2017–21. Neither edge is
statistically sure. It trades about half the list every month. On average 69 stocks passed in 2022–25 (4 months
under 20) and 87 in the forward months. The tiny fast risers watch list (about 8 names a month) lost money before
costs in 2022–25 (−16%) and in the forward months (−19%); 9–14% of its names fell 20% or more the next month.
Ranked v3 did better and fell far less in the forward months.
