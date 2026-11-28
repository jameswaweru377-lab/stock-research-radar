# Phase 1 data coverage

The source selector defaults to the bundled demo provider. It performs zero network requests and holds 11 profiles. The ticker list and research notes are illustrative and do not claim current exchange or filing coverage. Published market metrics would be in USD by default.

| View | State |
|---|---|
| Company names, sectors and research notes | Demo, 11 profiles |
| USD quotes and market status | Unavailable |
| 1d, 3d, 5d, 1m, 3m, 6m, 1y, 5y and 10y returns | Unavailable, 0 of 11 profiles |
| Intraday, premarket and after-hours | Unavailable |
| Financial statements, ownership, dilution and catalysts | Unavailable |
| USD/KES rate | Unavailable |
| TradingView CSV imports | Inactive in this release |

The company pages link to the official SEC EDGAR search. Phase 2 adds EDGAR ingestion using a descriptive, contactable User-Agent, throttling below the SEC limit, caching, and handling of amended filings. Drizzle migrations and PostgreSQL require an authorized free database.

Phase 3 validates price source permissions before connecting an adapter and adds voluntary TradingView CSV ingestion separately from automated price data. Imported samples do not define the full US market. Price calculations require a known adjustment basis and comparable dates. There are no scheduled refreshes or background polling in Phase 1.
