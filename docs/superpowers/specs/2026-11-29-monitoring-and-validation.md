# Monitoring and validation phase

The user has approved the five remaining website workstreams after merging the existing completed implementation to main. Keep the native mobile application on hold, existing dark navy/light design, research-only scope, and $0 external-service budget. The exact prior tested tree is now on GitHub main via PR #5.

## Decisions

An always-on consolidated market feed and once-per-minute server cron would exceed the verified free-feed and Hobby scheduling capabilities; do not pursue those or activate a subscription. Instead use a fixed daily rotating cohort of SEC listing associations, completed-session split-adjusted IEX prices and aligned price comparison with honest coverage. A visible browser can opt into a bounded minute-cadence news check, with provider delays and incomplete responses explicitly identified; no guarantees of delivery or instant market reactions. An expanded calendar uses an optional server-only Alpha Vantage expected-earnings CSV adapter for the curated research symbols, alongside separately labeled issuer-confirmed announcements. Do not register a new account or enable its feed until credentials, terms and quota are confirmed.

## Acceptance
- Broader daily single-exchange price discovery works without claiming all listed associations are actual common shares; no financial-health scores, personalized buy signals, invented returns, or universe-wide rankings.
- Calendar separates source-estimated dates from issuer-confirmed dates; disabled or incomplete sources remain visible.
- While-open news monitoring pauses potentially affected research priorities, never claims continuous unattended coverage, respects a shared rate bound and handles failures safely.
- Device diagnostics distinguish unavailable and downloadable AI from validated inference; background push remains disabled absent verified owner, server keys and explicit device consent.
- Prospective score audit shows actual archived coverage, maturities and missing evidence; no synthetic results, retroactive scores or validated performance claims.
- Integrate minimal navigation, document schedule and configuration, run full tests, typecheck, lint, production build, PR CI and verify production. Never activate trading, paid services or PesaTrack changes.
