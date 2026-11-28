# Offline quantitative research foundation

**SYNTHETIC DEMO ONLY.** This module is independent of the Next.js website and its market-data providers. It is a reproducible research and simulated-fill harness, not a trading service. It costs US$0 to run locally with Python 3.10+ and the standard library. No package downloads, network calls, credentials, brokerage integration, real market quotes, live or autonomous order execution, or financial transactions.

## Reproduce

From the repository root:

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest quant.test_quant -v
PYTHONDONTWRITEBYTECODE=1 python -m quant
PYTHONDONTWRITEBYTECODE=1 python -m quant --approve-demo
PYTHONDONTWRITEBYTECODE=1 python -m quant --approve-demo --max-drawdown 0.10
```

The first demo command defaults to **no approvals** and therefore no fills. The explicit flag approves only the synthetic hypothetical backtest; it does not approve live, external, or real-money orders. The JSON output identifies data and approval modes, risk settings, date-aligned equity points and regimes, exact proposal terms, fill costs, rejection reasons, aggregate metrics, and ending positions. Monetary arithmetic uses Decimal with unrounded internal simulated amounts; JSON serializes Decimals as strings. No state is persisted. The CLI uses the bundled fixture only. The generated reference report is `quant/demo_report.json`, with schema version, a SHA-256 checksum of the UTF-8/LF-normalized fixture, provenance, and explicit limitations. Its reproducibility is tested by byte comparison of the CLI output. Regenerate it with `PYTHONDONTWRITEBYTECODE=1 python -m quant --approve-demo > quant/demo_report.json`.

## Modules

| Module | Responsibility |
| --- | --- |
| `quant/data.py` | Validate and group dated daily OHLCV bars and provenance; enforce complete date alignment relative to the demo benchmark. |
| `quant/regime.py` | Classify supplied historical closes, report measurable features and as-of session. |
| `quant/risk.py` | Independent pre-fill gate with explicit reasons and per-proposal approval. |
| `quant/simulation.py` | Long-only local ledger, prior-close signal and next-open hypothetical fill, costs, benchmark, equity curve, and halt monitoring. |
| `quant/__main__.py` | Explicit opt-in demo command and JSON report. |
| `quant/test_quant.py` | Reproducibility, rejection, data integrity, timing, costs, and risk tests. |
| `quant/synthetic_bars.csv` | One deliberately constructed synthetic fixture. |
| `quant/demo_report.json` | Reproducible CLI output for the explicitly approved synthetic run. |

### Data boundary

The fixture contains 240 rows, covering three fictitious symbols across 80 weekday labels, 2 January to 22 April 2024. `DEMO_MARKET` is the synthetic benchmark, `DEMO_ALPHA` and `DEMO_BETA` are hypothetical assets in different sectors. The dates are synthetic weekday labels, not a verified US exchange calendar. The fixture is constructed to exercise rising, declining, volatile and neutral regimes. It is not market evidence; no actual securities or real historical prices are present.

CSV fields: symbol, sector, date (ISO-labelled session), open, high, low, close, volume, currency, source, retrieved_at (ISO timestamp with UTC offset), adjustment_method and status. The parser requires exactly this header, positive finite prices, consistent OHLC ranges, positive integer volume, ordered unique dates, sector consistency, valid timestamps and aligned calendars across symbols. Only USD, demo symbol namespace, synthetic fixture source, demo status, and synthetic no-corporate-actions policy are accepted. Missing/invalid bars fail the entire run rather than being forward-filled. The fixture retrieval timestamp is a synthetic generation label. It is not evidence of historical availability at that time.

No adjusted-price or corporate-action engine, actual market calendar, delisting database, live freshness monitor, point-in-time fundamentals, or licensed provider is implemented. Date alignment to a fixture benchmark does not establish exchange-wide completeness or eliminate survivorship bias.

### Strategy rules and measurement

Using only closes supplied through the previous session:

1. Require 20 closes; otherwise classify as insufficient data, not risk-on.
2. Calculate 5-session and 20-session simple moving averages.
3. Calculate population standard deviation of the most recent 10 daily close-to-close arithmetic returns.
4. If volatility is at least 1.5% daily, classify as volatile first.
5. Otherwise classify risk-on when the fast mean exceeds 1.005 times the slow mean, risk-off when below 0.995 times the slow mean, and neutral otherwise.

The illustrative long-only strategy initiates each empty asset position in risk-on at approximately 10% of previous-close equity, using whole shares at the previous close for sizing. It does not continuously rebalance existing positions. All other regimes propose selling existing holdings. Proposals execute only at the next supplied session's open, subject to gate approval and fill assumptions. Orders use deterministic symbol sorting. The strategy, thresholds and cost defaults are chosen to exercise the harness, not optimized or recommended allocations.

### Independent risk gate

Missing, unknown or inconsistent data, account snapshots, connection or kill-switch states are denied. The simulation provides its own known local synthetic-state values, not a live broker health signal.

| Check | Default |
| --- | --- |
| Portfolio drawdown (current and projected post-fill) | Pause at or above 15% below observed equity peak; configurable tighter, never above 15% |
| Position | Maximum 20% of projected post-fill equity |
| Sector exposure | Maximum 30% of projected post-fill equity |
| Order participation | No more than 0.5% of median trailing daily dollar volume over 10 completed sessions |
| Minimum liquidity | Median trailing dollar volume at least synthetic USD 100,000 |
| Time | Signal date must equal independently supplied previous session; max 4 calendar days between signal and hypothetical execution |
| Portfolio | Long-only, whole shares, no leverage or negative cash, exact marked ledger reconciliation |
| Approval | A confirmed approval must be bound to the exact proposal object values, including symbol, side, shares, dates, price and estimated fee |

Signal age is measured against simulated execution date, not today's wall clock. Checks use trailing data only, not execution-session volume. The approval object is an in-memory explicit caller decision, not a signed or durable human authentication system. The default CLI rejects all proposals unless the user opts into the synthetic run. A future real-data paper mode would need independent data and connection attestation, a durable per-order human review/audit record, and replay/expiry protections, none of which currently exist.

The simulator checks drawdown at each session open, after each fill, and at each close, latching an in-memory pause until the run ends. A breach stops all further fills, including sales. Positions remain marked and may lose more value during a pause. **The 15% threshold is a safety trigger, not a maximum possible loss.** Price gaps, intraday moves, unavailable liquidity, data errors and other risks can cause losses beyond the threshold. There is no automatic liquidation or guaranteed stop price.

### Costs and metrics

Defaults: 10 basis points of adverse slippage and 5 basis points commission per filled side, on gross simulated notional. Fill prices and marked prices are separate, so slippage and commissions both reduce strategy equity. The output includes total return, observed peak-to-trough drawdown (open/post-fill/close marks), population daily volatility from close equity returns, total fills, commissions, slippage, rejected proposals and reasons, halt state, and ending open positions marked at the final close (not liquidated).

The synthetic benchmark return is a simple ratio of the last close to first close minus one, with no costs or dividends. It is a comparison baseline, not an equivalent portfolio with matched exposure or a claim of excess return.

## Verified synthetic run

Executed with Python 3.12 and the bundled fixture, using the default costs and `--approve-demo`. All 43 Python unit tests passed at creation.

| Metric | Synthetic result (rounded for readability) |
| --- | ---: |
| Starting hypothetical equity | $10,000.00 |
| Final marked hypothetical equity | $10,120.84 |
| Strategy return | 1.2084% |
| Synthetic benchmark close-to-close return | 8.8734% |
| Observed maximum drawdown | 1.0123% |
| Daily close-equity volatility | 0.0681% |
| Commissions | $2.90 |
| Modeled slippage | $5.80 |
| Filled proposals | 6 (4 buys, 2 sells) |
| Rejected proposals | 0 |
| Drawdown halt | None |

These are outcomes of constructed inputs and arbitrary demonstration rules. They do not establish profitability, statistical significance, outperformance, robustness, or real-world execution quality.

## Before any further expansion

Keep this separate from production research views. The next work is lawful historical data and provenance validation, true trading-calendar and point-in-time adjustment verification, historical delisted-universe coverage, holdout/walk-forward evaluation, sensitivity analysis and realistic fill/fee modeling. Add tests for gaps through stops, missing data, corporate actions, partial fills, cost spikes, stale timestamps, strategy overfitting, persistent audit and risk-state restoration. No live order connection is in scope. Do not buy a data feed or register paid infrastructure.
