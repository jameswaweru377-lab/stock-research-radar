# Crypto markets: weekend research

The owner approved a separate read-only crypto market on 2026-12-05 for testing outside US stock hours. Open Markets → Cryptocurrencies or /crypto-markets. Each symbol links to its dedicated chart at /chart/crypto/BTC-USD (or the corresponding supported pair).

- Four initial verified pairs: BTC/USD, ETH/USD, SOL/USD, AVAX/USD. This is a monitored set, not the complete crypto universe or a consolidated feed.
- Alpaca US spot market data, using the existing server-only ALPACA_API_KEY and ALPACA_API_SECRET. No paid upgrade, additional service, new credentials, or order access.
- The owner-only API checks private-site mode, same-origin requests, exactly one access cookie, and Supabase owner identity. It makes requests only to the fixed Alpaca API host and rejects redirects, with no raw credentials returned.
- One batched snapshots request per 10-second visible-page refresh on the list; dedicated chart pages also request one bounded selected-pair chart. Hidden tabs pause. Requests do not overlap; provider 429 triggers a one-minute cooldown. No cron, subscription or persistent background ingestion.
- Midpoint and timestamp are shown separately from the last actual trade. A quote more than 120 seconds old is stale. UTC day change uses a verified previous UTC daily close and a current quote; missing or stale returns are unavailable. Prices are in USD.
- 1 tick, 1s, 5s and 15s charts use actual trades, up to 2,000 observations over the latest 15 minutes; empty intervals are not fabricated. 1m, 5m, 15m and 1h charts use bounded provider bars, which may contain quote midpoints even if no trade occurred. Less than full coverage is displayed honestly. No claims of continuous tick availability or full market coverage.
- Crypto volume is fractional. Stock session schedules, equity float, whole-share volume tests and calibrated equity signal thresholds do not apply. This page deliberately does not enable crypto trading or issue buy/sell signals.
- Provider references: https://docs.alpaca.markets/us/docs/crypto-pricing-data ; https://docs.alpaca.markets/us/reference/cryptosnapshots-1 ; https://docs.alpaca.markets/us/reference/cryptobars-1 ; https://docs.alpaca.markets/us/docs/historical-crypto-data-1 .
