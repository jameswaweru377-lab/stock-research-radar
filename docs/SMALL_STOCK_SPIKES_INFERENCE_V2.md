# Small-stock jumps: offline inference correction (v2)

The [pre-registered run](SMALL_STOCK_SPIKES_PREREGISTRATION.md), published numbers,
scheduled workflow, and Movers card are unchanged. This diagnostic is not a new
verdict, strategy backtest, or after-cost evidence.

- Use an independently sourced exchange calendar rather than observed event dates.
  A one-session hole stays one session in the covariance calculation.
- For each horizon, average the events' gross excess over eligible non-jump stocks
  within the day. Then weight each paired day equally. Missing days contribute zero
  centered score for HAC, not a zero return. Bartlett/Newey–West bandwidth is at
  least horizon minus one, bounded by the available sessions. T-statistics are
  descriptive; no inference is reported when windows or observations are too few.
- Require the immediately preceding exchange session for a one-day jump or control,
  and forward bars on every expected session. Purge windows whose exit is outside
  the selected sample; the original pre-sample lookback can still determine event
  eligibility. The output distinguishes boundary purges, absent event windows, and
  complete event windows without benchmark coverage.
- Compare next-open-to-close event returns with next-open-to-close control returns
  over the same dates, never with close-to-close control returns. A jump with less
  than the event's dollar-volume floor is excluded from non-jump controls.

## Opt-in replay

```sh
node --experimental-strip-types scripts/research-spikes-v2.mjs \
  exchange-sessions.json eligible-daily-bars.jsonl 2022-01-01 2025-12-31
```

The command writes JSON to standard output only. Run development, test and forward
separately. To run a real replay, obtain:

- A complete authoritative US-equity exchange session list, including holidays and
  exceptional closures, covering both sample bounds and all input bar dates. JSON
  shape: `{"source":"calendar version/source","sessions":["YYYY-MM-DD",...]}`.
  Include calendar sessions bracketing the sample bounds if either bound is a non-session date. Include pre-sample sessions for the price lookback.
- A source-stamped local OHLCV export (one JSON line per distinct eligible common-stock
  symbol: `{"symbol":"XYZ","bars":[{"t":"ISO 8601 with offset","o":10,"h":11,"l":9,"c":10,"v":500000}]}`).
  Preserve the provider's adjustment policy, retrieval date, effective universe and
  inactive/delisted coverage in the run record. Include at least 21 earlier bars per
  name when available and keep only historical identities that are valid for that
  symbol and period. Bars must be sorted, have unique America/New_York session dates,
  and match the calendar. Date labels without a timezone are not bar timestamps.

The input must be prepared upstream; the diagnostic cannot verify calendar or universe
completeness. Missing windows may be concentrated around halts or delistings. V2
does not impute their returns or resolve symbol reuse, cash settlements, corporate-action
artifacts, survivor bias, or the difference between a printed OHLC value and an
executable fill. No historical v2 results are claimed without a provenance-checked replay.
