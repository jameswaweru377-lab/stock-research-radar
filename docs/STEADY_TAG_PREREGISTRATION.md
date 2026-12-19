# Steady tag: pre-registration

Written 19 Dec 2026, before any run. The rules, the size lines and the pass test below are fixed; the result is
appended after the run.

## Why

The owner asked for a tag on the Ranked list for big, calm companies: ones that rarely fall below their average
and don't give nasty surprises. The tag does not change the order of the list; it describes companies.

## The rule

At each month-end m, using month-end closes (dividend- and split-adjusted, the same prices as the score), a
ranked company is **Steady** when all three hold:

1. **Big:** market value at the month-end close is at least the size line (two lines are tested: $10B and $5B).
2. **Stays above its average:** at 9 or more of the 12 month-ends m-11 .. m, its close was at or above its own
   10-month average (the average of that month-end and the 9 before it). A month without enough history counts
   as below.
3. **Falls gently:** its largest fall from a high over the 13 month-ends m-12 .. m is less than 20%
   (measured on month-end closes, so a fall inside a month can be deeper).

## What is measured

For every company on the listed Ranked universe (worth $2B or more, ranked by the v2 score) at each month-end:

- **Worst fall in the next 6 months:** the lowest of its next 6 month-end closes against the month-end close
  (0 if it never closes lower).
- **Big fall:** whether that worst fall is 20% or more.
- **Next-month return.**

Steady companies are compared with the other listed companies in the same months.

## Pass test (2022-25 test period, month-ends 2021-12 .. 2025-11)

A size line passes when all three hold:

1. Steady companies' average worst fall in the next 6 months is at least 3 points smaller than the others'.
2. A smaller share of Steady companies has a big fall (20%+) in the next 6 months.
3. Steady companies' average next-month return is no more than 0.25 points a month below the others' (the tag must
   not point to weak returns).

**Which line is used:** $5B if it passes (it tags more companies); otherwise $10B if it passes; otherwise no tag.

Reported for information only, never used to decide: the development months (from 2017-07, the first month with
enough price history), the forward months (2025-12 onward), how many listed companies are Steady on average, and
how many of the top 20.

## Result (run 50476277877, 19 Dec 2026, 22 minutes)

**Neither size line passed, so no tag.** Listed Ranked companies, Steady against the others:

| | Worst fall in next 6 months | Share with a 20%+ fall | Next-month return |
|---|---|---|---|
| $5B, 2022-25 | -9.7% vs -11.9% | 16% vs 22% | +0.15% vs +0.63% |
| $10B, 2022-25 | -9.3% vs -11.8% | 14% vs 21% | +0.12% vs +0.60% |
| $10B, 2017-21 (info) | -8.9% vs -10.8% | 13% vs 20% | +0.94% vs +1.35% |
| $10B, Dec 2025 on (info) | -12.2% vs -11.9% | 22% vs 23% | +1.18% vs +1.35% |

Steady companies were a little calmer (about 2 to 2.5 points smaller worst fall, missing the 3-point bar) and had
fewer big falls, but earned clearly less: about 0.5 points a month in 2022-25, more than the 0.25 allowed. In the
forward months they were no calmer at all. On 2026-10 the rule would have tagged 137 ($10B) or 185 ($5B) of 861
listed companies, 9 or 11 of the top 20.
