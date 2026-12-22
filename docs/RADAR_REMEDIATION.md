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
