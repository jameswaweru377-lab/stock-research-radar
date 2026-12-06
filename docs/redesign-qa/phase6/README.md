# Phase 6 rebase QA

Base: main 1ed0d31, containing the #172 squash (82eb0fb) and Phases 1–5.

These captures render the real Markets table components and sidebar at 1440×900 and 390×844, with a temporary labelled local snapshot fixture. No production market data or credentials are embedded. The temporary fixture route was restored and is not part of this PR.

- 40px data rows, 14px table typography, 24px circular logos (letter fallback because no Brandfetch client ID is configured locally).
- Sticky header and no viewport overflow at either width.
- The ticker and ordinary row cells navigated to /stocks/NVDA; the labelled small chart icon targets /chart/NVDA.
- No browser page errors.
- No snapshot worker, adapter, bootstrap script or price sourcing changes in this PR.
