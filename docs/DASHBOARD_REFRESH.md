# Dashboard research refresh

- The visible dashboard requests a research snapshot every ten minutes during the US regular market session; requests do not overlap. Hidden tabs and closed markets pause automatic refresh. Manual refresh remains available.
- The shared server cache uses a ten-minute time bucket. SEC financial retrieval stays bounded by the shared provider limiter, rotates work to avoid starvation and caches successfully retrieved evidence only. Provider failures remain retryable. A transient dashboard refresh failure retains the previous snapshot; rank freshness and intraday risk/news evidence gates still apply.
- Minute-level risk and news monitoring are independent of the shortlist cadence. No additional AI requests, provider quotas, or paid services are introduced.
- Market discovery scans the US listing universe. Financial screening is a separate progressive workload with its existing daily quota. The shortlist contains up to 40 selected research profiles, not the entire listing universe; scores require validated evidence, so the count can be less than 40. The dashboard shows listing discovery and issuer screening coverage separately.
- The investment graph uses recorded portfolio values for historical periods. If insufficient recorded history exists, it shows a separately labeled estimate of the current holdings at previous closes and latest available prices, only with complete valuation data. It never invents a past position or historical return.

Issuer screening is progressive and separate from the ten-minute shortlist
refresh: up to 20 companies every 30 minutes during regular US market hours,
subject to shared capacity reservations.

- The shortlist and stock detail show today’s regular-session IEX trade versus the matching prior IEX daily close separately from completed-session returns. Quotes must match the current New York session, the exchange-calendar prior session and a maximum 15-minute observation age. Missing/stale quotes display unavailable; never substitute historical returns. The shortlist requests at most two batches of 30 symbols per ten minutes while visible; a detail page checks one symbol per minute while visible and regular trading is open. No AI requests or additional paid services. IEX is one exchange, so observations can differ from consolidated quotes. Research rank remains a historical/fundamental evidence priority, not a buy signal.
