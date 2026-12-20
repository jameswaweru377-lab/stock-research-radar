# Stock Research Radar — agent instructions

## Mission
A private, owner-only, mobile-friendly US-stock research website for a Kenyan individual investor. It is a **separate project** from `PesaTrack`. It screens listed US equities, explains fundamentals/technicals/risks, tracks catalysts and watchlists, and makes research provenance obvious. It **never** places trades, requests brokerage credentials, or claims to predict returns.

The site is live on Cloudflare Workers, and **merging to `main` deploys to production**. The original design spec, MVP plan and `docs/CODEX_BUILD_PROMPT.md` are history (they describe a public Vercel/Neon site); read them only for the intent behind a feature.

## Hard constraints
- **No new spend.** The only approved exceptions are the existing Cloudflare Workers Paid plan (US$5/month base) and the existing Luna API within its already approved usage and budget. Keep Supabase and other services on their free tiers. Ask the owner before incurring any new charge, overage, additional paid API usage, upgrade, trial, paid add-on, or domain purchase. Do not enter a card or change an existing plan without approval.
- Use legitimate data only. SEC `data.sec.gov`/EDGAR APIs and bulk archives are permitted subject to SEC Fair Access (contactable descriptive User-Agent, request throttling, retries, caching). Do not automate TradingView/Yahoo/Google page scraping against terms, evade access barriers, or simulate real-time prices with stale data. CSV import is opt-in.
- SEC facts are accounting facts, not stock quotes. Unavailable pricing, intraday and pre-/after-market moves must display `Unavailable` with provenance and timestamps; never invent numbers. Data gaps sort last, never as zero.
- Never touch PesaTrack or IBKR/Hisa accounts. No autonomous trading, financial transactions, order submission, or individualized buy alerts.
- No secrets, production credentials, personal identifiers, brokerage details or private watchlist content in Git. Add new setting names to `.env.example`; keep values in server-only env vars and API keys out of client bundles.
- Responsive, accessible mobile-first UI; honor dark/light theme, Kenyan shilling conversion as an **optional sourced rate** (no hardcoded live exchange rate), and show prices in USD by default.
- Prefer small dependencies and clean module interfaces. Never claim a test, CI or deployment result without evidence for the exact commit.

## Engineering workflow
1. Work on a feature branch and open a pull request; prefer small reviewable commits. Never overwrite user changes.
2. Run the checks CI runs (`.github/workflows/ci.yml`, Node 24, Python 3.12): `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `node scripts/check-migration-names.mjs`, `python -m pytest quant -q`.
3. Merge only when the owner has authorized merging that change and CI is green, because merging is a production deploy. Apply database migrations and add settings **before** merging the code that needs them. Release steps: `docs/RELEASE_PROCESS.md`; rollback and recovery: `docs/IF_THE_SITE_BREAKS.md`.
4. Migrations are `drizzle/NNNN_snake_case.sql` with the next free number; published migrations are immutable.
5. Record `source`, `asOf`, `retrievedAt`, `status`, `adjustmentMethod` and error/coverage state for all computed metrics. Demo fixtures must be unmistakably labeled demo; no mock market prices in production.
6. Tests must cover missing prices, split-adjusted returns, stale data, currency conversion unavailability, SEC duplicate amended filings, empty watchlist, and SQL injection/security boundaries where the change touches them.
7. Document data-provider coverage, refresh limits, financial disclaimers, and all manual one-time integration steps.

## Research and backtests
- Before the first run of a strategy test, commit `docs/<NAME>_PREREGISTRATION.md` with the rule, universe, dates, benchmark, costs and decision rule. Append results below it; never edit the rule after seeing results.
- Signals use only data known at the signal time (prior close, next-open fill), split-adjusted, with costs and survivorship stated. Label in-sample results as in-sample.
- `quant/` is an offline synthetic-demo harness (`docs/QUANT_RESEARCH.md`) and stays labeled that way.

## Budget and deployment gotchas
- Three Workers: the app (`wrangler.jsonc`), `workers/market-listings`, `workers/market-stream`. Check the limits of the configured plan and stay within the existing approved spend: batch work, cache in R2, and bound every query, loop and fan-out. Avoid high-frequency ingestion.
- `workers/market-listings` sets `cpu_ms = 30000`, which the existing Workers Paid plan supports. Do not assume it will work on Free or add paid-only settings that would increase cost without approval.
- App Worker dashboard variables persist (`keep_vars`). `RADAR_SEC_ASSOCIATIONS_ENABLED` is rewritten on every listings deploy by `scripts/bootstrap-market-listings.mjs`; change it there, not in the dashboard.
- Many docs predate the Cloudflare move and disagree about Vercel's role. When a doc and the code disagree, the code wins; fix the doc in the same pull request.

## Where to look
| Task | Read first |
| --- | --- |
| Data providers and their limits | `docs/DATA_SOURCES.md` |
| Database and migration history | `docs/DATABASE.md`, `docs/MIGRATION_LEDGER.md` |
| Sign-in and the private site | `docs/PRIVATE_SITE_AUTH.md` |
| A strategy already tested | `docs/*_PREREGISTRATION.md` |

## AI usage and token efficiency

Efficiency is a preference, not permission to skip any mandatory rule, review, test, approval, or privacy/security safeguard.

| Tier | Claude | OpenAI / Codex | Use |
| --- | --- | --- | --- |
| Lightweight | Haiku | lightest current model | Targeted lookups, filtered logs, simple edits and tests. |
| Default | Sonnet, medium effort | default current model | Normal features, bug fixes, multi-file edits, routine PR reviews. |
| High-risk | Opus (Fable only when exceptional) | strongest current model | Architecture, financial maths, concurrency, auth, migrations. |

- Use the lowest tier and effort that does the task safely; escalate when the work needs it. Never claim a model switch the runtime has not confirmed.
- Read targeted files and line ranges. Skip `node_modules/`, `.next/`, `.open-next/`, large market-data CSV/JSON/R2 snapshots, lockfiles, build output and full Worker logs unless relevant.
- After two failed attempts at one fix, re-diagnose the root cause instead of repeating it.
- Finish with: what changed, CI result for the exact head commit, PR link, and what is still unverified.
- Keep the existing Luna API within its approved usage and budget. Do not enable paid extra usage or change account settings to reduce AI usage.
