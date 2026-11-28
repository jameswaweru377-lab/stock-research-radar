# Data sources and coverage

## Current application mode

The screener uses bundled, clearly labeled demo research profiles for company descriptions and research notes. Optional server-side data adapters provide SEC fundamentals and Alpaca IEX latest trades when credentials are configured.

| View | State |
|---|---|
| Company names, sectors and research notes | Demo, 11 research profiles |
| SEC issuer mapping, company facts and periodic filings | SEC EDGAR endpoint; requires server-side SEC_USER_AGENT |
| Latest USD stock price | Optional Alpaca IEX snapshot; refreshes every 60 seconds in the screener when credentials are configured |
| Consolidated US market-wide quote | Not included in free IEX feed |
| 1d, 3d, 5d, 1m, 3m, 6m, 1y, 5y and 10y adjusted returns | Unavailable pending split/dividend-adjusted historical bars |
| Intraday history and premarket/after-hours | Not yet implemented |
| Technical indicators | Not yet implemented |
| Ownership and dilution | SEC facts/filings available as source material; structured analysis pending |
| Catalysts | Not yet implemented |
| USD/KES conversion | Unavailable |
| TradingView CSV imports | Not yet implemented |

## Source policy

SEC official JSON endpoints are used for issuer and reported filing facts only. SEC facts are accounting data, not stock quotes. The SEC endpoint requires a descriptive contactable `SEC_USER_AGENT` and uses bounded server-side caching.

Alpaca's optional quote adapter explicitly requests the IEX feed. This is a single-exchange feed, not the consolidated US tape. Prices retain their trade timestamps and are never replaced with demo values. Configure `ALPACA_API_KEY` and `ALPACA_API_SECRET` as server-only Vercel environment variables.

No automated TradingView, Yahoo Finance, or Google page scraping is used. TradingView's charting libraries require a separate market-data source; they do not provide one. See [market data](MARKET_DATA.md) and [SEC fundamentals](SEC_FUNDAMENTALS.md).
