# Market Movers

Last updated: 2026-12-03
Page: /market-movers
API: /api/market-movers

## Consolidated ranking

- The canonical source is Alpaca's stock movers screener, `GET /v1beta1/screener/stocks/movers?top=50`. It uses consolidated SIP data and split-adjusted changes. The provider calculates the ranking and resets at the regular session open. [Provider documentation](https://docs.alpaca.markets/us/reference/movers-1).
- Default view filters the first 50 provider gainers and losers to the first ten verified common stocks. The alternate All ranked view preserves the exact unfiltered provider top ten, including warrants and other listed instruments. Unknown classifications are excluded from the common-stock view; coverage can be fewer than ten. The screener does not supply volume or turnover; do not invent these or mix IEX observations into the ranking.
- Show the provider timestamp, not the retrieval time as the ranking timestamp. The browser refreshes every 10 seconds; server cache revalidates every 15 seconds. This is not an every-trade ranking. A regular-session response must have today's session date and be at most three minutes old. Prior-session results are allowed only while the regular session is closed. Invalid rows, duplicate symbols, incorrect ordering, or mismatched timestamps withhold the ranking.
- The existing IEX scanner remains available as a separately named internal adapter for research and tests; it is no longer the canonical ranking and must never masquerade as the US market-wide top movers.
- The owner-only API uses configured server-only Alpaca credentials. If screener access is restricted, report unavailable. Do not purchase subscriptions or relabel a single-exchange scan as consolidated.
- Name/classification and split checks for the returned securities are best-effort, bounded enrichment. Failure never erases the verified ranking. Momentum Radar uses the first ten verified common-stock gainers, and raw IEX signal inputs require verified common-stock classification and corporate actions. Missing or invalid data generates WAIT. The provider's ranking itself is split-adjusted.
- Ranking is descriptive, not an investment recommendation. Free full-market real-time quotes/candles are not implied by screener access; live paper inputs remain IEX.

## Stocks $5 and under

The table shows up to 200 matches from its existing completed-session snapshot. The default is nearest to the one-year low first; click Last close, Last day, Above 1-year low or Below 1-year high to sort the full snapshot before pagination. A second click reverses the signed numeric order; missing values stay last. No data-provider refresh or eligibility change is made by sorting.
