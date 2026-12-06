# Symbol overview data repair

## Validation
- SSR test renders NVDA 138.81 and −7.81% with an exact completed-session snapshot fixture, a sector peer overview link, and the Full chart link. No client fetch is needed to display the initial quote.
- Snapshot worker tests cover exact-symbol quote parity, generation migration, and bounded range reads for a 13,000-symbol market. The overview header and chart header reuse `listingDisplayQuote` on these rows.
- Provider tests verify a single-symbol SIP daily request, explicit labelled IEX intraday fallback, completed regular-session filtering, split adjustments, response size/limit checks, redirect rejection and missing history handling.
- Range tests cover all eight multi-session buttons using the same start/end observations as the chart; 1D uses the snapshot change. Missing coverage stays unfilled. All covered starts at the earliest returned bar since 2016.
- SEC tests cover market cap from recent single-listing shares, four adjacent diluted EPS quarters or named fiscal-year fallback, positive P/E, fiscal-year revenue, and omitted missing metrics.
- SEC and daily requests settle independently. The existing chart feeds and risk engine are unchanged.

## Production acceptance
Merge/deploy the separate index infrastructure first, and verify bootstrap `lookupVersion:2` and `quoteParity:true`. Review this consumer only after the gate succeeds. On production compare NVDA overview and chart headers against Markets, check 1D and 5D–5Y charts, range returns, sector peers, reported SEC facts, and the existing health checks. Local tests are fixture-based; live provider credentials and Cloudflare runtime are not part of local validation.
