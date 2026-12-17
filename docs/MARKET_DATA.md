# Market data integration

## Current provider

The optional quote adapter uses Alpaca's US stock snapshots endpoint with the explicit `feed=iex` parameter. The free Basic market-data plan provides IEX data, not the consolidated SIP feed. IEX is one exchange, so prices may differ from consolidated market-wide prices and a symbol can have no recent IEX trade. The UI therefore labels the source and timestamp and never fills missing prices with demo values.

Configure server-only `ALPACA_API_KEY` and `ALPACA_API_SECRET` in the Vercel project environment. Without both values, `GET /api/market/quotes` returns an unavailable response and the screener continues to show unavailable prices.

## Refresh behavior

The screener requests all current research symbols in one batch, capped at 30, then refreshes every 60 seconds while the browser tab is visible. Returning to the tab triggers an immediate refresh. Requests bypass browser and CDN caches. A failed refresh preserves the last received values but marks the feed stale. No credentials are sent to the browser.

This is a polling interval, not a promise that the underlying IEX feed will produce a new trade every minute. Outside regular trading or when no eligible IEX trade occurs, the timestamp and price can remain unchanged.

## TradingView

TradingView widgets do not expose a general market-data API for a custom app. TradingView's own documentation says its charting libraries do not contain market data and require a separate data source. The application must not scrape TradingView pages, hidden endpoints, or feeds. If we later use TradingView Lightweight Charts for visualization, it will render data from the approved provider above; it will not be treated as the source of prices.

## Limitations and next steps

- Current free-feed coverage is IEX, not consolidated US exchange coverage.
- The quote adapter (`/api/market/quotes`) provides the latest eligible trade and previous daily close; it does not yet supply full historical bars, corporate-action-adjusted returns, or pre/post-market data. Chart history and extended-hours bars come from the separate chart routes; see DATA_SOURCES.md.
- Keep the provider behind this server adapter so a licensed source can replace it without changing the UI.
- Verify the exact Alpaca account's data entitlements and applicable personal-use terms before enabling a public or multi-user deployment.
