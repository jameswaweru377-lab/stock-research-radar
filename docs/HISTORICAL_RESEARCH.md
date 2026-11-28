# Authorized historical walk-forward research

This is an offline, research-only extension to the synthetic foundation in `docs/QUANT_RESEARCH.md`. It permits explicit opt-in imports of historical daily USD equity OHLCV CSVs and measures an illustrative long-only trend/cash strategy on chronological out-of-sample windows. The local CLI has no brokerage integration, order routing, live prices, credentials, paid API, or paid dependency. It does not place trades or establish that a strategy is profitable. **No actual historical dataset is bundled or validated.** All unit-test observations are invented and labeled synthetic.

## Reproduce

Run from the repository root with Python 3.10+ and its standard library:

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest quant.test_quant quant.test_history quant.test_walk_forward -v
PYTHONDONTWRITEBYTECODE=1 python -m quant.research_cli --help
```

Obtain a lawfully authorized USD historical export for the selected asset and a benchmark with identical daily session labels. Combine them into one CSV, preserving source and adjustment declarations. Do not scrape, bypass access controls, mix incompatible series, or buy a data feed. Substitute actual file, source, timestamp and symbols into this command; the uppercase arguments are placeholders, not supplied provider data.

```sh
PYTHONDONTWRITEBYTECODE=1 python -m quant.research_cli AUTHORIZED_BARS.csv \
  --asset ASSET_SYMBOL --benchmark BENCHMARK_SYMBOL \
  --source "ACTUAL AUTHORIZED DATA SOURCE" \
  --retrieved-at "ACTUAL_ISO_TIMESTAMP_WITH_TIMEZONE" \
  --adjustment-method split_adjusted_ohlcv --authorized \
  > historical_report.json
```

Optional arguments: `--membership AUTHORIZED_MEMBERSHIP.csv`, `--train-sessions`, `--test-sessions`, repeated `--candidate FAST:SLOW`, `--min-folds`, `--min-trades`, `--half-spread`, `--slippage`, `--commission`, and `--max-drawdown`. Cost and drawdown values are decimal fractions, for example 0.001 is 0.1%. Predefine these assumptions before looking at results. Re-running the same input and parameters yields the same JSON. A failed mechanical or evidence quality assessment is a valid report with rejection reasons; malformed data, insufficient data for even one complete fold, or missing authorization is a command error. Do not check private or licensed CSVs/reports into Git.

## Data contract and provenance

Exactly these seven CSV fields are required, in any header order: `symbol,date,open,high,low,close,volume`. The CSV contains only the specified asset and distinct benchmark. Dates must be ascending and unique within each symbol and in YYYY-MM-DD form. Both series must share exactly the same date labels; missing rows, duplicates, weekend dates, unverified gaps longer than seven calendar days, inconsistent OHLC ranges, nonpositive or nonfinite prices, malformed decimal literals, nonpositive integer volumes, and unexpected fields/symbols are rejected. Prices use up to 8 integral and 12 fractional digits; volume uses up to 14 digits; UTF-8 input is limited to 25 MiB and 200,000 rows.

Use `--adjustment-method split_adjusted_ohlcv` only when the provider supplies mutually consistent split-adjusted open, high, low, close and volume (USD). This model evaluates price returns, excludes dividend cash flows, and does not treat split-adjusted historical prices as actual execution prices. The caller must attest source and authorization and supply an actual ISO retrieval timestamp with timezone, no earlier than the last session. The parser records source, date range, retrieval timestamp, status, adjustment policy, session count, authorization attestation, and SHA-256 of exactly the LF-normalized UTF-8 CSV snapshot. It does not authenticate the source, check redistribution rights, validate corporate actions against originals, or verify an official trading calendar. An aligned asset and benchmark could both omit a session unknowingly.

Historical imports are always labeled `historical_import_unverified`, never verified or live. Invented observations must use `--kind synthetic --adjustment-method synthetic_no_corporate_actions` and retain `synthetic` status. A demo/synthetic symbol namespace cannot be labeled historical. The parser has a safe in-memory variant `import_history_text` for authorized CSV text; it does not require reading arbitrary paths.

### Point-in-time universe evidence

An optional, separately authorized membership CSV has exactly this header: `symbol,eligible_from,eligible_through,known_at,source` (any order). All three date fields are YYYY-MM-DD. Intervals are inclusive, nonoverlapping for each symbol, and must have `known_at` on or before `eligible_from`, so a retrospectively dated claim cannot be silently treated as historical eligibility. Each interval needs an explicit evidence source.

Coverage measures selected asset sessions within supplied eligibility intervals, recording covered sessions, total sessions, evidence sources and checksum. Evidence is classified `absent`, `partial_unverified`, or `supplied_unverified`. The CLI does not independently verify membership provenance, complete historical listings, delistings, bankruptcies, ticker changes, mergers, survivorship or selection bias. The supplied intervals are a coverage diagnostic, not a dynamic universe selection engine. Consequently `complete_universe_verified` is always false in this module, even with supplied coverage of all selected asset dates. Neither selecting one modern surviving asset nor using a fixed benchmark establishes survivorship-free data.

## True rolling walk-forward mechanics

The default configuration uses 252 consecutive training sessions, 63 next consecutive out-of-sample sessions and a fixed candidate set of (10,50), (20,100), and (50,200) moving-average lengths. At each chronological split:

1. Restrict parameter selection to the immediately preceding rolling training window. For a fair comparison every candidate gets the same warm-up of the maximum slow length or 10 liquidity sessions, whichever is longer, within that training window.
2. Reset a hypothetical training ledger for each candidate. Calculate fast/slow simple averages from closes completed before the session. The candidate goes risk-on when its fast mean exceeds its slow mean, otherwise defensive (cash).
3. Select the highest training return after modeled costs, excluding candidates that breach the drawdown threshold. Tie-break by lower training drawdown, then shorter slow and fast lengths. If no candidate is admissible, remain defensive for the holdout.
4. Apply only the selected pair to the next holdout. The decision uses completed preceding closes, share sizing uses previous-close equity and price, and the simulated fill uses the next session's open with adverse modeled costs. No future close or current-session volume enters that decision.
5. Advance by the test length. Test windows are disjoint and contiguous; later training windows may include previously observed test data, as they would in a chronological re-fit. Carry cash, shares, peak equity, and the drawdown latch continuously across all holdouts. Training simulations never enter the reported out-of-sample portfolio metrics.

There is no overlap among reported test windows and no parameter selection based on the future test outcome. A trailing incomplete test window is unused and reported explicitly. There is no independent final untouched holdout across repeated user-driven trials. Re-running with many candidate sets after seeing results can still overfit; lock the hypothesis and configuration before research.

### Simulation and risk

The default hypothetical starting equity is USD 10,000. The strategy initiates a whole-share long position near 10% of previous-close equity (no leverage, no shorting, no continuous rebalance) and sells all shares when defensive. A new buy cannot exceed 20% of projected equity or available cash; passive appreciation can take existing positions above that initial buy limit. These are test assumptions, not recommended allocations.

The order notional must not exceed 0.5% of median trailing 10-session dollar volume, and that median must be at least USD 100,000. All liquidity inputs precede execution. Default adverse half-spread is 5 basis points, slippage 10 basis points, and commission 5 basis points per filled side. Buying fills above the reference open; selling fills below it. Commissions are assessed on filled notional. Costs are explicit in report, as are denied simulated fills. Whole-share amounts use Decimal simulated prices and fractional arithmetic without cent rounding.

Observe drawdown relative to the in-memory peak at each session open, after each fill and at close. The configurable maximum drawdown threshold is positive and never above 15%. A breach latches a halt against new buys, including across future folds. If the halt is known before the next session, a risk-reducing sale is attempted at its open; an already pending reduction can still execute when a gap triggers a halt. The reduction is not blocked merely because drawdown is already breached, but cash/position reconciliation and trailing liquidity checks still apply. Failed reductions leave positions exposed and may be retried on subsequent sessions. No intraday path, guaranteed fills, margin, taxes, dividends, partial fills, market impact calibration, borrow, order authentication or durable paper order execution is implemented. A gap or failed exit can exceed the threshold; it is not a maximum loss guarantee.

This walk-forward simulator is separate from the prior synthetic proposal gate. It records hypothetical fills in memory and never generates executable orders. It does not reinterpret permission to research a CSV as authorization to trade.

### Metrics and evaluation rejection rules

The `strategy` and `benchmark_metrics` objects each include initial equity, ending equity, total return, CAGR, annualized volatility, Sharpe and observed maximum drawdown. Only out-of-sample sessions contribute to the reported metrics.

- Total return: final marked equity / initial equity minus 1.
- CAGR: compounded growth annualized over inclusive calendar days spanning the first holdout open through the final holdout close, using 365.25 days/year. Short sample extrapolation is unstable.
- Annualized volatility: population standard deviation of daily arithmetic close-equity returns (first return relative to initial equity), times square root of 252 sessions. Fewer than two returns yields unavailable.
- Sharpe: mean daily return divided by its population standard deviation, multiplied by square root of 252, using an explicit zero risk-free-rate assumption. Zero volatility or insufficient observations yields unavailable, not zero.
- Maximum drawdown: largest observed fractional decline from the running peak across open, post-fill and close marks. Intraday high/low path is not modeled.
- Turnover: sum of gross filled notional across all filled sides divided by mean end-of-day out-of-sample equity, unannualized.

The costless fractional-share benchmark buys at the first out-of-sample open and holds through the final test close using the identical test calendar. It excludes fees and dividends and is neither a matched-risk portfolio nor an executable trade.

Mechanical rejection reasons include too few complete folds (default fewer than 3), too few filled sides (default fewer than 6), drawdown halt or threshold breach, nonpositive test total return, and nonpositive or undefined test Sharpe. These diagnostic criteria are predeclared in the configuration; passing them is not proof of profitability. The report distinguishes `mechanical_pass` from `research_qualified`. Synthetic input, unverified historical source, or unverified point-in-time universe always prevents research qualification. The report explicitly exposes every rejection reason. No supplied CSV can bypass those evidence limitations merely by producing favorable numbers.

## Versioned output and tests

The JSON report has `schema_version: 1`, `report_type: historical_walk_forward`, `live_execution: false`, source status and data label, provenance and universe evidence, exact configuration, fold boundaries and training candidate scores, selected pairs, out-of-sample equity curve and fill dates/costs, strategy and benchmark metrics, turnover, gross charges, rejected fills, halt state, open ending shares, unused tail sessions, mechanical and evidence decisions, and limitations. Decimal figures are strings and fractions (not percent numbers); dates are ISO strings. Unavailable Sharpe or volatility and nonselected pairs use JSON null. The output is generated by `quant.research_cli.report_dict`, also callable in memory.

Verified with Python 3.12: 29 new unit tests and all 72 standalone quant tests passed. The new tests verify opt-in import, provenance, strict data and date validation, header reordering, incomplete membership evidence, chronological disjoint folds, independence from future-price perturbations, previous-close decisions / next-open fills, explicit costs, benchmark alignment, risk-reducing exits after halt, rejection rules, and reproducible serialization. The synthetic fixtures are generated only by the tests; no empirical historical performance result was produced.

Before any real strategy merits deeper investigation, independently verify a licensed corporate-action-adjusted historical dataset, a true exchange calendar, point-in-time membership and delisted-security coverage, add independent holdout and robustness checks, assess sensitivity to execution friction, and maintain explicit human research review. The project will remain research and hypothetical simulation only. Do not connect live orders or spend money.
