# Price-only strategy validation, phase 2

This independent offline evaluation tests a **specific price signal**, not the website's financial, growth, valuation, momentum and volatility composite score. Historical point-in-time fundamentals and news are missing. No orders can be submitted, and no outcome qualifies as investment advice or a verified investable edge.

## Input and run

Use only an authorized **split-adjusted USD daily OHLCV CSV** containing one research asset and SPY (the S&P 500 ETF). The historical CSV header contains exactly these fields (column order may vary):

```text
symbol,date,open,high,low,close,volume
```

Use increasing `YYYY-MM-DD` session dates separately for each symbol and the same exact observed dates for both. Do not fill missing bars, duplicate dates, interpolate prices, mix adjustments or combine a synthetic asset and market benchmark. Prices must be positive, valid OHLC with up to eight integral and twelve fractional decimal digits; volume must be a positive integer. Duplicate, mismatched, invalid and nonchronological observations and gaps longer than seven calendar days are rejected. Between 441 and 6,000 aligned observations are required. A shared missing exchange session inside a shorter gap cannot be independently detected; complete exchange-calendar coverage remains unverified.

Run from the repository root using Python 3.12 or newer:

```bash
python -m quant.technical_validation authorized_history.csv \
  --asset ANF \
  --source "Your exact authorized split-adjusted data source" \
  --retrieved-at "YYYY-MM-DDTHH:MM:SSZ" \
  --authorized \
  --confirm-research-only > technical_validation.json
```

Replace example values with actual data source and retrieval timestamp. The two confirmation flags are required and attest that you are authorized to use the data as described and want a simulation only. The command performs no network requests, uses no broker credentials, sends nothing to the backend and does not place trades. It prints a JSON report to stdout. For explicitly constructed fixtures use `--kind synthetic`; never label such fixtures historical. Optional `--membership` accepts the existing unverified eligibility CSV format documented in [Historical research](HISTORICAL_RESEARCH.md).

## Fixed protocol, version 1

- Compute SMA20 and SMA50 from the previous 20 and 50 **completed** daily closes, and relative price return over 63 observed session intervals. The relative return is the asset's simple price return minus SPY's simple return, measured on identical observations.
- The candidate signal is true if the latest completed close exceeds SMA50, SMA20 exceeds SMA50, and recent relative return meets the selected threshold. The three preset thresholds are 0, 2 and 5 percentage points.
- Select a threshold before each next 63-session test fold using only the previous 252 observations; the first 64 are reserved for signal warmup, leaving 188 scored training sessions. Simulate each candidate from a fresh USD 10,000 cash ledger. An eligible candidate must have a positive net training return, a fill and no drawdown breach. Prefer higher net training return, lower training drawdown, then the stricter threshold. If none is eligible, use cash and attempt to exit any existing position.
- Start one out-of-sample ledger following the first training window. Run successive non-overlapping, complete 63-session test folds and never reset test equity or holdings between folds. Report any unused trailing observations.
- Use only a prior completed close to form quantity; model execution at the following observed session's open, subject to risk and liquidity gates. Keep whole shares, long-only positions and nonnegative cash. A valid signal enters at a 10% nominal portfolio target if no shares are held, and a false signal attempts to sell the full position. Do not rebalance an existing position. An entry over a 20% projected weight is rejected (subsequent price drift is possible).
- Model half-spread of 0.05%, slippage of 0.10% and commission of 0.05% of executed value per filled side, approximately 0.20% each way. Require prior ten-day median dollar volume of at least USD 100,000; reject a simulated fill above 0.5% of that median. These are assumptions, not actual commissions, executable quotes or a real broker.
- Independent drawdown gate marks the ledger at observed opens and closes and after hypothetical fills. Once observed drawdown reaches 15%, block new buys permanently and attempt reduction at subsequent valid opportunities. A gap can exceed 15%, and the threshold does not guarantee a maximum loss or an executable exit.

## Comparisons and results

Two like-budget, passive comparisons start at the first out-of-sample open: buy-and-hold the selected stock and buy-and-hold SPY. Each starts with USD 10,000 and the same 10% target sizing policy, whole-share constraints, entry limits, liquidity checks and modeled trading costs. If either initial comparison cannot enter under those rules, no report is produced. They then hold without any strategy-driven or drawdown-based exits. This isolates the experiment's timing decisions better than comparing a mostly-cash active strategy against an all-stock index, but actual exposure can differ as prices drift or round to whole shares. No taxes, dividend reinvestment, cash interest or hypothetical final liquidation fees are included, and no claim of equal risk is made.

The versioned report includes:

- SHA-256 of normalized source CSV, source, retrieval date, adjustment declaration, observed dates/count and universe-evidence limitations.
- All threshold candidates' preceding training returns, drawdowns, fill counts and eligibility; the selected threshold (null means cash); held-out outcomes, dates and returns across all three ledgers; fold-by-fold relative success.
- Starting/ending equity, total return, annualized compound growth, annualized volatility, zero-risk-free Sharpe ratio, observed peak-to-trough drawdown, turnover, modeled commissions/spread/slippage, hypothetical fill dates, position and risk rejections, baseline fill costs and final marked-to-market equity.
- Mechanical pass or rejection. Pass requires at least three complete folds, at least six filled sides, no drawdown breach, positive out-of-sample return and Sharpe, higher total return than **both** passive comparisons, and beating both in a strict majority of test folds.

Even a mechanical pass leaves `research_qualified: false`, `phase2_composite_score_validated: false` and `live_execution: false`. The input remains an unverified historical import, fixed ex-ante rules can still be data-mined through repeated experiments, one selected surviving company is not a point-in-time market universe, and historical news and SEC fundamentals are unavailable. The report is a local JSON research evidence artifact, not supported by the older Strategy Lab moving-average JSON viewer, and not automatically uploaded or linked to trading.

## Verification

```bash
python -m unittest quant.test_technical_validation
```

The unit tests use deterministic, explicitly identified constructed data only. They verify chronological threshold decisions, resistance to future-price perturbations, costed passive comparisons, complete holdout folds, residual-tail accounting, invalid data rejection, and the permanent drawdown pause. These tests establish computation behavior, not any historical market performance.

## Historical run displayed in Strategy Lab

The first published aggregate uses the existing connected Alpaca IEX split-adjusted USD daily history for ANF and SPY. Data retrieval: 2026-11-28 21:28:50.194 UTC. Matched observed source window: 2023-11-29 through 2026-11-27 (752 observations). Seven complete test folds ran from 2024-11-29 through 2026-09-03; 59 trailing observations were not used. The rule returned -2.69% after modeled costs compared with -0.40% for the same-budget ANF hold and +1.72% for the same-budget SPY hold. It beat both in zero folds and was rejected by the fixed mechanical checks. This is an unverified historical price-only research test, not a statement that ANF is unsuitable or the research composite score has been validated.

Strategy Lab displays the dated, static aggregate only. Its included JSON has no raw OHLCV, dataset digest, individual fills or daily equity series. Re-running the same offline CLI requires the separately authorized underlying CSV; the aggregate alone cannot reproduce the result.
