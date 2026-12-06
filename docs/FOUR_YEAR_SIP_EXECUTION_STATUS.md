# Four-year research execution checkpoint, 2026-12-05
Safety PR #157 separate draft. GitHub Actions run 47562146035 concluded success: typecheck, lint, npm test, build, Python tests. No merge/deploy/browser verification.
Connected Alpaca access probe: Jan 3 2022 AAPL minute bars 3 and quotes 3, both pagination tokens returned. Access probe only, not a strategy experiment. Connector does not expose page_token argument for stock bars/quotes.
`node scripts/sip-four-year-cache.mjs --self-test` output:
PASS: 181st request waits 60s; strictly causal quote; stale quote null; base/stress cost; EST/EDT; 190 manifest symbols
`node scripts/research-sip-broad-develop.mjs --build-cache <private-dir>` requires ALPACA_API_KEY and ALPACA_API_SECRET in the authenticated execution environment. Direct builder invocation exit 1: AssertionError: ALPACA_API_KEY and ALPACA_API_SECRET unavailable; do not substitute another account. No four-year cache files created. No raw data committed. The source environment had 15G free scratch storage; uninterrupted full quotation pagination needs capacity and runtime planning. Cache stores strictly previous valid <=5s bid/ask snapshots at minute boundaries, not full raw quote history.
`node scripts/four-year-validation.mjs --self-test` output:
PASS: tied Spearman, constant ranks, 60-session block bootstrap, missing ledger rejection, DSR positive fixture, fail-closed gate
Statistical utilities are not an end-to-end replay or a proven strategy. Baseline diagnostics, matched outcomes, all three actual candidate runs and DSR on candidate data blocked by missing full cache, complete historical trial ledger and adjusted corporate-action daily data for candidate B. No new 2–5 day strategy studies. No probability model or EV labels. Reserved 2027-01-04 through 2027-04-09 untouched. No orders, indicators, flags, paid services, merge or deploy. 
DSR primary reference: https://davidhbailey.com/dhbpapers/deflated-sharpe.pdf
