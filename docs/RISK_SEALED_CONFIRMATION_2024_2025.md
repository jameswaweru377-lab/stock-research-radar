# Sealed confirmation of risk warnings, 2024–2025

Written and frozen on 10 Dec 2026, **before** any 2024–2025 data is read for this question.

## Why

The 2022–2023 sweep (grid `ddb9a5b3`, 189 stocks, 501 days) picked three warnings that showed a
deeper short-term dip after they fire. Choosing the best of many variants on the same years can
flatter them, so they must be checked once on years that were never used: 2024 and 2025.

## Frozen rules (nothing else is tested)

| Rule | Fires when |
|---|---|
| `F-decline-4pct-10m` | the 1-minute close is more than 4% below the close 10 minutes earlier |
| `F-decline-2pct-10m` | the 1-minute close is more than 2% below the close 10 minutes earlier |
| `C-opening-5m` | the first 5 minutes of the regular session |

## Data

Same 189 stocks as the sweep (`sip-four-year-pit-manifest.json`, without SPY and BRK.A),
consolidated SIP 1-minute bars, split-adjusted point-in-time, regular session only,
1 Jan 2024 – 31 Dec 2025.

## Measurement (unchanged from the sweep)

Entry at the next bar's open. For every minute, measure the worst dip (MAE) and the return over
5, 10, 15 and 30 minutes. Effect = pooled average when the warning is ON minus pooled average when
it is OFF (ratio of sums over days). Uncertainty = moving-block bootstrap over calendar days
(block 5 days, 20,000 draws, seed 6122026).

## Pass test (one primary test per rule)

A rule is **CONFIRMED** only if, at **15 minutes**, the extra dip (MAE ON − OFF) has a lower
bound above zero in a 95% interval corrected for 3 tests (Bonferroni).
5, 10 and 30 minutes and the return gap are reported, but do not decide anything.

## What happens with the result

- Confirmed F rules: the website "sharp drop" warning uses `F-decline-2pct-10m` if it is confirmed
  (it fires more often); otherwise `F-decline-4pct-10m` if that one is confirmed.
- `C-opening-5m` confirmed: the "opening volatility" warning covers the first 5 minutes.
- A rule that is not confirmed is shown only as plain context ("price fell fast", "market just
  opened"), never as a warning.
- The run happens once. It is not repeated with other settings.

## How to run (on the PC with the research cache)

```
node scripts/research-risk-sealed-confirmation.mjs --self-test
node scripts/research-risk-sealed-confirmation.mjs "%USERPROFILE%\radar-research-cache" --unseal
```

Result: `<cache>\risk-sealed-2024-2025\summary.json`.

## Result (run once on 10 Dec 2026, grid d634ae03, 189 stocks, 502 days)

| Rule | Fires (% of minutes) | Worst dip next 15 min, ON vs OFF | Extra dip, corrected lower bound | Return gap 15 min (corrected CI) | Verdict |
|---|---|---|---|---|---|
| F-decline-4pct-10m | 0.008% | 2.25% vs 0.22% | +1.59 | −0.22 (−0.55 to +0.19) | CONFIRMED |
| F-decline-2pct-10m | 0.089% | 1.26% vs 0.22% | +0.93 | +0.03 (−0.05 to +0.10) | CONFIRMED |
| C-opening-5m | 1.36% | 0.57% vs 0.23% | +0.33 | +0.01 (−0.02 to +0.03) | CONFIRMED |

All three also passed at 5, 10 and 30 minutes. None shows a reliable up or down move, so they are
risk (size of dip) warnings, not direction signals. As pre-registered, the website uses
F-decline-2pct-10m and C-opening-5m (main PR #238).
