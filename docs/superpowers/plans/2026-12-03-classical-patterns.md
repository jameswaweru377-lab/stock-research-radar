# Classical technical patterns Implementation Plan

> Use test-driven development and verification-before-completion. Work on an isolated feature branch, verify exact scope, CI and live production via the controlled release process.

- [ ] Write failing geometry, trend, neckline, flag, neutral/invalid input, and multi-timeframe tests. Implement deterministic pattern detection in market/classical-patterns.ts.
- [ ] Expose research pattern evidence in paper engine and scheduled scanner features without changing v1 action/stage labels. Display current timestamp, direction, horizon, and risk context on Momentum Radar. Test integration and stale data.
- [ ] Add independent historical outcome evaluation by pattern and horizon (5, 15, 60 minutes), explicit missing/flat counts and net mark assumptions. Record fixed cohort data source and results. Add validation UI with counts, directional match, baseline and insufficient sample labels.
- [ ] Improve diagnostic visibility for directory/fresh/assessed coverage, rank vs feed freshness, confirmed price action and multi-day context where validated. Do not mislabel partial venue data as market-wide live.
- [ ] Run typecheck/lint/all tests/production build; document remaining entitlement and calibration limitations; release only after verification.
