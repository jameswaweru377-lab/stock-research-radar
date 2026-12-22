# Cross-stock walk-forward validation

The Strategy Lab includes an owner-authenticated cross-stock research panel. It requests up to 25 user-selected US tickers from Alpaca's multi-symbol historical bars endpoint, using split-adjusted daily bars from the IEX feed. The default list is a reproducible sample, not a complete or survivorship-free US universe. Users can edit the list.

## Evaluation design

- Five years of daily history are requested, with pagination bounded to four provider pages.
- The IEX panel filters by completed exchange sessions at request start. Undated test arrays drop the newest bar.
- Each symbol needs at least 250 ordered, valid completed OHLCV bars. All symbols are then aligned to their common overlapping date range, and any symbol with fewer than 250 bars in that shared window is excluded.
- The first 50% of the shared overlapping history warms the indicators. No model parameters are fitted to this period.
- The next five chronological, non-overlapping 10% blocks are evaluated as forward test folds.
- Strategy definitions and thresholds are fixed before all folds. There is no optimization against the test folds.
- A signal is evaluated at the completed daily close, entered at the next daily open and exited at the close after 5, 15 or 30 consecutive exchange sessions.
- Each holding period uses every signal whose exit fits inside its own fold, so a period's result does not change with which other periods are tested. Before 21 Dec 2026 the longest period cut the last signals of the shorter ones; 5- and 15-day figures shown before then can differ.
- A new position for the same symbol and strategy is not opened until the prior holding period exits.
- The default execution-friction assumption is 6 basis points per side, applied adversely to both entry and exit.
- Matched long results use the same entry/exit dates and the same friction assumption.

## Report interpretation

The summary reports trade count, win rate, average net return per trade (expectancy), profit factor, positive test-fold count, positive-symbol count, matched long average, and the worst single-symbol drawdown. The summary's compounded return is the equal-weight average of each active symbol's compounded trade return, not a simulated portfolio equity curve. Per-symbol rows expose each symbol's own sample and return.

A strategy is marked low-sample when it has fewer than 100 test trades or fewer than 10 symbols with trades. Low-sample output is descriptive and must not be presented as a validated edge.

## Limitations

- Alpaca IEX is not consolidated SIP data. Thinly traded stocks may have missing or less representative observations.
- The sample universe is user-selected and subject to survivorship and selection bias. Delisted securities are not automatically included.
- This first pass uses daily bars only. It does not validate intraday execution.
- The engine does not model market impact, queue position, halts, short borrow availability, short-sale restrictions, all fees, or tax.
- Fold and symbol breadth are stability diagnostics, not a probability of future success.
- This is a fixed-rule forward evaluation, not parameter-learning walk-forward optimization. Any future tuning requires a separate nested validation design so parameter selection never sees the final test data.

Do not use these results as live order instructions. Require adequate samples, broader survivorship-aware universes, multiple market regimes, sensitivity analysis and paper-trading replication before promoting any rule.
