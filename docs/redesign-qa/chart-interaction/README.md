# Chart interactions QA (Task 3)

Inspected the live one-minute [CCTG](https://www.tradingview.com/chart/?symbol=NASDAQ%3ACCTG) and [BTC/USD](https://www.tradingview.com/chart/?symbol=BITSTAMP%3ABTCUSD) reference charts at 1363 × 936. The references use different venues; exact OHLC/quotes are not expected to coincide. Radar retains its sidebar, original theme and icons, with a read-only quote strip.

Screenshots below were captured in local Chromium with intercepted API responses from actual Alpaca SIP CCTG minute/daily bars (Dec 4, 2026 US session) and Alpaca US BTC/USD minute bars (Dec 6) and the captured top-of-book quote (17:24:22 UTC). The test clock was pinned to the captured quote time and advanced to test staleness. Authenticated production data, risk and streaming services were not simulated as successful; unavailable states are expected in this harness. No production deployment or settings change was made.

| Viewport | CCTG | BTC/USD |
|---|---|---|
| 1353 × 680 | [chart](cctg-1353.jpg) | [chart](btc-1353.jpg) |
| 1366 × 768 | [chart](cctg-1366.jpg) | [chart](btc-1366.jpg) |
| 1440 × 900 | [chart](cctg-1440.jpg) | [chart](btc-1440.jpg) |
| 390 × 844 | [chart](cctg-390.jpg) | [chart](btc-390.jpg) |

- [Stock overview](cctg-overview-1440.jpg): grey pre-/after-hours shading and lines, $12.15 completed SIP close, $11.11 after hours (−8.52% from close, actual raw price $11.1148).
- Empty future space and scroll-to-latest button: [CCTG](cctg-future-1366.jpg), [BTC/USD](btc-future-1366.jpg).
- [Browser measurements and interaction results](measurements.json): no document scroll at all four sizes; actual user-input pan triggers one older-history request per symbol even while further input occurs. The viewport can become completely empty without synthesizing candles. The latest button restores the chart. Crypto quote strip disappears after 15 seconds; the closed stock shows no quote strip.
- Older history uses native provider timeframes (not second/tick/range/synthetic 2-day intervals), 500 bars per page, one in-flight request, one-hour server cache, and 12,000 loaded bars per chart to protect browser memory. Provider history starts no earlier than 2016. Empty windows can be advanced on a subsequent pan. No universe scans or per-row quote requests.
- Extended-hours observations use one selected symbol and delayed SIP only; extended prices are separate from the official completed close. Overnight BOATS observations, when present, remain separately sourced.
- Existing production baseline: [health workflow](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/47677335530), success, 48 page loads.
