# Radar advanced chart workspace

The stock and crypto routes share an original responsive chart workbench. Use the symbol navigator to open a stock ticker or an available USD crypto pair. On narrow screens the navigator sits below the plot; Focus chart expands the workspace and Escape exits focus.

## Chart controls

- Select a supported feed interval or a historical range. The range operates on the available observations, anchored to the last observed candle, not an assurance of continuous calendar coverage. All means all loaded bars. The stock regular-session button is different from the trailing one-day range.
- Candles, OHLC bars, line, area and calculated Heikin-Ashi visual modes. The OHLC and volume readout and CSV always show actual source bars, not Heikin-Ashi values.
- Linear, logarithmic and percentage axes (percentage relative to the first visible close); EAT, UTC and New York time labels.
- Drag to pan, use the arrow and zoom controls or chart keyboard arrows / plus / minus. Shift+wheel pans; Ctrl/Cmd+wheel zooms. Touch supports horizontal drag and pinch; normal vertical scrolling remains available. Fit all and Latest reset the viewport.
- SMA 20, EMA 20/50, Bollinger Bands (20, 2 standard deviations), Wilder RSI 14, MACD (12, 26, 9), and an optional SMC structure overlay. SMC highlights confirmed swing breaks (BOS/CHoCH), liquidity sweeps, three-candle fair-value gaps and approximate displacement order-block levels. The companion chart analysis panel reports EMA 9/20, RSI 14, relative volume and a transparent directional evidence score. It excludes the newest potentially forming bar and labels evidence, not trade instructions. These rules are heuristic research hypotheses, not calibrated probabilities or guaranteed signals. The indicator series use available actual closes, with no fabricated warm-up values. Indicators are based on the selected bar interval, not necessarily trading days. RSI and MACD have separate panes.
- Drawing tools: select a trend line, horizontal level, vertical marker, price zone, measurement or Fibonacci retracement, then drag or tap as directed. Undo/redo, hide and clear are supported. Drawings and chart preferences persist in this browser; annotations are scoped to symbol and interval. A drawing is an analytical annotation, not an order or prediction.
- Historical replay freezes a copy of the loaded observations. Play, pause, step and seek advance through actual historical bars; end replay returns to the current feed. Replay is explicitly labelled and is not live market simulation.
- CSV exports loaded source OHLCV; Save image exports the visible SVG chart.

## Data limits

No new market-data provider, subscription, brokerage integration or higher-frequency API polling is enabled. Stocks retain Alpaca IEX (not consolidated tape); cryptocurrency retains Alpaca US crypto. The crypto chart has bounded provider history and its current WebSocket transport may fall back to REST. Stock feeds pause outside the US market session. Missing prices, omitted observation gaps and indicator warm-up remain visible as such. Advanced commercial charting products' private features, community indicators, order execution, market depth and full-market data coverage are not implemented.

## Radar Pro visual design

The approved chart-first workspace uses native Radar black/white themes, a full-width instrument strip, shared symbol and interval command bar, icon-based drawing palette (horizontal on small screens), large chart, and historical range and scale controls below it. The collapsible Research list uses saved symbols and existing Alpaca IEX/US crypto snapshots, never mock prices. Dated stock observations are labelled; regular-session percentages require verified prior closes, and stale crypto changes are unavailable. The quote list requests at most 30 unique stock symbols per batch, refreshes at most once per minute only during the regular session after its initial snapshot, and pauses when hidden. The standalone crypto list refreshes at most once per minute; the crypto chart reuses its existing quote payload. No new dependency or paid service is introduced.


## Evidence-based strategy validation

Every stock chart includes a historical validation panel for four explicit rule sets: EMA 9/20 plus RSI 14 trend, candlestick reversal patterns, SMC structure events, and the combined chart-confluence score. The panel evaluates minute, hour and daily OHLCV bars only; tick and second intervals are excluded from this first study.

The replay is chronological. For each historical signal, only bars available through that bar's close are used. The simulated entry occurs at the next bar's open and the exit occurs after 5, 15 or 30 subsequent observed bars. The newest loaded bar is excluded because it may still be forming. A strategy cannot open another simulated position until its previous horizon has completed.

The report separates the first 70% of history from the final 30% held-out out-of-sample segment. The holdout is not used to select or tune thresholds. Reported measures include sample count, long/short counts, win rate, average net return per trade, profit factor, compounded return, maximum drawdown, signal coverage and matched-window buy-and-hold return. The default execution-friction assumption is 6 basis points per side, applied adversely to both entry and exit. It is a configurable model assumption in the engine, not a claim about actual broker fees or fills.

This is a screening backtest, not a full execution simulator. It does not yet model stop-losses, intrabar order sequencing, market impact, queue position, halts, borrow availability, short-sale restrictions, corporate-action cash flows or all venue fees. Results are symbol- and interval-specific. Fewer than 30 held-out trades are preliminary. A win rate is a historical sample statistic, not a probability forecast. Do not promote a signal to a live trade rule until it has adequate out-of-sample samples, walk-forward replication across multiple symbols and regimes, and paper-trading validation.

## Stock split markers

Price charts stay split-adjusted. Both the stock page chart and the full chart workspace mark each split on its ex-date ("10-for-1 split", "1-for-100 reverse split") and say "Past prices adjusted for splits." under the chart, with the split dates. When a company did any reverse split in the last five years, a warning chip shows (for example "3 reverse splits since 2020"), because old adjusted prices then look far higher than they traded and owners usually lost heavily.

Source: Alpaca `/v1/corporate-actions` (`types=forward_split,reverse_split`, from 2000), through the owner-only route `/api/market/splits`, with the same free market-data key as the charts. Answers are kept in memory for 12 hours (10 minutes after a failure). A second page or an unreadable record marks the list as possibly incomplete.

## Opening range and session VWAP

The 15-minute opening range is labelled `(partial)` unless every interval from 09:30 to 09:45 New York is
present. The provider omits intervals with no trades, so a quiet minute and a feed gap look the same.

Session VWAP is for display only. It uses regular-hours SIP bars at least 15 minutes old, is marked `≈` when a
bar lacks provider VWAP (typical price is used), and does not check for missing bars. No strategy or backtest
reads it.

A 60-minute opening range with VWAP is **not** testable with the current simulator. A later, separately approved
simulation would need: a preregistered rule; a 60-minute range built from 1-minute bars with verified interval
coverage (or trade data); VWAP computed point in time from the same feed; exits at a stop, target or the session
close instead of a fixed bar count, with early closes; and fills and costs from quotes, not bar opens.
