# Local market analysis

The `/market-analysis` page supplies a deterministic market-regime proxy, descriptive candidate ranking and submitted-subset breadth. It runs in the browser via `src/lib/market-regime.ts`, reusing the existing single-symbol historical CSV parser. No upload, persistence, provider call, online credential, paid service, brokerage connection, order or individualized buy alert is involved. There is no bundled market dataset. With no suitable import, results are unavailable instead of invented. The unit-test series are deliberately constructed observations, not market evidence.

## Inputs and provenance

Import one authorized CSV per symbol, with a benchmark first and up to 20 candidates. Every import requires a selected symbol, declared source, explicit adjustment method, USD confirmation and authorization attestation. Choose an actual benchmark for the research question; a single stock is not evidence of the broader market. Every computed result records the symbol, as-of date, source as declared, and local browser import time. The import timestamp is not the provider's retrieval timestamp. Source rights, adjustment policy, historical point-in-time availability and authenticity cannot be independently verified by the parser.

Expected fields for analysis: `date,open,high,low,close,volume,symbol` (the symbol column is optional when a file contains one selected symbol). This is the export shape supported by the existing History page, including the optional IEX download. No export is fetched automatically. Follow source terms and actual adjustment documentation; IEX is only one exchange, not consolidated market coverage.

The existing import parser allows partial or out-of-order observations and records reordered rows. Analysis itself requires all of the following:

- Declared USD split-adjusted OHLCV, excluding dividends. Raw, unadjusted, unknown or incompatible price/volume adjustment makes the result unavailable.
- A valid requested weekday present in the file, at least 61 observations up to and including that date, and a complete trailing 61-row window; no future observation, earlier stale substitute, interpolation or missing-data fill.
- Unique ascending measurement dates, positive finite OHLC (within valid ranges), positive safe-integer volume, and no unexplained calendar gap longer than four days.
- For cross-symbol comparison, identical trailing 61 dates, exact same declared source and USD adjustment basis as benchmark, and unique candidate symbol distinct from benchmark.

The browser import allows up to 1 MiB and 10,000 observations per file. This is a strict, reproducible relative-date check, not a verified exchange trading calendar. Simultaneously omitted dates, holidays, missing single weekdays and vendor-specific session differences can still go undetected. A conservative calendar-gap test may reject a genuine extended closure. No claim of complete market history or point-in-time universe coverage is made.

Files and results are held only in the tab's memory. Clear the files or reload to discard them. The date input allows inspection of earlier as-of observations; later rows do not affect that result.

## Measurement and regime definitions

For the selected benchmark's trailing 61 complete dated observations:

- Price return over 60 intervals: latest close divided by first close minus 1. Excludes dividends.
- SMA20, SMA50: simple arithmetic mean of trailing 20 or 50 closes.
- Trend gap: SMA20 / SMA50 − 1.
- ATR14: simple mean of the last 14 true ranges, where true range is the greatest of high − low, absolute high − previous close, and absolute low − previous close. ATR% = ATR14 / latest close.
- Realized volatility: population standard deviation of the most recent 20 log returns, multiplied by square root of 252. This annualization is an explicit assumed session count, not a forecast.
- Current drawdown: 1 − latest close / largest close in the 61-observation window. It describes current stress, not maximum historical drawdown over the path.
- Median daily dollar volume: median of close × volume over trailing 20 rows. It is a proxy, not actual consolidated traded dollar volume or executable liquidity.

Regime thresholds are tested in priority order, making the label reproducible and mutually exclusive:

| Priority | Regime | Rule |
| --- | --- | --- |
| 1 | Crisis | Current drawdown ≥ 20%, or annualized realized volatility ≥ 60% AND ATR/close ≥ 5%. |
| 2 | High volatility | Annualized realized volatility ≥ 35% OR ATR/close ≥ 3%. |
| 3 | Bullish | Current close > SMA50 AND SMA20/SMA50 − 1 ≥ 1%. |
| 4 | Bearish | Current close < SMA50 AND SMA20/SMA50 − 1 ≤ −1%. |
| 5 | Sideways | None of the preceding conditions apply, with complete measurements. |
| n/a | Unavailable | Invalid, missing, incompatible or insufficient input. |

The thresholds are fixed research definitions, not statistically validated forecasts. They measure an imported benchmark proxy as of a historical date. A regime label does not establish an economic regime, exchange-wide conditions, expected return or an instruction to trade.

## Descriptive rankings

Eligible candidates are ranked against the chosen benchmark's identical 61-date measurement window. Median trailing 20-observation dollar volume below USD 100,000 excludes a candidate from ranking. This conservative threshold does not ensure actual liquidity. The displayed score is an arbitrary transparent descriptive sum, not a strategy's calibrated prediction or fundamental rating.

Define clamp(x) as restricting x to the inclusive 0–1 range:

| Component | Formula | Max |
| --- | --- | ---: |
| Relative momentum | 40 × clamp((candidate price return60 − benchmark return60 + 0.20) / 0.40) | 40 |
| Trend | 20 × clamp((candidate SMA20/SMA50 − 1 + 0.05) / 0.10) | 20 |
| Stability | 25 × clamp(1 − annualized realized volatility / 0.60) | 25 |
| Dollar volume | 15 × clamp((median dollar volume − 100,000) / 9,900,000) | 15 |

Sort by descending component sum, then symbol in deterministic ascending order for ties. Display each component, relative price-return difference, volatility, median dollar volume, dated provenance and exclusion reasons. Unknown measurements are not converted to zero or ranked as real underperformance.

All candidates are marked **Unclassified** for established vs speculative status because this page does not import independently verified dated accounting or issuance fundamentals. Price/volume cannot establish business quality, solvency, net profitability, dilution, clinical or regulatory risk, or suitability. The rest of the site's SEC research remains a separate evidence source. A score is not a buy signal, alert, allocation or recommendation.

## Breadth boundary

Breadth is unavailable unless the user explicitly declares all submitted candidates as a comparable subset and supplies at least three unique candidate stocks. Every submitted candidate must have complete comparable date/source evidence; an incomplete member prevents a breadth percentage rather than silently narrowing the denominator. The liquidity rank gate is intentionally separate: a price-comparable but illiquid candidate remains in the declared breadth denominator, while being excluded from the ranking.

Breadth equals the count with latest close strictly above SMA50 divided by the total declared submitted subset. Coverage counts show comparable versus submitted observations. Even 100% coverage of submitted files does not prove full exchange, market-wide or historical point-in-time eligibility, and does not eliminate survivorship or selection bias. No benchmark-only breadth or single-asset inference is emitted.

## Verification

From repository root:

```sh
npm test -- --run src/lib/market-regime.test.ts
npx tsc --noEmit
```

The 20 focused unit tests passed, covering all five labels, insufficient coverage, unadjusted and unknown data, missing values and gaps, selected-date causality, no stale substitution, rankings and components, declared-subset breadth, missing date/source/duplicate exclusions, liquidity filtering, and local authorization attestation. TypeScript compile passed. No real market observations or empirical ranking results were produced.
