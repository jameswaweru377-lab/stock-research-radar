# Top 10 market mover paper monitor (v1)

## Scope and status

Experimental, research-only first implementation of the signal engine discussed on 3 December 2026. It is embedded at the top of the existing Momentum Radar page, using the existing Market Movers gainers ranking, without changing the research shortlist, holdings, paper portfolio, broker integration or persisted market-wide scanner.

No broker orders, personalized alerts, paid subscriptions, or AI requests are used. The existing private owner session is required for the new read-only API. The new rules are **not historically calibrated or proven profitable**. BUY, STRONG BUY, HOLD, SELL and STRONG SELL are always labeled paper signals. HOLD and invalidation refer only to an in-page hypothetical reference, not actual holdings.

## Data path

- Market Movers uses the consolidated SIP stock screener, preserving provider order and timestamp. The default and paper monitor use the top ten verified common-stock gainers among the first fifty candidates. The alternate all-securities view preserves the exact provider top ten including warrants and ETFs. Paper signals use separate IEX observations. Missing classification, split verification, snapshots or candles keep the rank visible while signals remain WAIT. The provider ranking cache revalidates every 15 seconds; the Market Movers page polls every 10 seconds.
- One bounded batched snapshot request for the top 10 uses the existing server-only Alpaca credentials and IEX. The visible page targets one request every two seconds (plus network time); an in-process cache deduplicates concurrent requests within that interval. The local evaluator runs once per second and reevaluates on each received response. This is **REST sampling, not a WebSocket or consolidated market tick stream**.
- A bounded, cached 1-minute historical bar request retrieves the current regular session; up to 80 prior completed regular-session minutes seed indicators. Current and warmup requests are independent. Previous-session and unfinished bars never form current-session patterns or VWAP. No extrapolated candles or fake prices. Batched current bars cache refreshes every 60s; actual candle-close age is checked; warmup cache refreshes hourly.
- Market closure (including exchange holidays, early closes, daylight saving time) stops automatic sampling. A hidden tab pauses sampling and aborts in-flight browser requests. Errors trigger a 30-second backoff. Missing or older-than-15s trades/quotes, crossed quotes, outdated candle, wide spread above 100 bps, price below $1, split uncertainty, ambiguous corporate-action coverage and out-of-order data cause WAIT. A symbol missing consecutive history remains WAIT.
- This is a bounded current-top-ten verified common-stock monitor only. No monitoring outside that ranking, no background worker when the page is closed, no persistence of paper references across reload, and no send of notification. Later: dedicated existing-service shared WebSocket consumer, measured latency, durable transition history, and active paper references outside the movers list.
- The free Alpaca plan is single-venue IEX, not consolidated SIP. See https://docs.alpaca.markets/us/docs/real-time-stock-pricing-data and https://docs.alpaca.markets/us/docs/market-data-faq. The consolidated screener is queried with the configured account only, and access is not guaranteed by the free live-quote plan. Monitor total quota and platform compute before leaving the page open all session. No plan upgrades.

## Rule mathematics (candidate thresholds)

The user-provided creator's publicly accessible captions inspired candidate hypotheses, not proven edges. Every rule uses observed, completed 1-minute bars, and the final decision is conditioned on distinct, fresh IEX trade samples and spread/price gates. Strategies are deliberately defined independently; indicator agreement is not a calibrated probability.

1. Volume breakout (reference post 7623405145455430932): current close exceeds maximum high (or falls below minimum low) of up to preceding 15 available contiguous current-session bars, with latest bar volume / arithmetic mean of up to 20 preceding bars >=1.5. This is a **recent-bar volume ratio**, not same-time-of-day relative volume.
2. EMA/RSI pullback (7676589060764306708): EMA9 above EMA20, intrabar low <= EMA9, bullish close > EMA9, Wilder RSI14 >50, recent-bar volume ratio >=1.2; mirror bearish. EMA uses alpha 2/(n+1), seeded from first warmup close. RSI uses Wilder averages of gains/losses.
3. FVG retest (7708135281668476180): three closed bars create bullish gap L[t]>H[t-2] of size >=0.1 ATR14, middle bullish displacement >=0.8 ATR. Only a later first retest into the zone and close back above zone is a candidate; intermediate touches or invalidation reject it. Mirror bearish.
4. Liquidity sweep with structure break (7668422686498147605): penultimate bar sweeps preceding five-bar low, closes above it; last completed bar closes above the sweep high and last three antecedent highs. Mirror bearish. This observes price action, not institutional intent.
5. MACD cross (7604193329475095829): MACD=EMA12-EMA26, signal=EMA9(MACD), histogram=MACD-signal. Histogram crosses above zero, price above EMA20, volume ratio >=1.2. Mirror bearish, at least 35 observed indicator bars.

ATR14 uses Wilder RMA of true range max(H-L, abs(H-prev close), abs(L-prev close)). Session VWAP is explicitly an observed IEX OHLCV approximation: sum(typical price*volume)/sum(volume), where typical price=(H+L+C)/3. Prior-session bars seed indicators; session VWAP and patterns use only current bars. Long/short patterns never cross the session boundary.

Decision layer: bullish/bearish closed strategy match plus price strength/weakness in a roughly 5-20s measured window closest to 10 seconds, at least +/-0.1%, price relative to the closed price and EMA9. Two distinct observed trade timestamps confirm the directional state; duplicate samples cannot advance confirmation. Multiple strategy families (price structure and trend indicators) plus price on appropriate side of EMA20 yield the stronger label, not a statistical confidence percentage. Overextension is price greater than VWAP by max(3% of VWAP, 2.5 ATR): no new entry. A paper reference stores signal price and invalidation (max of price-1.5ATR and valid preceding support below price); it is not a fill. Crossing its invalidation with valid fresh data changes to paper STRONG SELL immediately. Existing intact reference can display HOLD. WAIT is used when data or conditions are insufficient.

## Verification and release stages

- Pure engine fixtures test causal closed bars, warmup isolation, breakout, confirmation hysteresis, repeat timestamps, hold, invalidation, overextension, stale quotes, new session reset.
- Adapter fixtures verify bounded top 10 ranking, IEX requests, closed session pause, stale trade, split caution, prior-date rejection and provider failure.
- API verifies owner auth, no parameter injection, duplicate cookie rejection, cross-origin rejection and no-store response.
- UI fixtures verify plain-language action, reason, trade age, ranked change and honest missing price.
- Before any live decision support: record real provider replay timestamps and spread/slippage; perform out-of-sample, point-in-time tests on the actual top-mover universe and multiple market regimes; compare costs and baseline, including false positives, follow-through, net expectancy and maximum adverse excursion; evaluate quote coverage and runtime limits. The earlier small false-breakout pilot was negative after assumed costs and is not validation of these five rules. No probability percentage is shown. No real-money recommendations are activated.

## Phase 2 additions

The monitor includes an expandable, newest-first history of up to 30 action transitions from the current page session, with UTC timestamps and reasons. Repeated polls are not new events. Initial WAIT is suppressed. A previously active stock that leaves the ranking is marked UNTRACKED; the paper reference is not persisted or followed outside the ranking. The history is not a current recommendation, has no external alerts and resets on page reload or a new regular session.

The offline research replay runner is described in [PAPER_MOMENTUM_REPLAY.md](PAPER_MOMENTUM_REPLAY.md). Its first real-data pilot found no completed hypothetical long round trips; no performance claim or rule promotion is justified.

## Session recovery and empty-board prevention

The independent scheduled IEX scanner is separate from the top-ten page-visible monitor. Its scan status and counts explain whether persisted ingestion completed, was partial, or has not run. The page-visible monitor uses verified common-stock Market Movers.

A page opened before the regular session now automatically schedules its next request just after the next exchange opening bell (calendar-aware, including holidays and early closes). No Alpaca requests are made while closed. Returning to a visible tab immediately rechecks the session; regular-session sampling resumes without a manual refresh. If a previously verified same-session ranking temporarily becomes unavailable, its symbols and daily-change ranking remain visible, explicitly marked last verified with the original ranking timestamp. All trade/quote/candle inputs are cleared and the labels remain WAIT. No prior-session ranking is carried forward, and authorization failure clears the in-memory view. A direct link to Market Movers remains available when the monitor has no rows. This does not bypass data-quality checks or run the scheduled scan from the browser.
