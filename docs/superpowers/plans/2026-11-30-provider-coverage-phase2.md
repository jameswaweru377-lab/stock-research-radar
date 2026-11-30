# Provider coverage phase 2

Goal: implement at least 90% of the previously published, relevant capability
inventory for EACH of SEC EDGAR, Alpaca and Finnhub. Keep the unchanged denominator
14, 10 and 12 groups, respectively. Do not equate adapters with licensed endpoint
entitlement, retrieved stock counts, or data completeness.

1. SEC: owner-requested archived submissions and five-year standardized filing
   history; actual Forms 3/4/5 non-derivative transaction/holding parsing; a bounded
   latest annual report's narrative and inline-XBRL segment facts. Retain partial
   beneficial/institutional coverage instead of inventing actual holdings.
2. Alpaca: explicit historical 5-minute session bars, extended-hours observations,
   individual historical trade/quote samples. IEX or expressly selected delayed SIP
   only; no realtime SIP, no stream, no new background requests or automatic retry.
   Leave corporate actions bounded/partial. Account access must be verified separately.
3. Finnhub: retain existing 12 adapters and owner-only shared permits; activate optional
   evidence only on authorized free personal-use accounts. Never assume a configured key
   proves entitlement or that an empty result means no events.
4. Integrate new evidence into company financials, filings, ownership and technicals.
   New SEC lookups must be strict owner-only, same-origin, use the EXISTING distributed
   SEC request gate, validate fixed SEC origin/path and exact issuer identity, cap request
   count and response bytes, cache temporarily, and return unavailable on any failure.
5. Update unchanged coverage inventory and distinguish implemented capabilities from
   successful observations. Keep scores, rank weights, schedules, watch scope and AI
   budget unchanged; no automatic additional billed services or paid fallback.
6. Test first, independently review, verify full suite and production build, preserve newer
   main changes, open one PR, wait for CI, merge. Release once only if free access and
   deployment budget are confirmed; verify production and no secret exposure.
