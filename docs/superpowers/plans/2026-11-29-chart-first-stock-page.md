# Chart-first stock page implementation plan

**Goal:** Implement the user-approved individual stock layout without changing the homepage.
**Architecture:** Reuse bounded daily market observations; opt-in single-symbol OHLCV and year-to-date evidence. Client workspace shares one history reading and one fresh research snapshot across seven tabs; SEC detail panels are server-rendered slots.
**Stack:** Existing Next.js and TypeScript, SVG, CSS modules.
**Spec:** docs/superpowers/specs/2026-11-29-chart-first-stock-page.md

- [x] Test and extend the bounded performance API with opt-in verified daily OHLCV and YTD. Existing consumers receive the existing compact contract.
- [x] Test range selection and reject malformed, missing or inconsistent candles; render the full-width chart with volume, period returns, accessible cursor and expanded view.
- [x] Test summary states and tab mapping; restructure company into chart-first workspace, preserve detailed research, filings and provenance, no new data service.
- [ ] Run typecheck, lint, complete tests, production build, deploy preview and visually inspect. Merge and verify production only after checks.
