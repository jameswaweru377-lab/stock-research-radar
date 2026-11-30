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

## Market browsing and paper investing

- The research heatmap includes every ranked profile, even when a current-session price is unavailable. The overview ticker and market pulse also use validated current-session observations rather than completed-session gains.
- Market lists the complete supported SEC listing catalog with ticker/name/exchange search and 30-row pages. Only the visible page requests quotes once per minute while the US regular session is open. There is no scan of the full catalog on each refresh. Existing completed-session filters and financial/technical views remain in the separately labeled completed-session screener. The catalog is not proof of real-time broker tradability or common-equity status.
- The paper portfolio remains browser-local under its original storage key. Its overview shows cash, recorded equity and the actual ledger event history. A single initialization is plotted as one observation, not an invented trend. Current quote-based estimates on the paper page require coverage of every held symbol.
- From Market or a company profile, Paper trade selects the ticker. Choose whole shares and Buy/Sell, review the simulated order and explicitly confirm. Before confirmation, the fresh IEX quote, unchanged fill price and existing ledger revision/risk limits are checked. Zero assumed fees, no real broker orders, no AI usage, and no automatic portfolio mutations. The advanced manual order/marks remain available; existing stored balances are not reset. Quote-based equity estimates do not silently change ledger marks.
