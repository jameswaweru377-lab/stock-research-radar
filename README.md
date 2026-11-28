# Stock Research Radar

A personal US equity research workspace. Phase 1 includes a filterable screener, 11 research profiles, company detail pages, a browser watchlist, saved filters, theme selection and a data coverage matrix. Phase 2 adds SEC EDGAR fundamentals and an optional Alpaca IEX quote adapter.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000.

Copy `.env.example` to `.env.local` and configure server-only values only when you have the corresponding provider accounts:

- `SEC_USER_AGENT`: an identifiable app name and monitored contact email for SEC EDGAR requests.
- `ALPACA_API_KEY` and `ALPACA_API_SECRET`: optional Alpaca market-data credentials. The screener requests the IEX feed and refreshes every 60 seconds while visible.

No credentials are required to run the demo screener. Without provider credentials, affected data remains explicitly unavailable; the app does not substitute invented prices or financial metrics.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

The production health check is `GET /api/health`. GitHub Actions runs type checking, lint, unit tests and the build on pull requests and pushes to `main`.

Company names, sectors and research questions remain a hand-curated demo seed. Market prices and reported financial facts are separate sourced datasets with timestamps and provenance. See [data sources](docs/DATA_SOURCES.md), [market data](docs/MARKET_DATA.md), [SEC fundamentals](docs/SEC_FUNDAMENTALS.md), and [deployment](docs/DEPLOYMENT.md).

Research only. No brokerage access, orders or transfers. Past performance does not predict future returns.
