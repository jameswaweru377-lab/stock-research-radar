# Research discovery, official events and prospective validation

Research and paper trading only. No paid data feed, hosted inference, live trading, or brokerage orders were activated.

## Discovery

The SEC ticker/exchange association file is bounded, normalized, cached, and searched using a ticker or issuer name. Results exclude conflicting identities and non-supported exchanges. A result establishes an SEC association, not current common-share eligibility, trading availability, financial merit or complete exchange coverage. The 20 tracked research profiles remain the only automatically ranked set. For other issuers, inspect the official filing link and optionally request a bounded authorized history export. Consolidated market-wide movers and point-in-time constituent coverage remain unavailable.

## Official developments

Recent 8-K/6-K filing metadata and links provide factual review topics. Selected recent bankruptcy, delisting, non-reliance and officer/director-change item codes withhold a ranking pending review, rather than assuming the share price direction. A bounded SEC submissions cache and provider news limits mean this is not minute-by-minute news surveillance. Share counts from comparable SEC facts are not definitive dilution figures. The bank panel displays banking-specific evidence without applying an industrial-company health score.

The small issuer-announced calendar was checked 2026-11-28 UTC. It hides past events and expires after seven days unless rechecked. It is not an automatically maintained comprehensive earnings calendar.

## On-device AI

Existing deterministic analyst statements remain the default. On compatible desktop browsers, explicitly request the native model to arrange already sourced evidence, including cautions and questions. Browser-managed model availability varies; unsupported or failed models do not silently use a hosted provider. Output must reference allowed statements and pass schema checks. It never changes a score or sends orders. Actual inference requires a supported browser and an available native model.

## Validation and reports

The daily job is scheduled at 07:00 UTC (10:00 Kenya time) and may archive one valid completed-session report and contemporaneous score observation. The private archive keeps a bounded history and rejects duplicate sessions. The outcome audit compares later matched stock and SPY closes after the capture date, at 5 and 20 subsequent observed-session intervals. No future outcomes exist until sessions mature. Scores remain provisional and unvalidated. See PROSPECTIVE_SCORE_VALIDATION.md.

## Background notifications

The separate push job is scheduled at 09:00 UTC (12:00 Kenya time), and can deliver a generic report-ready message only for an eligible report, explicit valid device consent, verified owner, and configured server keys. No keys or real device subscription are provisioned by default. The private storage migration, RLS, restricted RPC contract and mocked delivery tests are not proof of real device delivery. See NOTIFICATIONS_MOBILE.md.

## Further work

Broad licensed real-time consolidated data, independently maintained point-in-time news and calendar coverage, survivorship-aware historical constituents and fundamentals, independently verified strategy performance, confirmed account/device activation, mobile app and production security review require additional authorized evidence or configuration. Do not open paid subscriptions or enable actual trading automatically.


## Monitoring and validation additions

The new daily market discovery route samples at most 40 additional SEC ticker/exchange associations and SPY in no more than four independent bounded completed-session IEX groups, each with SPY for comparison. Failed groups leave unavailable rows instead of invalidating concurrent healthy groups; incompatible benchmark observations still withhold the comparable result. The authenticated `/api/studio/discovery-cron` warms its shared date-keyed cache at 08:00 UTC (11:00 Kenya) daily; page access can also populate it. Price changes are split-adjusted, not dividend-inclusive. The association catalog is not a security-type or tradability guarantee. Holidays, gaps and stale benchmark data can cause an unavailable result, not an invented return. The screen does not calculate financial-health scores for the sample.

The Earnings calendar page separates existing primary issuer announcements from optional provider-estimated report dates. The Alpha Vantage 3-month calendar is disabled by default, requires an independently authorized and licensed free-plan key and explicit enablement, and filters to the curated research symbols. The server caches normalized results (including failure) by date. It does not retry or infer missing dates. Shared cache and warm-instance coalescing limit calls; simultaneous cold-instance misses are not guaranteed atomic. No provider registration or subscription is performed.

An optional active-page news monitor polls the bounded existing news cohort roughly once per minute, using shared server caching, visibility controls, abort/timeout and backoff. It never provides a comprehensive real-time feed or an unattended alert service. Potentially material articles prompt review without predicting direction, and failed freshness checks withhold scores until evidence is refreshed. Existing ranking calculations and historical captures are unchanged.

Device diagnostics test supported local model output with synthetic harmless evidence only after explicit action. They cannot install a model, confirm an unsupported device, or prove actual notification delivery. A visible in-page preview sends no push. Secure owner configuration, server keys and a consenting compatible device are still needed for delivery. The score audit now distinguishes retained captures, unresolved gaps, and future outcomes still pending. The archive is rolling (90 captured sessions); no score performance is established by synthetic tests.
