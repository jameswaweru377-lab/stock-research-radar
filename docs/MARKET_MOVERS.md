# Market Movers

Last updated: 2026-12-03
Page: /market-movers
API: /api/market-movers

## Consolidated ranking

- The canonical source is Alpaca's stock movers screener, `GET /v1beta1/screener/stocks/movers?top=10`. It uses consolidated SIP data and split-adjusted changes. The provider calculates the ranking and resets at the regular session open. [Provider documentation](https://docs.alpaca.markets/us/reference/movers-1).
- Keep the exact provider rank, price, change and percent change, including warrants or other tradable listed instruments. This is not a common-stock-only ranking. Asset metadata is optional and does not alter ranks. The screener does not supply volume or turnover; do not invent these or mix IEX observations into the ranking.
- Show the provider timestamp, not the retrieval time as the ranking timestamp. The browser refreshes every 10 seconds; server cache revalidates every 15 seconds. This is not an every-trade ranking. A regular-session response must have today's session date and be at most three minutes old. Prior-session results are allowed only while the regular session is closed. Invalid rows, duplicate symbols, incorrect ordering, or mismatched timestamps withhold the ranking.
- The existing IEX scanner remains available as a separately named internal adapter for research and tests; it is no longer the canonical ranking and must never masquerade as the US market-wide top movers.
- The owner-only API uses configured server-only Alpaca credentials. If screener access is restricted, report unavailable. Do not purchase subscriptions or relabel a single-exchange scan as consolidated.
- Name/classification and split checks for the returned securities are best-effort, bounded enrichment. Failure never erases the verified ranking. Momentum Radar uses the exact first ten gainers, and raw IEX signal inputs require verified common-stock classification and corporate actions. Missing or invalid data generates WAIT. The provider's ranking itself is split-adjusted.
- Ranking is descriptive, not an investment recommendation. Free full-market real-time quotes/candles are not implied by screener access; live paper inputs remain IEX.
