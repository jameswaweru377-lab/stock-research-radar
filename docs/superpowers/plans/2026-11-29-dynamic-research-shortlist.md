# Implementation plan

1. Test bounded selection, stale source rejection, CIK/type/sector checks and SPY alignment. Use one shared daily candidate cohort.
2. Introduce bounded long-history and SEC evaluation for selected candidates, applying existing scoring unchanged. Preserve curated checks when candidate data is unavailable.
3. Use explicit news scope and update monitor gates, including rotation between snapshots. Preserve discovery coverage metadata in stale or monitor-adjusted snapshots.
4. Route admitted candidates to full company research; ensure rotated candidates remain discoverable. Show source/coverage on Overview; maintain watchlists independently.
5. Verify tests, lint, type check, build, remote CI and protected production deployment, with no new credentials or paid resources.
