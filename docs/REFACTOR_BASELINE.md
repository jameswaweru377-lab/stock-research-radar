# Refactoring feature preservation baseline (21 December 2026)

This is the starting contract for incremental, behavior-preserving refactoring. Main revision
`9def47f9de26ce58f7b5e139e8125da139c16177` passed Radar CI run
[50750732473](https://github.com/jameswaweru377-lab/stock-research-radar/actions/runs/50750732473):
420 JS/TS test files, 2,220 tests, 289 Python tests, typecheck, lint (27 warnings, no errors),
migration name check, production build and all three Worker dry-runs.

The structural guard in `src/lib/studio/feature-preservation.test.ts` protects the 35 existing
pages and 74 API routes (including compatibility redirects and cron endpoints). It does not
prove that their functionality works, nor that live integrations are enabled.

## Preserve throughout every phase

- Markets, Movers, Ranked, Momentum, Charts (streaming, indicators, layouts, drawing, replay),
  Watchlist, discovery, research reports, fundamentals, stock News, Why Moving, calendar,
  technical evidence, risk checks, Paper Portfolio and My Investment.
- Current UI, themes, responsive layouts, route/query behavior and saved browser state.
- Existing provider adapters, usage limits, fallback rules, data freshness, provenance,
  missing-data behavior, credentials, private-session checks, RLS, notification delivery,
  scheduled jobs and backups. Preserve optional/disabled integrations as well.
- Exact financial, indicator, ranking, risk and backtest behavior, including intentionally
  differing calculation definitions; require equivalence tests before consolidation.
- Existing Worker bindings, all published migrations and offline research/replay scripts.
  No feature removal, new operating cost, or production configuration change.

## Review before a merge

1. Compare the diff against the latest main; keep it scoped, and check static references,
   dynamic uses, framework entry points, workflows, scripts and tests before deleting code.
2. Run existing mandatory checks (see AGENTS.md and ci.yml) on the exact proposed commit.
   Do not suppress warnings by weakening lint rules or tests. Add targeted regression cases.
3. For behavior-sensitive changes, compare baseline and candidate results on identical synthetic
   inputs; verify null/stale and missing data, and price/indicator/timing provenance.
4. For UI changes, verify affected interactions and both themes at desktop and mobile widths.
   For runtime/performance changes, use existing health workflows and bounded measurements,
   distinguish cold/warm results, and check provider usage without extra paid calls.
5. Confirm owner authorization, CI status, rollback path and any prerequisites before merging.
   After merge, verify deployment and affected live features when applicable.

Known dormant components and paper-portfolio legacy handlers remain in the repository.
A lint warning or absent static import alone is not authority to remove functionality.
Deliberate field omission in Luna requests and SEC event serialization is covered by tests.
