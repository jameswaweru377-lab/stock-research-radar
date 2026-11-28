# Stock Research Radar MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a credible no-cost, mobile-friendly, testable US-equity research dashboard that cannot misrepresent demo/stale data as live quotes.

**Architecture:** Next.js App Router and TypeScript; well-defined provider contracts and a dataset explicitly labeled demo until legitimate market/fundamentals sources are configured. In Phase 1, watchlist and saved screens use localStorage; later Drizzle/PostgreSQL providers replace the demo source without touching the UI contracts.

**Tech Stack:** Next.js stable, React, TypeScript strict, Tailwind CSS, Vitest, Testing Library, Zod where input validation is needed, CI via GitHub Actions; Drizzle/Neon adapter only when free Postgres access is actually available.

**Spec:** `docs/superpowers/specs/2026-11-28-stock-radar-design.md`

## Global Constraints
- Zero paid services, trial charges, billing upgrades or card entry.
- Never modify PesaTrack. Research only; no brokerage authorization or automatic trades.
- Demonstration metrics MUST show `Demo` visibly, never as live/stale market facts; do not invent real current prices.
- Show provenance/freshness alongside all supported data. Unsupported screens show a candid limitation.
- `npm run typecheck`, `npm test`, and `npm run build` must pass before deployment; run CI too.

## Review Focus
1. Missing percent return must stay unknown, not show `0%` or rank at the bottom as a real loser; cover in screener tests.
2. Query input with malicious markup remains plain text and cannot run; cover in search/renderer tests.
3. A symbol missing from the seed must yield a useful `Not found`/no coverage state; cover in route tests.
4. localStorage unavailable (private browsing/blocked) must not crash the site; cover in watchlist tests.
5. The mobile table must remain readable and horizontal-scrollable without clipping row controls; include a layout verification.

---

### Task 1: App shell and design system

**Files:** Create `package.json`, Next config, `tsconfig.json`, `postcss.config.*`, `src/app/layout.tsx`, `src/app/globals.css`, `src/components/site-header.tsx`, `src/components/source-badge.tsx`, `src/app/page.tsx`, `.gitignore`, `.env.example`.

**Interfaces:** App shell routes to `/screener`, `/stocks/[symbol]`, `/watchlist`, `/data-coverage`; source badge accepts `status: DataStatus, source: string, asOf?: string|null`.

- [ ] **Step 1:** Scaffold stable Next.js + TypeScript + Tailwind; add `typecheck`, `test`, `build`, `dev` scripts. Keep dependencies compatible with Vercel Hobby.
- [ ] **Step 2:** Implement accessible shared header/nav, dark/light theme, skeleton/loading/empty states, footer disclaimer, and a useful landing screen. Mobile 360px layout must work.
- [ ] **Step 3:** Run `npm run typecheck` and `npm run build`; resolve failures; commit `feat: scaffold research dashboard`.

### Task 2: Provider contract and honest research fixtures

**Files:** Create `src/lib/data/types.ts`, `src/lib/data/provider.ts`, `src/lib/data/demo-provider.ts`, `src/lib/data/seed.ts`, `src/lib/data/format.ts`, `src/lib/data/format.test.ts`, `src/lib/data/provider.test.ts`.

**Interfaces:**
- `type DataStatus = 'ok'|'stale'|'unavailable'|'error'|'demo'` (the explicit `demo` state is Phase-1-only display extension of spec `DataResult`).
- `type DataResult<T> = {status: DataStatus; data: T|null; source: string; asOf: string|null; retrievedAt: string|null; notes?: string[]; coverage?: number}`.
- `interface StockProvider { listStocks(): Promise<DataResult<StockSummary[]>>; getStock(symbol:string): Promise<DataResult<StockDetail>>; getCoverage(): Promise<CoverageEntry[]> }`.
- `getStockProvider(): StockProvider` selects the configured source; default demo only with prominent labelling.

- [ ] **Step 1:** Write tests: normalized ticker search; explicit unavailable return; demo status propagation; no `0%` for missing data; safe numeric and percentage formatting.
- [ ] **Step 2:** Run `npm test` to see expected failures; implement minimum pure functions/types and test fixtures. Seed the 11 mentioned tickers with *descriptive research notes only*, synthetic values if needed **labeled DEMO**. Prefer `null` for unverified prices/returns.
- [ ] **Step 3:** Pass tests and typecheck; commit `feat: add provenance-aware data adapter`.

### Task 3: Screener, detail pages, and coverage matrix

**Files:** Create `src/app/screener/page.tsx`, `src/components/stock-table.tsx`, `src/components/screener-filters.tsx`, `src/app/stocks/[symbol]/page.tsx`, `src/app/data-coverage/page.tsx`, `src/lib/screener.ts`, `src/lib/screener.test.ts`.

**Interfaces:** `screenStocks(items: StockSummary[], {query?:string; sector?:string; sortKey?:string; direction?:'asc'|'desc'}): StockSummary[]`, with `null` values sorted after known values regardless of direction; case-insensitive query.

- [ ] **Step 1:** Write table-sort/filter and missing-field tests (including malicious markup search string and unsupported ticker) and verify failures.
- [ ] **Step 2:** Implement accessible table and sticky/folding filters, show known-coverage count and demo banner. Server-render stock detail from provider and defensively render `Data unavailable` for missing facts/technicals; include risk and official sources section.
- [ ] **Step 3:** Implement coverage matrix for all requested periods and extended-hour categories; show `Unavailable`, `Imported`, `Demo`, or `Verified` based on actual adapter data, never claims of exhaustive US coverage.
- [ ] **Step 4:** Pass targeted and full tests and production build; commit `feat: screen and inspect research names`.

### Task 4: Watchlist, saved filters, and browser persistence

**Files:** Create `src/app/watchlist/page.tsx`, `src/components/watchlist-button.tsx`, `src/lib/watchlist-storage.ts`, `src/lib/watchlist-storage.test.ts`, `src/components/saved-screen-picker.tsx`.

**Interfaces:** `readWatchlist(storage?: StorageLike): string[]`, `writeWatchlist(symbols:string[], storage?:StorageLike): boolean`, `readSavedScreens(...)`, `writeSavedScreens(...)`. Explicitly handle thrown quota/security exceptions.

- [ ] **Step 1:** Write tests for add/remove, de-duplication, malformed JSON and storage denied; see failures.
- [ ] **Step 2:** Implement saved watchlist and screener settings, defaults based on research symbols, visible privacy/storage note, appropriate server/client boundaries.
- [ ] **Step 3:** Validate mobile keyboard controls, persistent browser reload, tests/build; commit `feat: persist local watchlist`.

### Task 5: CI, documentation, and optional $0 Vercel deployment

**Files:** Create `.github/workflows/ci.yml`, `README.md` (update generated one), `docs/DATA_SOURCES.md`, `docs/DEPLOYMENT.md`, optional `vercel.json` only if actually needed.

**Interfaces:** CI runs install, typecheck, tests, build on PR and push; docs enumerate live vs demo data, environment variables and $0 usage policy.

- [ ] **Step 1:** Add GitHub CI with npm lockfile (`npm ci`), typecheck/test/build; ensure no required paid tokens or secrets. Document how to run locally and clearly explain Phase-1 demo status.
- [ ] **Step 2:** Validate `npm run typecheck && npm test && npm run build`; inspect build output; do not silently suppress errors.
- [ ] **Step 3:** Open a feature-branch PR and check GitHub Actions results. Only deploy to an authorized Vercel Hobby scope and verify project settings do not enable charges; if authorization/db missing, record the exact one-time blocker and leave a ready-to-deploy PR.
- [ ] **Step 4:** Report live URL only after verified deploy. Include list of completed tests, demo vs real data coverage, known limitations and next Phase-2 SEC milestones.

## Later plans (separate scoped tasks)
- Phase 2: Postgres schema/migrations and SEC ingestion: tests of CIK mapping, amended filings, FY/Q/TTM normalization, duplicate upserts and rate limits.
- Phase 3: approved pricing source, splits, returns, technical indicators, leaders/laggards and universe coverage; no unlicensed scraping.
- Phase 4: events/clinical catalysts and source links, scenario calculators, optional logged-in watchlists/in-app alerts.

Do not treat these as already implemented after Phase 1.
