# Data sources and coverage

## Current application mode

The screener still uses the bundled, clearly labeled demo research profiles. The SEC fundamentals endpoint is a separate server-side Phase 2 adapter and does not yet replace demo screener data.

| View | State |
|---|---|
| Company names, sectors and research notes | Demo, 11 research profiles |
| SEC issuer mapping, company facts and recent periodic filings | Server endpoint after SEC User-Agent configuration |
| USD quotes and market status | Unavailable |
| 1d, 3d, 5d, 1m, 3m, 6m, 1y, 5y and 10y returns | Unavailable |
| Intraday, premarket and after-hours | Unavailable |
| Technical indicators, ownership/dilution and catalysts | Unavailable |
| USD/KES conversion | Unavailable |
| TradingView CSV imports | Not yet implemented |

## Source policy

SEC official JSON endpoints are used for issuer and reported filing facts only. SEC facts are accounting data, not stock quotes. The server endpoint requires a descriptive contactable `SEC_USER_AGENT`, uses bounded server-side caching, and must respect SEC fair-access rules. No automated TradingView, Yahoo Finance, or Google page scraping is used. TradingView CSV import will be opt-in.

See [SEC fundamentals](SEC_FUNDAMENTALS.md) for endpoint behavior and migration notes.
