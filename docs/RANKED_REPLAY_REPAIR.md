# Ranked replay repair (offline, version 2)

This is a parallel diagnostic, not a replacement for a historical report, a live list, or the frozen January 2027 protocol. It takes captured, ordered Ranked baskets and verified evidence. It does **not** reconstruct historical rankings from bare ticker/price files or infer evidence from the legacy join.

## Audit at base 0bd25ba329b59aa833a64ed02e6fdb8280a49cbb

| File / base lines | Defect or boundary | Current behavior | Repair path |
|---|---|---|---|
| quant/phase3_universe.py:48–88 | Undated identity join | Active ticker / inactive normalized name, no permanent share-class windows | Verified registry plus sourced symbol intervals; old universe output cannot establish identity. |
| quant/phase3_test.py:162–174,329–370 | Ticker-keyed cap and latest issuer; missing exit | One price stream and end cap per ticker; entry reused as exit if later mark absent | Frozen reproduction; repaired inputs must key exact dated marks to one verified security. |
| quant/phase4_test.py:129–152,212–243 | Same identity issue, flat outcome | Latest ticker's issuer supplies fundamentals; absent later price is 0% | Frozen reproduction; outcome resolver does not use these fallback returns. |
| quant/phase5_costs.py:98–140 | Inherited identity and missing-exit bias | Same ticker caps/issuer mapping; absent later price becomes 0% | Frozen reproduction; use strict repair coverage and optional legacy crosswalk. |
| quant/costs.py:45–57 | Unknown dropped or zero-filled | Filters unpriced held slots and uses zero fallback | New replay propagates unknown return and unknown carry without shrinking the denominator. |
| quant/ewom_live.py:138–170,199–209 | Historical period reconstruction uses ticker-only data | Price caps and latest issuer applied across months; legacy forward check publishes its original metric | Explicit offline repair entry point added. Default monthly publication and approved selection unchanged. |
| quant/phase6_earnings_exit.py:97–110; quant/earnings_exit.py:65–88,115 | Legacy issuer map, previous marks and zero fallback | Ticker selects CIK across dates; exit can use prior close or zero | Adjacent legacy study, flagged and not certified by this repair. |
| quant/phase7_ranked_v3.py:58; quant/phase8_ranked_guard.py:71; quant/phase9_strong_rising.py:137–138; quant/phase10_strong_but_down.py:67 | Inherited Phase 5 logic | Historical variants still consume the old preparer | Keep archived reports; provide verified separate archive for each comparable Ranked variant. Non-Ranked rules with a different cash policy need a separate adapter. |
| quant/phase8_events.py:51–54,93,155,204–214; quant/events.py:41–53 | Ticker event panels; gap crossed by fallback | Event returns walk back to a previous close or fall back to 0% | Separate event-study repair; no use of these outcomes in this comparison. |
| quant/pit_returns.py; quant/live_rank_replay.py | Existing strict contracts | Permanent IDs, explicit marks, terminal provenance, unknown carry | Reused by repair. No modifications to frozen modules. |

General SEC filing and event helpers exist, but a complete Form 25/8-K-to-security history and dated terminal-proceeds loader for this universe was not found. A Form 25 date is not automatically the last regular session or proof of the amount a holder recovered. Current Alpaca inactive records and the last SEC filing date do not prove the bounds of a historical listing.

## Build / data contract

The version 2 input is a JSON object. Use the shape produced by the test fixture as a starting point, then replace **every** synthetic value with verified evidence for a real run.

- Header: schema_version 2, mode archived or synthetic, rule_id, the full implementation_commit for the original selection rule, calendar_source, evaluated_at (with offset), price_basis (USD:adjustment_policy:anchor), benchmark_id, slots (default 20, maximum 20).
- securities: registry-issued security_id, issuer CIK, verified normalized share_class, first_session, optional last_session (inclusive), source. IDs stay stable when symbol, exchange or verified bounds are corrected. Do not derive the ID from the mutable dates.
- symbol_history: security_id, ticker, four-character exchange MIC, valid_from, optional valid_to, known_at timestamp, source, confidence verified or unverified. Multiple known overlapping claims map to unknown; no guess. Explicit archived IDs need sourced identity and verified listing bounds.
- sessions: sorted exchange session, open_at, close_at; complete and verified by the archive producer. Include early closes and the next rebalance open. Comparison does not synthesize a weekday calendar.
- marks: exact session, kind open/close, value, basis, available_at, source, and either an explicit security_id or ticker and exchange. Provide ascending dates per price stream and mark kind. An unresolved ticker, old mark beyond its verified listing, or duplicate does not supply a price for a successor.
- terminal_proceeds: verified permanent ID, basis, effective_at, available_at, value, source. A reported zero cancellation is valid; an assumed zero is not. Missing, future or differently based values stay unresolved.
- baskets: decision session, captured_at, source, ordered holdings with ID or ticker/exchange and optional dollar_volume. Optional ranked_universe supplies the archived contemporaneous score for each member of the full ranked population, for monthly Spearman IC; the runner does not fabricate scores or infer full coverage from the selected names. Original selections and the timestamp are evidence inputs, not outputs reconstructed after the fact.

The output records the input checksum, repair-source checksum, methodology, original rule revision and evidence, reason for every unresolved holding, coverage per period and total, measured net/carry if observable, terminal outcomes, and paired benchmark returns. A missing actual holding is never dropped, reweighted or converted to cash. A slot that was genuinely empty at capture stays cash according to the Ranked replay contract. A later known return does not retroactively restore lost carry. The two stress runs apply explicit hypothetical losses of 30% and 100% to unresolved slots, not to the benchmark and not to the measured output. These are scenarios, not lower bounds or validation verdicts.

### Legacy comparison and data needed

Optional inputs are the original report bytes and an operator-prepared schema-version-1 crosswalk. The crosswalk pins the immutable report SHA-256 and provides method, rule_id, mode, benchmark_id, price_basis, cost_model, return_definition, execution, and chronological periods with entry, exit, top10_net, top20_net, benchmark, and optional ic. Unknown values use null. Arithmetic deltas appear only for matching period windows and declared conventions (captured-open-to-open and net-vs-same-window-benchmark); a close-to-close legacy report gets a side-by-side summary without a false apples-to-apples delta. The surviving original verdict may be carried in as_published_verdict; the repaired run deliberately does not issue PASS/FAIL. Optional audit_trace with a source and observed truncation and zero-imputation rows provides counted evidence; absent traces remain unknown, not zero. Do not reconstruct a fake historical capture to satisfy the crosswalk.

Use a new path; neither command overwrites an existing report:

    python -m quant.ranked_repair /path/to/verified-ranked-v2.json --out /path/to/ranked-repaired-v2.json
    python -m quant.ewom_live --repair-only /path/to/verified-ranked-v2.json --repair-out /path/to/ranked-repaired-v2.json

For an aligned comparison, add:

    --legacy-report /path/to/frozen-original.json --legacy-crosswalk /path/to/legacy-crosswalk-v1.json

No subscription or credential is needed for the runner. It requires verified historical inputs, not plan upgrades. If the archive cannot establish coverage, the report remains incomplete. The existing scheduled publisher, research-rule documents, published snapshots and frozen result files stay unchanged. A migration to use this evidence in production needs a separate, approved cutover; this is not that migration.

## Pre-merge review: preserved legacy behavior

**Historical note for the offline repair as merged in #613.** It did not change the default legacy paths or certify the historical summary. See the follow-up below for the active-symbol guard. In Phase 3, Phase 4, Phase 5, and default EWOM, an inactive predecessor's `last_report + 365 days` cap is keyed to its ticker, so a current successor using the same symbol can lose valid bars. The latest-report `by_symbol` join can also misattribute older bars/fundamentals. Phase 3/4/5 reuse entry close when the next mark is absent (0%); default EWOM inherits Phase 4's fallback in its historical evaluation. The costs reducer can remove an unpriced carry from the holdings set or zero-fill an absent return for a selected name. The costs reducer itself does not apply the ticker cap. Leave these paths for reproducibility; any production cutover should be independently reviewed and tested against dated identity and missing-exit fixtures.

For this specific local Stooq U.S. daily ZIP, read-only NVDA split and AAPL cash-dividend checks distinguish the sampled OHLC from split-only prices. [NVIDIA's 10-for-1 split](https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-first-quarter-fiscal-2025) does not create a 10x jump. Across the November 2020 ex-date, the Stooq AAPL next-open/prior-close ratio, divided by the [raw-bar ratio](https://stockspricehistory.com/quotes/AAPL/history/2020-11-06), implies 17.42 bp of adjustment versus 17.25 bp implied by the [issuer's $0.205 cash dividend](https://www.apple.com/newsroom/2020/10/apple-reports-fourth-quarter-results/). This verifies ordinary-dividend handling in the sample, not a vendor-wide contract for special dividends, spin-offs, terminal proceeds, and all symbols. Do not add dividends again or mix price bases with SPY. The 633 MB ZIP, extracted data, and generated results stay outside Git. Stage by allowlist; have a reviewer reject any binary, bulk market file, or frozen artifact in the staged diff.

## 2016–2025 follow-on: reconstructed research only

After the captured December 2026 pilot, start with a small set of months spanning a reused ticker, a delisting, and a clean control. Freeze a separately versioned reconstruction rule, use only point-in-time listing eligibility and SEC acceptance information available by each simulated decision, and identify issuer + share class with dated listing and symbol aliases. A CIK identifies an issuer, not a share class; a reused ticker gets distinct security IDs for distinct securities. Use sourced terminal value when verified; last price and Form 25 dates alone do not demonstrate proceeds. Store the reconstructed selections and provenance as a separate research artifact, never as archived live captures. This CLI's archived-input mode is not a substitute for a distinctly labeled reconstruction adapter.

Count unresolved identity/universe membership, missing entry, missing exit/terminal value, and missing benchmark separately; report monthly counts and portfolio weights, known exit coverage, and unresolved issues that cannot even be counted from incomplete source records. For positions with verified entry and missing exit, keep original weights and show measured return as unknown plus separately labeled -30% and -100% exit-return scenarios. These are assumption tests, not observed returns or a confidence interval. Do not apply them as if missing-entry, identity, or benchmark gaps were verified positions. Compare to SPY only for matched sessions, adjustment basis and cost conventions. Expand to 120 months only if the pilot can account for missing evidence without survivorship shortcuts. Keep frozen reports and the January 2027 protocol unchanged; no retroactive validation claim.

## Follow-up: active-symbol guard, metadata and opt-in stresses

The shared cap guard now ignores an inactive issuer's cap if any pre-filter link row shows that symbol active. Unique inactive-only symbols keep their previous cap rule. The guard prevents truncating the active symbol; it does **not** resolve the old ticker-to-CIK join, stitch verified listing windows, or discover terminal proceeds. **Legacy 2016–2025 runs remain bounded diagnostics pending the new stress-bound run. Even after it finishes, its scenarios do not repair those results or establish a clean holdout.** Existing snapshots, reports and preregistration are frozen.

The monthly display exports a one-decimal percentile, the composite rounded to six decimals for inspection, and a one-based `scoreRank` corresponding to exact-composite `scoreOrder`. Sorting still uses the exact score and ticker tiebreak, with the live industry cap and 10-month SMA guard unchanged. Precision reduces display ties, not exact-score ties, and very large universes can still round a small number of percentile values to 100.0.

- **Industry parity:** the live selection excludes missing, blank and whitespace-only industry from selected slots (browse-only); historical v3 lets `None` bypass its industry limit and handles a blank string as a distinct industry key. The live output explicitly reports non-parity. Neither selection algorithm nor historic verdicts were rewritten.
- **Strong and rising rule note, not a preregistration edit:** `ni_growth` clips ratios to ±10.0 (±1,000%) and uses the signed limit when prior net income is nonpositive. That cap/recovery behavior was not specified in the frozen rule text. The separate Rising steadily monthly comparator rejects known nonpositive income but allows missing income; the main Strong and rising gate requires positive, rising known income and sufficient revenue growth. No thresholds or old results changed.
- **SEC timing is not fixed by this patch:** live NVIDIA Item 2.02 accession `0001045810-24-000113` is `2024-05-22T20:21:29.000Z` in submissions and [16:21:29 Eastern in EDGAR](https://www.sec.gov/Archives/edgar/data/1045810/000104581024000113/0001045810-24-000113-index.htm); Apple `0000320193-26-000020` is `2026-07-31T10:01:02.000Z` versus [06:01:02 Eastern](https://www.sec.gov/Archives/edgar/data/320193/000032019326000020/0000320193-26-000020-index.htm). `reaction_day` slices the serialized clock and anchors to filing date. A future fix should use verified accession-level acceptance in New York time and actual session closes, rejecting unresolved timestamp conventions. It must not reinterpret cached rows wholesale or rewrite frozen results.

### Run once locally

Use the existing authorized SEC and Alpaca market-data environment variables and cache; no new service is required. The commands print tagged JSON to stdout and do not write or compute a new frozen verdict. A run with a cold cache can still need the existing large SEC inputs and substantial time. No stress results are present until the commands actually run against those inputs.

```sh
python -m quant.phase4_test --cache cache --legacy-exit-stress
python -m quant.phase5_costs --cache cache --legacy-exit-stress
```

The baseline here is the **guarded** legacy ticker panel with its original zero fallback; it is not a reproduction of the older truncated reports. Collisions count distinct CIKs among eligible join candidates *before* `by_symbol` loses earlier rows. Truncation counts active symbols with an observed adjusted or raw bar beyond a blocked historical cap. Missing exits count eligible symbol/month observations with an entry and no next bar on the inputs of that test (including the Phase 5 priced panel; not all of them were held). Phase 4 compares holdout outcomes under −30% and −100% assumptions; Phase 5 overlays those losses on the original holdings, weights, costs and matched SPY windows. Phase 5 separately counts missing return keys for selected names with no demonstrable entry; those are not treated as verified entries and are not stressed. The scenarios are not observed returns, confidence bounds, or a new validation verdict.
