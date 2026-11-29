# All-page Research Studio implementation plan

**Goal:** extend the approved designs to the existing website, using actual evidence and preserving functionality.
**Architecture:** shared route-aware frame and scoped styles, existing component data, small focused presentational components.
**Spec:** docs/superpowers/specs/2026-11-29-all-pages-studio-design.md

- [x] Establish route groups and selected tabs; tests cover all routes and overview isolation.
- [x] Research and watchlist: bounded existing Studio evidence, guarded rankings, filterable table, explicit missing data, news and source links, retained existing filters/persistence.
- [x] Market and company: evidence chart, compact research panels, source/freshness indicators; retain advanced imported analysis.
- [x] Portfolio and reports: hypothetical ledger curve, risk controls, archive and validation navigation, no made-up benchmark.
- [x] Supporting routes: consistent panels, structured SEC directory, date-aware event preview, source status, account and alerts.
- [x] Run typecheck, lint, tests and production build; HTTP smoke test all page routes.
- [ ] Browser smoke test both themes and mobile widths (local Chromium binary unavailable).
- [ ] Commit, PR, verify preview and merge only after checks.

Constraints: USD and US securities; research only; long-only paper simulation; 15% risk pause is not a guarantee; no real trades; no spending, no new paid services. No change to overview.
