# Full-chart workspace QA

Six Chromium captures at viewport sizes 1353×680, 1366×768 and 1440×900 for each route: CCTG and BTC/USD. Images are JPEGs in this directory. `measurements.json` records DOM measurements for all six. The app sidebar is 216px, toolbar 38px, drawing rail 52px, right rail 45px, details panel 300px, range bar 32px and paper row 32px including its 1px divider. Page scroll dimensions equal viewport dimensions in all six captures. The OHLC legend is a single visual line, and the paper tab was expanded and collapsed in each route's smallest snapshot.

These are local development captures with intercepted API responses containing genuine historical observations returned by Alpaca, not production or live-stream screenshots. No user account data or live keys are recorded. The CCTG exchange fallback reads US because the local Markets snapshot binding is unavailable; production uses the selected symbol's snapshot exchange. Crypto's quote and stream are deliberately unavailable in local QA, so its stale state is visible.

## CCTG, December 4, 2026

Alpaca SIP minute history for the regular session returned 256 observed candles, 76 with identical OHLC (real trades, not synthetic candles). The final regular minute at 20:59 UTC had OHLC 12.49 / 12.76 / 12.1506 / 12.76. The separate official daily SIP close was 12.15. The reference chart viewed in the browser also differed from its official session close (minute close 12.16). The chart preserves verified OHLC and displays a separate official-close tag when these values differ. It does not rewrite candle data or silently change the official SIP quote.

Reference CCTG was inspected in a browser, but the available reference viewport did not support the requested exact dimensions. The screenshots here are Radar-only, not pixel-matched side-by-side TradingView captures. The retained Radar sidebar, theme and icons are deliberate.

## Deployment

No deployment or merge is performed by this draft. Production 48/48 health and real-time reconnect require verification on the deployed review version, with the private-session credentials and production snapshot bindings.
