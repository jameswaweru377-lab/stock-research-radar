# Do the lists beat the S&P 500 on months nobody has seen? (pre-registration)

Drafted 19 Dec 2026. **Not approved and not run.** It takes effect, and is frozen, when the owner approves it
and it is merged before the first trading day of January 2027. Nothing in an earlier pre-registration or
result is changed.

## Why

- The same months from Dec 2025 decided at least seven choices, so they are no longer unseen.
- Earlier pass bars asked only for "beat SPY on average", which luck can clear.
- The $5 minimum was applied to prices adjusted after the fact in some tests, which uses the future.
- Input data was not kept, so an old result cannot be rechecked.

## The three lists

Each is the live rule as it stands on the approval date, top 20, with the buffer (keep while in the top 40):

1. **Ranked v3** (`RANKED_V3_PREREGISTRATION.md`)
2. **Momentum, 40% minimum** (`MOMENTUM_MIN_GAIN_PREREGISTRATION.md`)
3. **Strong and rising** (`STRONG_AND_RISING_PREREGISTRATION.md`; empty places held in SPY)

The commit that holds the rule code is written here at approval. A changed rule is a new list: its months
start again from zero, under a new document.

## One change from the earlier tests

The $5 minimum price and the $5 million minimum daily dollar volume are checked on **unadjusted** prices and
volume, as they were on the day. Gains and returns still use prices adjusted for splits and dividends.

## Months

Return months from **January 2027** onwards only. The January 2027 list is chosen on the last close of
December 2026.

## What is recorded each month

- The 20 names of each list, committed to this repository by the end of the month's first trading day. The
  commit time shows they were chosen before the result was known. A month recorded late is rebuilt with the
  same code and marked "recorded late"; the number of such months is shown with every verdict.
- After the month ends: each name's return, costs, the list's net return, SPY's return, and the SHA-256
  checksum of the input data file.
- The input data file itself is kept privately (not in this public repository).

## Cost and comparison

The cost model of `TRADING_COSTS_TEST_PREREGISTRATION.md`. Compared with SPY bought and held, 0.10% charged
once. A stock that stops trading is sold at its last price.

## Verdict (fixed now)

Measure: each month, list net return minus SPY. `t` = mean of those differences ÷ (their standard deviation ÷
√months).

Looked at twice only: after **24 months** (Jan 2027 – Dec 2028) and after **48 months** (to Dec 2030).

| Verdict | Needed |
|---|---|
| **Supported** | mean above 0, **t at least 2.9**, total net return above SPY's, and largest fall at most 10 points deeper than SPY's |
| **Behind SPY** | mean below 0 and t at most −2.9 |
| **Not yet known** (at 24) / **Not shown** (at 48) | anything else |

Before 24 months the site may show the running numbers, labelled "too early to judge", with no verdict word.

Why 2.9: three lists looked at twice is six chances to be lucky. 2.9 keeps the chance that any useless list is
ever called Supported at about 5% or less.

## What this cannot do

A small real edge will almost certainly end as "Not shown". Using the month-to-month spread seen in earlier
tests, Supported after 48 months needs roughly **1.3% a month** above SPY for Ranked v3 and **2.3% a month** for
Strong and rising; the earlier tests measured +0.21% and +0.55% in 2022–25.

## Not included

Rising steadily (its live version uses daily bars and has not been tested in this form) and the event tests.
