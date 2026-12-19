# Stock Research Radar — agent instructions

## Mission
Build a personal, mobile-friendly US-stock research website for a Kenyan individual investor. It is a **separate project** from `PesaTrack`. It screens listed US equities, explains fundamentals/technicals/risks, tracks catalysts and watchlists, and makes research provenance obvious. It **never** places trades, requests brokerage credentials, or claims to predict returns.

Read `docs/superpowers/specs/2026-11-28-stock-radar-design.md`, `docs/superpowers/plans/2026-11-28-stock-radar-mvp.md`, and `docs/CODEX_BUILD_PROMPT.md` before implementing. The specification controls scope; the plan controls the first deliverable.

## Hard constraints
- Spend **US$0**: no trials, charges, paid APIs, premium addons, upgrades, paid domain, or card entry. Never automatically accept a billed service. Cloudflare Workers free plan (with R2) and Supabase free plan only; if unavailable, stop at a functional local/demo mode and report the blocker.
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
The site is live. See `docs/RELEASE_PROCESS.md` for how changes ship and `docs/IF_THE_SITE_BREAKS.md` for
recovery. Never claim a deployment or test result without verifying it.

## AI usage and token efficiency

Efficiency is a preference, not permission to skip any mandatory rule, review, test, approval or privacy/security safeguard.

- **Model and effort:** Use Sonnet at medium effort (or the equivalent routine coding model) by default. Before starting a task suited to Haiku or another cheaper model, tell the owner and recommend the switch. Reserve high effort/Opus or equivalent for genuinely difficult or risky work. Do not claim a model switch happened unless supported and confirmed.
- **Scope and context:** Confirm one clear objective and acceptance checks; group related edits only. Read required startup instructions, then locate relevant files, symbols and tests using targeted search and diffs. Reuse verified context from this session; refresh it when the branch/head or files change. Avoid unrelated repository-wide scans, speculative research, and duplicate analysis.
- **Large inputs:** Prefer relevant line ranges, filtered logs, bounded queries and dataset samples. Avoid full lockfiles, generated/build output, dependency trees, binary assets, large snapshots and historical reports unless needed for the task or explicitly required.
- **Tools:** Prefer direct file/search/Git tools and local tests when available; use only relevant connectors or MCP tools. Avoid unnecessary parallel/background agents, repeated polling of CI, and repeated expensive commands. Keep caching and automatic compaction enabled where supported. Do not disable mandatory integrations or safeguards.
- **Sessions:** Keep related work together for context reuse; start a fresh session for unrelated tasks. If context is large (roughly 50–70%), consider compaction or a new session with a short handoff: branch/commit, issue/PR, decisions, evidence, blockers and next step. Keep required project state current and do not duplicate long histories.
- **Verification and reports:** Use focused checks during iteration and execute every mandatory final check. Summarize relevant command output instead of dumping logs or code. Report changes, exact-head test/CI evidence, PR link and outstanding validation concisely. Stop when acceptance criteria are met; do not expand scope without approval.
- **Usage budget:** When visible, track consumed weekly allowance or session cost; flag unusually expensive work early and suggest a cheaper safe approach. Target about 14% of a weekly allowance per day if spreading it over seven days. Never enable fast/premium modes, paid extra usage, automatic reload, or billed services on the owner's behalf without explicit approval. Suggest disabling unused integrations and unnecessary background tasks; do not change account settings automatically.

Stock Research Radar: Avoid reading `node_modules/`, `.next/`, `.open-next/`, large market-data CSV/JSON/R2 snapshots or full Worker logs unless relevant. Preserve timestamped data provenance, financial correctness, free-tier constraints, authentication, test/build requirements and verified Cloudflare deployment. Never spend money or enable paid infrastructure to reduce AI usage.
