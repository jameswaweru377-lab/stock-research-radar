# Stock Research Radar

A personal US equity research workspace. Phase 1 includes a filterable screener, 11 research profiles, company detail pages, a browser watchlist, saved filters, theme selection and a data coverage matrix. Phase 2 adds SEC EDGAR fundamentals and an optional Alpaca IEX quote adapter. Phase 3 replaces the static 11-company list with the full SEC EDGAR company ticker file (searchable by symbol or name) once a monitored `SEC_USER_AGENT` is configured; without it, the app falls back to the original 11-profile demo seed.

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

With a configured `SEC_USER_AGENT`, company names come from the full SEC company ticker file; sectors and hand-written research questions remain specific to the original 11-profile demo seed and show "Unavailable" for other companies. Market prices and reported financial facts are separate sourced datasets with timestamps and provenance. See [data sources](docs/DATA_SOURCES.md), [market data](docs/MARKET_DATA.md), [SEC fundamentals](docs/SEC_FUNDAMENTALS.md), and [deployment](docs/DEPLOYMENT.md).

Research only. No brokerage access, orders or transfers. Past performance does not predict future returns.

## Research workspace and strategy lab

The research board organizes the 11 bundled profiles into user-managed stages and local notes. The responsive screener supports a table or card layout. Watchlists, screens and research notes remain browser-local.

The `/strategy-lab` page reads the reproducible **synthetic-only** Python demo report. It is not a real-market backtest, a trading interface or evidence of profitability. See [quantitative research setup and limitations](docs/QUANT_RESEARCH.md).

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest quant.test_quant -v
python -m quant --approve-demo
```

Live execution remains disabled. The offline command requires no provider credentials or external services.

## Historical research and paper workspace

- `/history`: inspect an explicit user-authorized USD daily CSV without uploading it to a server. A bounded provider export is optional. It requires `ALPACA_HISTORY_ENABLED=true` plus the existing server-only market-data credentials. Do not expose the endpoint on an unprotected public deployment; review provider permissions and free quota before enabling it.
- `/portfolio`: browser-local simulated ledger and human-confirmed hypothetical fills. This is not a broker connection.
- `/reports`: user-triggered research digest, with unavailable or stale sources labeled. No nightly scheduler or background push is enabled.
- Install the web app from a compatible browser. Browser-only data is device/origin-specific, not synchronized or backed up.
- [Historical quantitative research](docs/HISTORICAL_RESEARCH.md) describes offline walk-forward evaluation and its evidence limitations.

Run all Python tests (including the optional FastAPI API):

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r backend-requirements.txt
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s quant -t . -p 'test_*.py' -v
```

See [backend API](docs/BACKEND.md) and [database foundation](docs/DATABASE.md). The Railway service and Supabase project exist, but no deployment, migration, authentication or data synchronization is enabled in this release.

Before any real-market evaluation, supply licensed point-in-time observations and benchmark coverage. The bundled fixture only demonstrates calculations. No real trading, funds or brokerage credentials are involved.

## Market evidence, session review and private account

- `/market-data`: browser-local corporate-action evidence, source dates and exact split reconciliation. No credential-free broad US equities feed has been verified.
- `/market-analysis`: explicitly bounded historical regime and price/volume rankings based on supplied authorized daily bars. Breadth applies only to the supplied comparable sample.
- `/nightly`: manual import of a dated session review produced by `python -m quant.nightly` from an explicit exchange calendar and authorized inputs. There is no automatic scheduler or live signal.
- `/notifications`: opt-in local report and paper-risk notices; browser/OS delivery requires permission. Background push and the native Flutter build remain disabled.
- `/account`: optional authenticated, manually confirmed watchlist and research-note backup/restore. No brokerage, ledger or historical file sync.
- `/data-coverage`: bounded configuration health and evidence limitations.

Supabase: both database migrations were applied atomically to the existing Free project and the owner-isolation smoke test passed with all fixtures rolled back. Vercel is configured with the project URL and **publishable** key, not a privileged service key. A private, confirmed user account must be created by the project owner before authenticated sync can be verified. See [database setup](docs/DATABASE.md).

Railway: the portable Python API is ready locally, with non-root Docker deployment configuration and read-only health check. No Railway deployment was activated because the actual workspace plan and usage could not be verified; see [deployment safeguards](docs/RAILWAY_DEPLOY.md).

SEC requests use a shared per-process request-start limiter (four per second), bounded transient retries and contact validation. The instance-local limiter is not a cross-instance guarantee: keep the feed disabled until an operator confirms fair-access capacity and provides a monitored contact.
