# Data sources and coverage

## Current application mode

The screener uses bundled, clearly labeled demo research profiles for company descriptions and research notes. Optional server-side data adapters provide SEC fundamentals and Alpaca IEX latest trades when credentials are configured.

| View | State |
|---|---|
| Company names, sectors and research notes | Demo, 20 research profiles |
| SEC issuer mapping, company facts and periodic filings | SEC EDGAR endpoint; requires server-side SEC_USER_AGENT |
| Latest USD stock price | Optional Alpaca IEX snapshot; refreshes every 60 seconds in the screener when credentials are configured |
| Consolidated US market-wide quote | Not included in free IEX feed |
| Studio historical returns | Completed-session IEX split-adjusted history, where validated; excludes dividends |
| Intraday history and premarket/after-hours | Owner-only chart route (`/api/market/chart`): IEX, delayed SIP (up to 15 minutes) and BOATS overnight bars, each labelled with its feed and delay |
| Technical indicators | Studio moving averages, RSI, ATR, MACD and relative volume, where validated |
| Share count | Comparable actual reported counts, where validated; not definitive split-adjusted dilution |
| Top story today | Owner-only bounded Alpaca scan (72 hours), Finnhub general news (7 days) only if no eligible current Alpaca story. Hard headline eligibility: tracked issuer concrete catalyst or concrete US macro/trade/sector event. Routine commentary, unrelated world news, promotional articles and unsupported ticker links are excluded. Current stories outrank older eligible stories (labelled Latest available); otherwise empty. Top Story refresh/cache 10 minutes during regular/pre-/after-market, 30 minutes otherwise; Finnhub general news successful cache 15 minutes. No price, score or alert changes. |
| Stock News tab | Owner-only listed-symbol news, filtered before display by issuer and concrete potential catalyst. Alpaca (72 hours, up to 50 scanned and 12 eligible displayed) first; Finnhub (7 days, up to 12 normalized reports) only when fewer than two distinct recent confirmed primary catalysts or none high-priority. CEO departures are high priority. Shared five-minute Alpaca symbol cache with Why moving; Why moving evaluates primary sufficiency against its observed move window. Existing shared Finnhub quota and cache remain. The secondary feed may contain unique headlines that are not checked when primary coverage is sufficient; the tab explicitly labels that case. Headline-only classification does not establish price impact. |
| Catalysts | Recent SEC reports; bounded opt-in while-open Alpaca news monitoring; separately sourced issuer announcements |
| Earnings calendar | Optional Alpha Vantage estimated report-date CSV; off by default; known tracked symbols only |
| USD/KES conversion | Optional daily rate from ExchangeRate-API (`/api/exchange-rate`); KES views show "unavailable" when the rate cannot be fetched |
| CSV imports | Explicit local historical CSV import |
| Wider issuer directory | SEC ticker/exchange associations, search on demand; not a ranked universe |
| Daily discovery | Up to 40 rotating non-curated SEC associations with a dated aligned IEX/SPY price comparison; no implied common-share eligibility |

## Source policy

SEC official JSON endpoints are used for issuer and reported filing facts only. SEC facts are accounting data, not stock quotes. The SEC endpoint requires a descriptive contactable `SEC_USER_AGENT` and uses bounded server-side caching.

Alpaca's optional quote adapter explicitly requests the IEX feed. This is a single-exchange feed, not the consolidated US tape. Prices retain their trade timestamps and are never replaced with demo values. Configure `ALPACA_API_KEY` and `ALPACA_API_SECRET` as server-only Vercel environment variables.

No automated TradingView, Yahoo Finance, or Google page scraping is used. TradingView's charting libraries require a separate market-data source; they do not provide one. See [market data](MARKET_DATA.md) and [SEC fundamentals](SEC_FUNDAMENTALS.md).

News filtering is local/server-side because upstream providers do not offer a detailed catalyst-topic filter. Provider requests stay bounded; Finnhub retains the existing shared 100/day and 20/minute application limits (UTC), not a separate per-feature guaranteed allocation. Luna rejects promotional headlines and non-material editorial noise before AI review, preserving confirmed material evidence. The independent research monitor retains its original freshness/alert safeguards. No new services or API spending.
