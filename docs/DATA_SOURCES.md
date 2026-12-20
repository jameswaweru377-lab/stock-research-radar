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
| Top story today | Owner-only selection across the existing bounded Alpaca scan (72 hours) and one Finnhub general news category (7 days), independently available. Only headlines describing qualifying financial, corporate, economic or market events enter selection; routine notices, speculation and unrelated headlines are excluded. Geopolitical headlines need a stated market move or concrete economic disruption. Current 24-hour qualifying news first by headline importance, recency and watchlist relevance; otherwise newest older qualifying headline, marked Latest available with actual publication time. If no qualifying story exists, show the existing empty state. Headline relevance is a conservative editorial heuristic, not verified price impact. Deduplication by headline/URL; existing flags, caches and shared quota apply. No scoring or alert changes. |
| Stock News tab | Owner-only, on opening a listed symbol: Alpaca (72 hours, up to 12 headlines) and Finnhub (7 days, up to 12 issuer-linked headlines), filtered by explicit issuer mention and headline-only potential catalyst rules (earnings, regulatory, corporate, analyst, commercial and operational events); excludes routine price commentary and stock-picking lists. Alpaca checks up to 50 already retrieved rows for up to 12 eligible stories; Finnhub remains bounded to 12. Deduplicated and ordered by publish time. Actual market impact is not verified; legitimate events may be missed. Existing provider flags, shared Finnhub free quota and five-minute caches apply. Independent availability states; no scores or alerts. |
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
