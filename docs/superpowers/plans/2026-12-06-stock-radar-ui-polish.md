# Stock Research Radar UI Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Improve the Stock Research Radar navigation, overview density, mover filters and intervals, and stock-chart workspace without increasing unnecessary market-data requests.

**Architecture:** Keep the current Next.js, React, TypeScript and CSS architecture. Use existing client state and the existing cached mover-window endpoint. Compute all requested windows from one-minute Alpaca bars in bounded symbol batches, retaining the current five-minute cache/refresh cadence. Keep each request below Alpaca’s 10,000-point limit and follow pagination only when a page token is returned. Do not add per-interval polling.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest, existing CSS modules and global styles.

**Spec:** `docs/superpowers/specs/2026-11-28-stock-radar-design.md`, plus the owner-approved UI requirements in the 2026-12-06 conversation.

## Global Constraints

- Spend US$0: no trials, charges, paid APIs, premium addons, upgrades, paid domain, or card entry.
- Use legitimate data only. Do not scrape TradingView, Yahoo or Google pages.
- No secrets, production credentials, personal identifiers, brokerage details or private watchlist content in Git.
- Responsive, accessible mobile-first UI; honor dark/light theme.
- Prefer small dependencies and clean module interfaces.
- Run typecheck, lint, unit tests and production build before deployment.
- Work on a feature branch and open a pull request. Do not deploy or merge without approval.

## Review Focus

1. Closed market or unavailable bars must leave mover windows blank, not fabricate returns.
2. Missing one-minute baseline bars must leave only the affected interval unavailable.
3. Mobile widths at or below 760px must retain visible drawing tools and usable chart controls.
4. Price-only 15-second charts must not render technical overlays or the risk panel.
5. Empty or stale research snapshots must not display a misleading refresh action or a false live-data error.

---

### Task 1: Header, overview and market identity

**Files:**
- Modify: `src/components/site-header.tsx`
- Test: `src/components/site-header.test.tsx`
- Modify: `src/components/studio-dashboard.tsx`
- Test: `src/components/studio-dashboard.test.tsx`
- Modify: `src/components/terminal-market-tabs.tsx`
- Test: `src/components/terminal-market-tabs.test.tsx`

**Interfaces:**
- Preserve the existing primary navigation routes and `AccountProfile`, `CurrencySelector`, Settings and theme behavior.
- The utility order is profile, Settings, theme, Notifications, with Notifications at the far right.
- The Markets tabs use icon-only US flag and orange Bitcoin marks with accessible labels.

- [ ] Write failing tests for removal of the Research menu, utility ordering, and absence of the Overview refresh/status strip.
- [ ] Run the targeted tests and confirm they fail for the expected missing behavior.
- [ ] Implement the header, overview and market-tab changes.
- [ ] Run the targeted tests and confirm they pass.

### Task 2: Movers controls and short-interval returns

**Files:**
- Modify: `src/components/market-movers.tsx`
- Test: `src/components/market-movers.test.tsx`
- Modify: `src/components/confirmed-risk-observations.tsx`
- Modify: `src/lib/market/mover-windows.ts`
- Modify: `src/lib/market/mover-windows.server.ts`
- Test: `src/lib/market/mover-windows.test.ts`
- Modify: `src/app/trading-terminal.css`

**Interfaces:**
- Keep the session-level `Move` column separate from intraday windows.
- Add windows in this order: 1m, 2m, 5m, 10m, 15m, 30m, 45m, 1h, 2h.
- Keep `view=windows` cached and refreshed on the existing five-minute slot. Use one-minute bars in 75-symbol batches. At most 121 bars per symbol means 9,075 points per request, below Alpaca’s 10,000-point limit.
- Put the existing warrants/rights inclusion toggle inside a Filter dropdown. Keep search left and Filter right.
- Keep opening-activity limitations concise and display active risk states with a red alert marker.

- [ ] Add failing tests for exact 1m and 2m returns, missing baselines, visible window columns, and the Filter dropdown.
- [ ] Run the targeted tests and confirm they fail for the expected missing behavior.
- [ ] Implement the batched one-minute window calculation and the Movers UI changes without adding polling.
- [ ] Run the targeted tests and confirm they pass.

### Task 3: Chart workspace and drawing tools

**Files:**
- Modify: `src/components/chart-analysis-panel.tsx`
- Test: `src/components/chart-analysis-panel.test.tsx`
- Modify: `src/components/chart-workspace.tsx`
- Modify: `src/components/confirmed-risk-observations.tsx`
- Modify: `src/components/radar-price-chart.tsx`
- Test: `src/components/radar-price-chart.test.tsx`
- Modify: `src/lib/market/chart-viewport.ts`
- Test: `src/lib/market/chart-viewport.test.ts`
- Modify: `src/app/trading-terminal.css`

**Interfaces:**
- Export a typed `ChartAnalysisFeature` and render `ChartAnalysisControls` immediately below the instrument quote header.
- Pass the same enabled-feature state into `ChartAnalysisPanel`.
- Keep `BeforeYouBuy` in the right column, with an explicit collapse/expand control that lets the chart reclaim width.
- Keep the analysis and validation details below the chart.
- Show drawing tools by default at mobile widths; keep a control to hide them.
- Reduce desktop chart controls to compact sizing while preserving 44px mobile touch targets.
- Increase default candle spacing modestly for normal intervals without changing OHLC values or loaded history.

- [ ] Add failing tests for the analysis toolbar, risk-panel collapse control, default drawing visibility and normal-interval candle spacing.
- [ ] Run the targeted tests and confirm they fail for the expected missing behavior.
- [ ] Implement the chart layout, controls and responsive styles.
- [ ] Run the targeted tests and confirm they pass.

### Task 4: Whole-branch verification

- [ ] Run GitHub Actions `Radar CI` for the pull request.
- [ ] Verify typecheck, lint, Vitest, Next.js build, Worker dry-run and Python unit tests.
- [ ] Review the full branch diff and confirm no secrets, settings changes, new polling loops or deployment changes.
- [ ] Report the PR and verification results. Leave merge and deployment to the owner.
