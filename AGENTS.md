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

Efficiency is a preference, not permission to skip any mandatory rule, review, test, approval, or privacy/security safeguard.

### 1. Model routing and reasoning effort

Use the lowest-cost available model and effort that can safely satisfy the task.

| Tier | Claude models | OpenAI / Codex models | Effort and use |
| --- | --- | --- | --- |
| Lightweight | `claude-haiku-5-5` | `gpt-6-luna`; `gpt-6.1-terra` for visual/computer-use tasks | Low to medium: targeted discovery, filtered logs, simple edits, straightforward tests, scoped helpers. |
| Default production | `claude-sonnet-5-5` | `gpt-6.2-sol` (or supported `gpt-6.1-sol`) | Medium: normal features, bug fixes, multi-file edits and routine PR reviews. |
| Frontier / high-risk | `claude-opus-5-5`; `claude-fable-5-2` only for exceptional reasoning | `gpt-6.3-astra` (or supported `gpt-6.2-astra`) | Medium to high, explicitly justified: complex architecture, subtle financial/concurrency defects, authentication or migrations. |

- **Pre-task switch check:** Before starting a task suited to a less expensive model or lower effort, tell the owner and recommend the switch. Do not claim a switch succeeded unless the runtime supports and confirms it. If switching is unavailable, state that and use the safest available path under the owner's instructions.
- **Escalation:** Try a suitable lower effort before raising it where safe. Reserve high/xhigh/max and frontier models for work that genuinely needs them. Explicitly select medium for ordinary Sonnet tasks when supported (Claude API defaults: Sonnet 5.5 high, Opus 5.5 medium; clients may differ).
- **Availability:** These IDs are preferences, not permanent requirements. Check the current runtime/model picker; use the closest suitable supported option. Avoid outdated models for new work; preserve necessary supported pinned configurations, and flag retired or unavailable pins rather than requesting them or changing them silently. Consult official provider documentation when needed.

### 2. Scope, context and large inputs

- Establish one clear objective and acceptance checks; group related edits only. Avoid unnecessary plans for trivial tasks and unrelated refactoring.
- Read all mandatory startup instructions first. Use targeted symbol/file searches (e.g. `rg`/grep), diffs and relevant tests; reuse verified session context and refresh it when HEAD, branch, relevant files or evidence change. Avoid speculative research, broad scans and duplicate analysis.
- Prefer relevant line ranges, filtered logs, bounded queries and representative data samples. Avoid full lockfiles, generated/build output, dependencies, binaries, large snapshots and historical reports unless relevant or mandatory.
- Reuse existing components, dependencies and current screenshots where appropriate; obtain fresh evidence when behavior or the relevant UI changes. After two unsuccessful attempts at the same fix, reassess the root cause and change approach rather than repeating work. Flag expensive scope expansions or blockers early.

### 3. Tools, sessions and budget guardrails

- Prefer direct file/search/Git tools and local checks when available. Load only relevant connectors/MCP tools; avoid unnecessary parallel/background agents, stop unneeded agents after completion, and avoid repeated CI polling or expensive commands. Keep caching and automatic compaction enabled where supported. Do not disable mandatory safeguards or integrations.
- Keep related work together for cache/context reuse. Start fresh for unrelated work. At roughly 50–70% context usage, consider focused compaction or a short handoff: branch/commit, issue/PR, decisions, evidence, blockers and next step. Keep required project state current without duplicating long histories.
- Run focused checks during iteration and every mandatory final check. Reuse valid exact-HEAD evidence when the rules permit; never reuse stale or incomplete evidence. Summarize relevant output instead of dumping raw logs or source files. Report changes, exact-HEAD test/CI evidence, PR link and outstanding validation concisely. Stop once acceptance criteria are met.
- When visible, track weekly allowance or session cost; flag unusually expensive work and suggest a safe cheaper approach. Aim for about 14% of the weekly allowance per day when pacing across seven days; this is a target, not a hard limit or guarantee. Suggest disabling unused integrations/background tasks. Never change account settings or enable fast/priority modes, paid extra usage, automatic reload or billed services on the owner's behalf without explicit approval.

### 4. Project guardrails: Stock Research Radar

- Avoid `node_modules/`, `.next/`, `.open-next/`, large market-data CSV/JSON/R2 snapshots and full Worker logs unless relevant.
- Preserve timestamped data provenance, financial calculation correctness, free-tier constraints, authentication boundaries, approved designs, test/build requirements and verified Cloudflare deployment workflows.
- Never spend money or enable paid infrastructure to reduce AI usage. Existing zero-spend constraints remain mandatory.
