# Prospective composite-score audit

The five-factor provisional research priority score cannot be backtested honestly using today's SEC facts, news, current constituents or current scores for old dates. The independent technical-price rule in Strategy Lab is a different experiment. This audit freezes each eligible **future** observation as it is actually generated.

## Immutable capture

The existing once-daily archival job may capture at most one record for the confirmed previous New York calendar session. A weekend, holiday, unavailable/mismatched SPY bar, stale snapshot or invalid archive does not produce a substitute session. An eligible record must have a generated timestamp no later than actual capture, within 15 minutes, and a same-source, matching prior completed SPY close; the price retrieval must be no older than two hours and precede snapshot generation.

Archive version 1 (`five-factor-v1`) contains only:

- confirmed prior session, actual UTC generation and capture stamps;
- the exact source label `Alpaca IEX daily`, split adjustment declaration, SPY reference close and retrieval time;
- news status and retrieval stamp, never headlines;
- at most 32 distinct public symbols, their score or null, ranked/review/insufficient status, matching public reference close and retrieval timestamp if valid, financial statement period and retrieval stamp if valid.

A ranked observation requires an actual archived integer score, matching valid current stock and SPY evidence, valid contemporaneous fundamental provenance, and fresh news evidence (15-minute maximum age at capture). Otherwise no score is recorded. Under-review and insufficient symbols remain unscored, rather than being imputed as zero. No private watchlist, private notes, identifiers, broker information, raw provider payload, credentials or private data enter this archive. Changing the scoring rubric requires a new explicit archive version; prior records must not be recalculated. Archive storage must enforce one immutable row per confirmed session and current capture timestamp; the validation layer rejects duplicate session records instead of choosing the more favorable one.

## Future outcome method

An already completed reference close cannot be used as a simulated fill because the score was generated afterward. For each scored archive record, the **anchor** is the first observed SPY close strictly after the New York calendar date of the actual capture. This conservative rule also skips the capture day's close even if capture was before the open. The price-only outcomes measure simple stock and SPY returns from that matched anchor close to the closing observation exactly 5 or 20 SPY observed-session intervals later. Both endpoint prices come from the same later split-adjusted data vintage, avoiding comparisons of price levels across adjustment vintages. The archived close is contextual provenance, not an entry price. There is no trade or assumption of executable closes.

An outcome needs a later current, completed-session provider snapshot with matching `Alpaca IEX daily` source and split adjustments. It must include the archived reference session and every benchmark observation in the target window, with stock dates matching exactly. Out-of-order or duplicate observations, mismatched intervals, stale/missing/misattributed price evidence and gaps longer than four calendar days in a relevant SPY window are unavailable. Unfinished horizons are pending, not zero. The evaluator doesn't reconstruct archived scores, consult later fundamental/news scores, fill missing prices, substitute another benchmark or select winners retrospectively.

SPY observation dates are a proxy, not an independently verified exchange calendar. Short shared missing-data gaps can be indistinguishable from holidays. The source, adjustment and universe remain unverified; delisted/omitted symbols are not a survivorship-free historical universe.

## Reporting and evaluation limits

For each fixed horizon, the report counts scored/unscored, matured, pending, unavailable and invalid archived observations, distinct captured sessions and symbols. The three preset score bins are 0–49, 50–74, 75–100. For actual matched outcomes only, it reports simple mean price return, mean benchmark return, mean excess return (stock minus SPY, percentage points), and the fraction exceeding SPY, in each bin. It never treats unavailable values as zero.

Minimum descriptive coverage targets per horizon: at least 100 measured pairs, at least 20 distinct capture sessions, at least 5 symbols, and at least 20 measured observations in both the high (75–100) and lower (<75) groups. These are only coverage targets. Even crossing them does **not** validate the score: overlapping daily horizons and repeated names produce dependent observations; the curated universe, omitted names, source limitations, repeated analysis, selection and incomplete dividends/fees/FX remain material constraints. No out-of-sample strategy execution or causal claim is inferred from mean price outcomes. The result always has `compositeValidated:false` and `liveExecution:false`.

The Strategy Lab button requests a bounded summary from the existing server on demand. Empty archives show no assumed results or future counts; storage failures indicate unavailable. The browser receives aggregate statistics and date stamps only, never the underlying archived records. Later price evidence is computed only when archived records exist; this audit does not add market-data refreshes to the scheduled archival job.

## Reproducible tests

```bash
npm test -- src/lib/studio/score-validation.test.ts src/components/score-validation-panel.test.tsx
```

Constructed unit fixtures validate exact field and timestamp gates, immutable copying, later-price-only outcomes, future-date anchoring, unchanged archived scores, missing and mismatched price evidence, duplicate records, pending horizons, and truthful display. Unit fixtures are not historical evidence.
