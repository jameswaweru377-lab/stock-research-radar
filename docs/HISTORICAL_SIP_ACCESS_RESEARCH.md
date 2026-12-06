# Historical SIP access probe

December 5, 2026. PR #155 remains draft and unqualified. No production change.

Read-only connected Alpaca API requests succeeded for explicit `sip` and `iex` feeds, AAPL and NVDA, raw 1-minute bars, November 5 2026 14:30–15:29:59 UTC. Both returned 60 bars per symbol, no further pages.

| Symbol | SIP volume | IEX volume | SIP trades | IEX trades |
|---|---:|---:|---:|---:|
| AAPL | 17004973 | 693210 | 329084 | 14225 |
| NVDA | 74301707 | 3376452 | 1271161 | 34490 |

Explicit SIP historical quotes for AAPL also succeeded, first 100 quotes at the open (truncated sample), across eight exchange codes. Raw market data not committed. The connected account entitlement is verified; deployment credentials are not independently verified.

Repeat using project credentials: `node scripts/probe-historical-sip.mjs`. Script syntax checked locally; direct authenticated script execution remains unverified because deployment credentials are unavailable locally. Official reference: https://docs.alpaca.markets/us/v1.1/docs/market-data-faq

Next: obtain native five-minute SIP bars with separate provenance, compare matched stock/session coverage and historical quote-based execution assumptions; then independently reproduce relative-volume opening-range breakout against existing baselines. No silent fallback to IEX and no mixing feed volumes. Free live IEX streaming unchanged. The 15-minute restriction concerns recent consolidated SIP data, not live IEX. Access testing does not satisfy profitability gates or establish live execution quality.
