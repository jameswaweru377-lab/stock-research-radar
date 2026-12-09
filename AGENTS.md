# Stock Research Radar — agent instructions

## Mission
Build a personal, mobile-friendly US-stock research website for a Kenyan individual investor. It is a **separate project** from `PesaTrack`. It screens listed US equities, explains fundamentals/technicals/risks, tracks catalysts and watchlists, and makes research provenance obvious. It **never** places trades, requests brokerage credentials, or claims to predict returns.

Read `docs/superpowers/specs/2026-11-28-stock-radar-design.md`, `docs/superpowers/plans/2026-11-28-stock-radar-mvp.md`, and `docs/CODEX_BUILD_PROMPT.md` before implementing. The specification controls scope; the plan controls the first deliverable.

## Hard constraints
- Spend **US$0**: no trials, charges, paid APIs, premium addons, upgrades, paid domain, or card entry. Never automatically accept a billed service. Vercel Hobby and compatible no-cost PostgreSQL tier only; if unavailable, stop at a functional local/demo mode and report the blocker.
- Use legitimate data only. SEC `data.sec.gov`/EDGAR APIs and bulk archives are permitted subject to SEC Fair Access (contactable descriptive User-Agent, request throttling, retries, caching). Do not automate TradingView/Yahoo/Google page scraping against terms, evade access barriers, or simulate real-time prices with stale data. CSV import is opt-in.
- SEC facts are accounting facts, not stock quotes. Unavailable pricing, intraday and pre-/after-market moves must display `Unavailable` with provenance and timestamps; never invent numbers.
- Use a dedicated new repository; never touch PesaTrack or IBKR/Hisa accounts. No autonomous trading, financial transactions, order submission, or individualized buy alerts.
- No secrets, production credentials, personal identifiers, brokerage details or private watchlist content in Git. Use `.env.example`, server-only env vars, and public sample fixtures. Do not expose API keys to client bundles.
- Responsive, accessible mobile-first UI; honor dark/light theme, Kenyan shilling conversion as an **optional sourced rate** (no hardcoded live exchange rate), and show prices in USD by default.
- Prefer small dependencies and clean module interfaces. Code reviews, typecheck, unit tests, accessibility basics, and production build before deployment. Do not claim a test passed without actual evidence.

## Engineering workflow
1. Work on a feature branch; prefer small reviewable commits and a pull request. Never overwrite user changes.
2. Establish a working, honest Phase-1 MVP before broadening coverage. No mock market prices in production. Demo fixtures must be unmistakably labeled demo.
3. Implement provider interfaces; record `source`, `asOf`, `retrievedAt`, `status`, `adjustmentMethod` and error/coverage state for all computed metrics.
4. Tests must cover missing prices, split-adjusted returns, stale data, currency conversion unavailability, SEC duplicate amended filings, empty watchlist, and SQL injection/security boundaries.
5. Before deploy, validate current free-tier limits/availability; scope all infrastructure to a no-cost personal project. Avoid high-frequency ingestion and unbounded queries.
6. Document data-provider coverage, refresh limits, financial disclaimers, and all manual one-time integration steps.

## Start here
Execute Phase 1 from the plan. If Vercel or Neon connection is not available without user action, still implement/test the app and open a PR. State exactly which external authorization is pending; never claim a deployment has happened before verifying its URL.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
