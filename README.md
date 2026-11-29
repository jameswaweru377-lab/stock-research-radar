# Stock Research Radar

A personal US equity research workspace. Phase 1 includes a filterable screener, 20 research profiles, company detail pages, a browser watchlist, saved filters, theme selection and a data coverage matrix. Phase 2 adds SEC EDGAR fundamentals and an optional Alpaca IEX quote adapter.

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

## Research workspace and strategy lab

The research board organizes the 20 bundled profiles into user-managed stages and local notes. The responsive screener supports a table or card layout. Watchlists, screens and research notes remain browser-local.

The `/strategy-lab` page reads the reproducible **synthetic-only** Python demo report. It is not a real-market backtest, a trading interface or evidence of profitability. See [quantitative research setup and limitations](docs/QUANT_RESEARCH.md).

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest quant.test_quant -v
python -m quant --approve-demo
```

Live execution remains disabled. The offline command requires no provider credentials or external services.

## Historical research and paper workspace

- `/history`: inspect an explicit user-authorized USD daily CSV without uploading it to a server. A bounded provider export is optional. It requires `ALPACA_HISTORY_ENABLED=true` plus the existing server-only market-data credentials. Do not expose the endpoint on an unprotected public deployment; review provider permissions and free quota before enabling it.
- `/portfolio`: browser-local simulated ledger and human-confirmed hypothetical fills. This is not a broker connection.
- `/reports`: user-triggered research digest and scheduled public report archive, with unavailable or stale sources labeled. Background push is prepared but requires owner activation.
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
- `/nightly`: manual import of a dated session review produced by `python -m quant.nightly` from an explicit exchange calendar and authorized inputs. This manual Python import is separate from the scheduled Studio public digest and is not a live signal.
- `/notifications`: opt-in local report and paper-risk notices; browser/OS delivery requires permission. Background push requires verified owner consent and server configuration. The native Flutter build remains future work.
- `/account`: optional authenticated, manually confirmed watchlist and research-note backup/restore. No brokerage, ledger or historical file sync.
- `/data-coverage`: bounded configuration health and evidence limitations.

Supabase: both database migrations were applied atomically to the existing Free project and the owner-isolation smoke test passed with all fixtures rolled back. Vercel is configured with the project URL and **publishable** key, not a privileged service key. A private, confirmed user account must be created by the project owner before authenticated sync can be verified. See [database setup](docs/DATABASE.md).

Railway: the portable Python API is ready locally, with non-root Docker deployment configuration and read-only health check. No Railway deployment was activated because the actual workspace plan and usage could not be verified; see [deployment safeguards](docs/RAILWAY_DEPLOY.md).

SEC requests use a shared per-process request-start limiter (four per second), bounded transient retries and contact validation. The instance-local limiter is not a cross-instance guarantee: keep the feed disabled until an operator confirms fair-access capacity and provides a monitored contact.


## Research Studio

The overview automatically loads completed-session, split-adjusted IEX price history, SEC filing evidence, a bounded Alpaca news check and a SPY market proxy for the 20 curated research profiles. It uses an explainable, unvalidated research-priority rubric rather than a buy recommendation. Missing evidence or a potentially material news event withholds the score. News can be delayed, incomplete and capped; the app is not a real-time market surveillance system. Historical returns exclude dividends. Deep-navy and light modes are available.

Production can archive a small public research report once daily after New York midnight through the token-protected cron route. See [nightly analysis](docs/NIGHTLY_ANALYSIS.md). Private paper-trading data is not archived by this job. The Strategy Lab remains explicitly research-only; connected evaluation requires a verified owner and matching private server credentials. Live execution stays disabled.

### Research intelligence phase

See [research intelligence](docs/RESEARCH_INTELLIGENCE.md) and [technical validation](docs/TECHNICAL_VALIDATION.md). The website uses deterministic, sourced explanations by default. To try the optional local AI analyst, export an evidence brief from a company detail page. Only after configuring an offline, already installed local Ollama model and confirming it cannot use cloud inference, run locally with Node 24:

```sh
NODE_ENV=development RADAR_LOCAL_ANALYST_ENABLED=true RADAR_LOCAL_ANALYST_OFFLINE_CONFIRMED=true RADAR_LOCAL_ANALYST_MODEL=llama3.2:3b node src/lib/studio/local-analyst.ts exported-brief.json
```

This optional tool selects existing evidence statements only; it cannot change scores or submit orders. Hosted model inference remains disabled.


### Discovery, official events and prospective validation

- The Advanced menu and Screener link to `/discover`. Search a cached SEC ticker/exchange association directory beyond the 20 fully researched profiles; discovery is not market-wide analysis, an instrument-type guarantee or a buy list.
- Company pages display source-linked recent official reports, verified share counts where comparable, banking-specific financial evidence and a small expiring primary-source event calendar.
- The Studio withholds rankings when selected recent SEC current-report topics need review. Delayed or incomplete source coverage remains possible.
- The optional browser-local AI analyst attempts native on-device model inference only after an explicit request and validates its response against identified evidence. Unsupported browsers continue to use deterministic analysis.
- The scheduled public report archive may now freeze contemporary scores before future returns occur. Strategy Lab reports aggregate 5- and 20-observed-session outcomes only as real observations mature. No retrospective composite-score results are implied.
- Owner-only Web Push is opt-in; it remains unavailable until server keys, authenticated consent and an actual device are verified. No new recurring service or paid inference is enabled.

See [implementation and limitations](docs/RESEARCH_DISCOVERY_AND_VALIDATION.md), [prospective score validation](docs/PROSPECTIVE_SCORE_VALIDATION.md), and [notification setup](docs/NOTIFICATIONS_MOBILE.md).


### Bounded market monitoring and validation

- **Market discovery** (`/market-discovery`): the prior completed session's consolidated SIP split-adjusted price comparison with SPY for every eligible SEC exchange association, including curated companies. No fixed rotating subset. Deeper research selects up to 20 new eligible issuers from that scan. Every association is not necessarily a common share. The daily cache is warmed by an authenticated 06:00 UTC (09:00 Kenya) cron, with an on-demand fallback. The SEC catalog may omit listings, OTC and unverified mappings; the scan reports missing observations explicitly. Historical SIP queries exclude the current New York date and require no paid upgrade.
- **Earnings calendar** (`/calendar`): primary issuer announcements and a separate optional three-month estimated-date provider. The latter is disabled without `RADAR_EARNINGS_CALENDAR_ENABLED=true`, an authorized server-only `ALPHA_VANTAGE_API_KEY`, and confirmed free-plan terms. It displays only known tracked research symbols, not verified market-wide coverage. Dates can change.
- **Latest developments**: optional while-open checks at roughly one-minute intervals for the existing curated cohort. Shared caching, cooldown, bounded responses and failure backoff protect the free feed. Incomplete or potentially material news pauses affected research rankings; this does not establish immediate price impact or unattended monitoring.
- **Device readiness**: browser-local inference diagnostics distinguish actual validated output from model availability. Web Push diagnostics and in-page previews do not prove device delivery. Keep existing owner, server keys and device consent requirements.
- **Score validation**: prospective captured-date coverage, pending and measured outcomes, data gaps and band counts make validation progress visible. Scores remain provisional. The existing 90-session archive is rolling and cannot establish long-run evidence beyond its retention, and later prices are fetched on demand.

All features retain the research/paper-only scope and no-cost policy. Daily cache coalescing is not a distributed atomic quota lock; simultaneous cold instances may duplicate bounded requests. Do not enable optional providers without checking quota and license terms. A configured calendar, supported local AI model, actual device delivery, and sufficient prospective observations require separate verification.

### Overview intraday risk monitor

The visible Overview refreshes deeper research every three minutes (shared cache), automatically checks news about once per minute, and checks the server-selected research pool's split-adjusted IEX five-minute bars about once per minute during expected regular US trading hours. The price guard pauses ranking on a 5% 30-minute decline, 8% 60-minute decline or 8% recent drawdown; these are conservative review triggers, not trading signals. Detected price flags stay paused for up to 24 hours in the current browser session. Missing/stale intraday evidence during expected trading hours withholds a ranking. The regular-hours clock is weekday-based, not a holiday calendar; missing holiday observations remain unavailable. IEX covers only one exchange, and news coverage is limited. Checks stop when the page is hidden or closed; Vercel Hobby does not support minute cron jobs. The market-wide consolidated historical discovery remains daily. No paid service or trading action is introduced.
