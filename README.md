# Stock Research Radar

A personal US equity research workspace. Phase 1 includes a filterable screener, 11 research profiles, company detail pages, a browser watchlist, saved filters, theme selection and a data coverage matrix.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No credentials or database are required for Phase 1.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

The production health check is `GET /api/health`. GitHub Actions runs type checking, lint, unit tests and the build on pull requests and on pushes to `main`.

Company names, sectors and research questions are a hand-curated **demo** seed. No numeric market or company financial data is bundled. See [data sources](docs/DATA_SOURCES.md) and [deployment](docs/DEPLOYMENT.md).

Research only. No brokerage access, orders or transfers. Past performance does not predict future returns.
