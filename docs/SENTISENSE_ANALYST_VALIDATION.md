# SentiSense personal-use integration

Optional owner-only provider. Enable only after a permanent free account and API key are confirmed. Do not use a trial or pay. Set SENSITIVE production environment variable SENTISENSE_API_KEY and RADAR_SENTISENSE_ENABLED=true. Apply 0011_sentisense_quota before enabling. No public redistribution; no recommendation score changes.

The 1,000/month provider allowance is protected by a shared database permit: 30/day, 10/minute, 950 over any rolling 32 UTC dates. Every request attempt uses a permit, even errors; fail closed when quota storage is unavailable. Normal targets are cached 24 hours; accuracy separately cached seven days and explicitly requested. No market-wide automated polling. Quotas assume exclusive use of this key by Radar; 50 requests remain reserved for external/manual use. A 31-day calendar month has at most 930 Radar calls.

Price targets are a provider aggregate with source date and number of contributing analysts. The coverage is incomplete. Individual accuracy is a standardized research measure, not a provider ranking: only named reports with date, source URL and explicit split adjusted target, exact ticker match, deduplicated by date, compared with the first completed split-adjusted IEX close within seven days from the 365-day anniversary. No rate under five matured matched observations. Sample is capped at two named analysts from the provider's coverage list and 25 recent reports per analyst, not a market-wide or selection-unbiased estimate. No forecast error calculation from a consensus. Separate from ranking and trading decisions.

Official docs: https://sentisense.ai/docs/api/analyst-ratings/ and https://sentisense.ai/docs/api/ .
