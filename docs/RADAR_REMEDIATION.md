# Research integrity changes

Base ec95e8d77d1506d0897ce355f1d050c65e5758b9. The audit runner on f8031cb7ef317abd44a7317ff34e0b98c6f7fc29 was a synthetic control. No historical totals have been reissued. Git history identifies each implementation commit.

| Finding and source | Before | Current policy and test |
|---|---|---|
| Lab, chart and signal short trades, entry-notional.ts | 100 to 80 reported +25%, 100 to 120 reported −16.67% | entry-notional-v2 uses fixed capital divided by adverse entry price. +20% and −20% gross. With 6 and 15 bps, the first earns +19.90394% and +19.75964%. entry-notional.test.ts includes cash, fees, invalid fills and compounding. |
| cross-stock-walk-forward.ts | Different dates at 50% with 40 missing observations | Five shared dated blocks, eligibility requires all intervening sessions. dated-folds.test.ts. No retroactive performance claim. Existing horizon independence from #728 retained. |
| strategy-portfolio.ts | Carried marks looked flat | Internal carry remains diagnostic. Lab suppresses a simulation with missing marks. strategy-portfolio.test.ts includes adverse gap and stop-first controls. |
| Lab and chart benchmark | Buy and hold suggested continuous SPY exposure | Matched long has identical symbol, timestamps and costs. Long trades match mechanically. SPY supplies only regime labels. No matched windows means unavailable. |

No changes to authentication, billing or historical data. Lab and chart runs are transient. Treat any retained copy without v2 metadata as legacy, requiring its original inputs for verification. Paper signal history on older data is diagnostic. Return policy is separate from the long-only portfolio and does not alter its settings.

The UI requires IEX split bars and a retrieval boundary fixed before pagination. Strict dates use NYSE calendars for 2020–28. Offline arrays without a retrieval time keep the conservative last-bar exclusion and use shared observed dates, with no claim of complete calendar coverage. Calendar sources include [2020–22](https://ir.theice.com/press/news-details/2019/NYSE-Group-Announces-2020-2021-and-2022-Holiday-and-Early-Closings-Calendar/default.aspx), [2022–24](https://ir.theice.com/press/news-details/2021/NYSE-Group-Announces-2022-2023-and-2024-Holiday-and-Early-Closings-Calendar/default.aspx), [2023–25](https://ir.theice.com/press/news-details/2022/NYSE-Group-Announces-2023-2024-and-2025-Holiday-and-Early-Closings-Calendar/default.aspx) and [9 January 2025](https://ir.theice.com/press/news-details/2024/The-New-York-Stock-Exchange-Will-Close-Markets-on-January-9-to-Honor-the-Passing-of-Former-President-Jimmy-Carter-on-National-Day-of-Mourning/default.aspx). The live calendar supplies 2026–28. Prior results are not independently verified. No advice or real execution.

## Paper evidence v2

| Audit path | Initial reproduction | Current evidence |
|---|---|---|
| forward-test-server and paper-journal | 24 archived, 25 in state after replay. #727 still shared a late key. | paper-journal.test.ts covers 24 then 25, historical hole, interrupted publish, interleaved updates and conflict. Immutable SHA-addressed event history plus a conditional R2 head. The view replays the committed history. Unreachable revisions are safe to retain. |
| forward-test and live card | One SPY bar advanced a day and valued 25 at $249,985. A failed poll retained Live. | forward-test.test.tsx checks 1 of 25 with evidence and expiry/401. IEX 09:30 minute plus 15 minute delay, intended session only, independent daily report. One missing date withholds the portfolio. Full flat day model after 15 bps on $250,000 gives $249,625. |
| forward-signals | 2× volume score 3 in Lab but 2 on paper | Original OHLCV, identical 260-bar analysis limit. Missing volume blocks confluence. 6 versus 15 bps remains intentional. |
| split basis | A gap alone cannot establish a split | Same-session, proportional split-adjusted OHLC overlap, inverse volume. 4 for 3 and 2 for 1 controls. Conflicting restatements pause. No independently verified corporate action ledger. |

V1 files remain immutable and labelled unverified. Continuing a legacy launch requires explicit RADAR_PAPER_JOURNAL_V2=enabled. Roll back using the old reader without deleting v2. No migration run. V2 snapshots have an 8 MB ceiling. Confirm native R2 precondition behaviour in an isolated bucket before rollout. Daily results remain hypothetical bar-open simulations. Historical minute evidence, release timestamps and executions are unavailable. No retrospective certified fills, broker integration or reconstructed publication history. A minute observed in the owner view is transient.

## Rank evidence and dated momentum

| Finding | Old evidence | Current behavior and proof |
|---|---|---|
| Companies, phase4_test.py and ewom_live.py | 120 / 100 stayed +20% after a revised 110 | asof-v3 rebuilds both TTMs from accepted versions and records the accession set. Friday +20%, Monday +9.09%. Zero or negative prior unavailable. Next-session holidays checked by test_rank_evidence.py. |
| Rank cohort | Four industry values displayed as local | Market fallback with cohort size and flag for each part. Five permits industry. No cap, buffer or trend weight change. |
| Eligibility | Adjusted $4 excluded raw $8 and the reverse | Raw price and liquidity, exact exchange dates with SPY. Missing basis refuses. #730 split corrections and separate publication-aware replay remain. The explicitly frozen pre-calendar Python path remains a historical diagnostic only. |
| Rising steadily | 200 observations passed, 50% called full year | 253 closes on catalog sessions, 50% excludes last 21 sessions, +10% last block and +65% full period. momentum-leaders.test.ts and radar-coverage.test.ts. Unknown profit remains eligible under original rules. |
| Historical momentum | Current frames could turn June +4 into −7 | radar-asof.mjs uses dated issuer/class membership and prior New York date acceptances. Later amendment produces −7 only in August. Missing final mark or benchmark blocks publication. Verified zero proceeds remain possible. |

Run node scripts/radar-asof.check.mjs and node --experimental-strip-types scripts/research-momentum-backtest.mjs --self-test. The historical runner requires RADAR_ASOF_FILE, a local asof-v3 JSON evidence package with dated listings (symbol, securityId, cik, shareClass, exchange, from, through), filing facts as in the check, calendarSource, listingSource, ordered sessions, rawClose indexed by securityId and date and optional sourced split-basis terminal records. No such production package was available. Reused symbols require disambiguation upstream. A version label alone does not independently establish completeness. Missing dates, unsupported SEC facts or unresolved proceeds must never certify a legacy study. Live SEC frames describe current data only.

Earlier notes remain unchanged. +56/+52 and +34/+8 are prior cost-model comparisons. +23/+24 remains unreconciled. +72/+38 reflects exploratory trend selection. +1.34 points per month and −6.7% are documentary results only. No new performance assertion is supported without preserved inputs, costs, publication dates, holdout and methodology. Retrospective score-only top 20, capped current selection, retained buffered basket and post-publication replay have distinct meanings.

## Chart context and Why Moving

| Finding | Prior behavior | Proof and limitation |
|---|---|---|
| chart-map and use-radar-chart-series | #729 marked a lone minute as partial 101/99. The level path could add IEX to SIP. | chart-map.test.ts now withholds incomplete, duplicate or shifted intervals. Complete 15-minute fixture gives 115/85. Sixty contiguous minutes give 160/40. A full 15-minute candle counts. Range and VWAP use delayed SIP cutoff only. |
| VWAP | Missing observations could still yield a line | Known regular session prefix and positive volumes required. Weighted 99 and 101 at 10 and 30 shares gives 100.50. Missing provider VWAP is a labelled typical-price approximation. No live map in replay. |
| why-moving and why-moving.server | Finance-chief citation passed a $9B contract story | why-moving.test.ts and why-moving.server.test.ts reject topic, issuer, amount, time and quotation substitutions, E99 and unsupported certainty. Five successive 1.91% changes round to 9.9%. The displayed reason remains unverified. Narrow typed release chronology may be shown separately. Cache namespace v3 and revalidation, default local handling, no new AI requests. |

A valid 60-minute plus VWAP experiment needs a separate preregistration, a single authorized free minute feed and adjustment basis, exchange calendar, no-trade versus gap evidence, original receipt timestamps, provider VWAP and volumes, a defined signal time, subsequent fillable quotes, costs, independent holdout and missing-data rules. Historical replay does not establish these prerequisites. No such experiment was run.

### Opening ledger follow-up

Daily bars alone no longer qualify a journal for model fills. Replay requires corroborating 09:30 IEX split-adjusted minute price, positive volume, prior receipt before that open, exact session and verified overlap. The previous day and the opening minute have independent receipt times. The existing daily invocation can retrieve one batch for the newest unresolved session and one older date to repair a gap. No additional interval polling. This supersedes the original Phase 2 daily-only limitation for future v2 observations. It does not recover pre-launch, late-received or legacy execution evidence. No broker execution is implied. Incomplete evidence withholds affected symbols and the total, even if the observed daily count reaches 25.

The owner-route fixture in opening.test.ts checks one SPY observation for 25 orders, zero completed days, a failed provider and a launch exactly at the opening boundary. paper-journal.test.ts adds mismatched prices, an opening a minute late, replay, a missed decision and two fully evidenced sessions at $249,625 after one 15 bps purchase.

### Verification and release notes

No automatic rollout. Review all stacked changes together. Merging to main deploys. No opt-in setting has been applied. Sidecar v3 uses raw same-session turnover. V2 readers retain the original basis. The historical research CLI now refuses an incomplete evidence package. Any scheduled use needs the preserved input and a reviewed publication plan first. Current quotes use the indicated feed, observation time and immediately prior session. The displayed maximum ages during regular hours are three minutes for IEX and eighteen for delayed SIP. These freshness limits do not affect rankings. Pagination exhaustion blocks a Lab report. The daily journal never treats new evidence as a correction to a frozen legacy observation.

| Change | GitHub implementation | Focused checks |
|---|---|---|
| Entry notional, aggregates | ebe0bde50c9fb61fad7f0cc3f4f7f153b528771e | npx vitest run entry-notional strategy-portfolio |
| Dated Lab, matched long | 78fb724f22d3c86d1ebc33b96f9bab35e2bf4146 | npx vitest run dated-folds cross-stock-history |
| Archive, poll and signal fidelity | 5bb758c414f81244d93e8bc3d146334da6f23d0b and a3e646dd24d95644ed5004cb2d2fdbb0c4762e51 | npx vitest run paper-journal forward-test forward-signals forward-movers |
| Companies and Rising | 03f0a58affccc8c3c872c5fb807a0105f5a9faa2 | python -m pytest quant -q and npx vitest run radar-coverage momentum ranked |
| Historical exit and issuer adapter | 565d3acdc585c711f738bf5e2cd1a06487f5f4cd | node scripts/radar-asof.check.mjs and the momentum self-test |
| SIP coverage and replay | 5f8673f3350d7ad3093c5646f89e9f73439dbbd3 | npx vitest run chart-map radar-price-chart |
| Why Moving | 5cc256c41ee7b33b0e9e1b025d37152ab5872857 | npx vitest run why-moving why-view why-bottom-line |
| Opening ledger | 36cfb4aecf474e7f8ce877c199105fe403f53a0b | npx vitest run paper-journal forward-test |
| Turnover and Today | 6b42d9283b5a9056e2a40beda8346a206497f3cd | test_ewom_capture.py, test_rank_evidence.py, api/momentum/today/route.test.ts |
| Provider truncation and date guards | d3a9d43681529a8f21c922dcb5ba04e0a111eb1b | npx vitest run dated-folds cross-stock-history |

The local Cloudflare R2 emulator rejected duplicate create and stale ETag writes and allowed a matching ETag update. Native storage, licensed history coverage, independent corporate action completeness, pre-existing publication clocks and actual executions remain unverified. Calendar support is bounded. Earlier dates in legacy Python diagnostic paths have only weekday handling. No survivorship-free claim is supported.

### Ranking and historical comparisons

The Ranked explanation lists the recorded comparison scope, count and fallback for each available part. Older missing groups remain unknown. The comparison tray uses the 11 months before the ranking month. The portfolio note reflects the industry cap and top-40 retention rule. Run npx vitest run src/app/ranked/page.test.tsx ranked-compare.

The asof-v3 historical diagnostic keeps the original 15 valid observations in 20 sessions for turnover. Only dates inside the listing window count. A newly liquid stock can join the market comparison before it has 253 sessions for trend. The synthetic test exposes the former 2 versus correct 3 eligible names. This is a coverage correction and does not change the live rule. The CLI rejects missing listed histories, unresolved monthly marks, unavailable raw eligibility prices and missing comparison months. Cost comparisons require actual turnover for trades and returns for the next holdings. A sale does not need a future return for the stock sold. A regime switch needs a known market state. Incomplete paired thresholds and undersized bootstrap samples cannot produce a performance decision. Run node scripts/radar-asof.check.mjs and node --experimental-strip-types scripts/research-momentum-backtest.mjs --self-test. The synthetic holdout tests arithmetic only. Data availability and the external calendar still require independent proof before historical publication.
