# Continuous research: how the tests keep running

## What runs, and how often
Frozen tests re-run on a schedule, because new days and months keep arriving:

| Test | Runs |
|---|---|
| Small-stock jumps, liquidity marks, new 52-week highs | weekly (Sundays) |
| Momentum switch, minimum gain (gives the Momentum leaders card its new months) | monthly, 4th |
| Trading costs, sell after bad results, Ranked market switch | monthly, 5th |
| Ranked v3 | monthly, 6th |
| Insider cluster buys, big good results day, Ranked calm vs stressed | monthly, 7th, 8th, 9th |
| Ranked quality rank and forward check (`ewom-monthly`) | monthly, 3rd |
| Ranked 10-month average rule re-test (`research-ranked-guard`) | monthly, 6th |
| Strong and rising, Strong but down | monthly, 10th, 11th |

Prices arrive once a day, so running a test every hour would return the same numbers. Weekly or monthly matches how fast new evidence arrives, and keeps the shared Alpaca limit free for the live site.

The original periods named `forward` are preserved for reproducibility. They began in December 2025 or January 2026, but observations before January 2027 occurred before the December 2026 research rules were frozen. They are a later historical comparison, not prospective validation. A separate prospective group begins in January 2027 for the current frozen tests and includes only completed return windows. The original Momentum backtest (2021–2025 only) stays manual.

## All years together
Every run also reports **all months or events since 2016 together** (the `all` period) next to the deciding periods. It has more months, so its t-value is steadier, and it shows whether an edge is stable or lives in one stretch. It does **not** decide a verdict: choosing the window after seeing results is how a weak idea gets picked. The deciding periods stay as pre-registered. The Momentum and liquidity-marks scripts only have prices from late 2020 and are not extended yet.

## What "learning" means here
The rules never change between runs. What grows is the evidence: each run adds the newest days or months to the forward period, so the t-value moves toward a clear yes or no. This is the only kind of learning that does not fool us.

Changing a rule after seeing yesterday's result (tuning thresholds, dropping losing years, trying variants until one works) is how a backtest turns into a story. A tuned rule is a **new test** with a new pre-registration document, a new start date, and only data it never saw. The old test stays on the page.

## When a card changes status
- **Not proven → supported (market-beating lists):** the original pre-registered pass bar must still hold, with positive genuinely prospective results, t ≥ 2.0, at least 24 distinct completed prospective months starting January 2027, and at least 30 events for event tests. Calm/stressed tests need 24 prospective observations in each group. Thus no market-beating list is eligible before 2029; depending on the outcome window, missing months and regime coverage, it can take longer. The original start dates and published historical statistics remain unchanged.
- Small-stock jumps is a historical warning supported by its separate test, not a prospectively proven trading strategy.
- **Supported → not proven:** forward mean below 0 for 6 months in a row.
- Any other change needs a written reason in the commit.

Most status updates are still made by hand in `src/lib/track-record.ts`, copying numbers from the run's artifact. The four scheduled event/calm tests publish their card status using `quant/events.py`; their prospective evidence group determines the green evidence threshold. A revised trading rule needs its own dated pre-registration and a new prospective start, not reuse of this cutoff.

## Run buttons on the track-record page
- Each card has a play button and a tag with how often it runs and when next (UTC schedule, shown in your time).
- One test runs at a time. Starting a second shows a red message on the card, which disappears after a few seconds.
- The button is greyed out when a run would only repeat the same data: a monthly test that already succeeded this month, a weekly test that already succeeded this week, a test that is running, or a test with no code yet. Tapping a greyed button says why. A failed last run never blocks a retry.
- The "Last run was successful" card at the top shows the most recent finished run across all tests (and says so plainly if it failed).
- One-time setup: add `RESEARCH_DISPATCH_TOKEN` (fine-grained GitHub token for this repository only, Actions read and write) as a secret on the site. Only the signed-in owner can call the route.
