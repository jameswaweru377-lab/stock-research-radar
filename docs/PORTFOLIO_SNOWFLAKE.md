# Private portfolio Snowflake (v1)

My Holdings only. The Snowflake describes the current research evidence for the last saved list of positions. It is not a historical test, return forecast, fair-value estimate, or financial advice. No single overall grade is produced.

- Value: annual P/E on the latest completed session close, relative to eligible positive P/E values from the existing same-SIC peer slice (at least three other filers, ties worth half weight). No broad-sector fallback. Uses the existing estimate, including its share-class and plausibility guards.
- Reported growth: annual revenue versus the prior annual frame; clamp 50 + 2 × reported percent growth to 0–100.
- Profitability: equal average of net margin and free-cash-flow margin, each mapped by the same rule. Free cash flow needs both operating cash flow and capex.
- Financial health: equal average of clamp(100 − 125 × liabilities/assets) and clamp(50 × current ratio). Requires the reported components to be comparable. SIC 6000–6799 and unmapped SICs are withheld.
- Diversification: 100 × (1 − sum of squared covered company weights), with ticker classes and broker positions grouped by SEC filer. No fund look-through, sector correlation, or volatility adjustment.

The first four axes weight scored holdings by browser-recorded position value. All axes require at least 60% coverage of known positive recorded value. Positions with no value are counted separately; missing evidence does not become zero. No filled shape is shown if any axis is unavailable.

Data is read from current cached listing shards and weekly SEC calendar frames. The cached file must be at most 21 days old, frames must be at most 500 days old, and financial evidence requires the stored filer ID to match the current listing. Old ticker-only caches expose no company scores until the next normal weekly refresh. No extra SEC, Alpaca or AI requests are made. The private app route validates a same-origin owner request and only receives up to 30 exact ticker symbols per load. Prices, quantities, account names, return percentages and weights are not sent to this route. The refresh for the Holdings heatmap is separate and unchanged.

The coverage disclosure shows the first known blocker per holding and measure: a listing or issuer mismatch, an unavailable or older cached file, a missing fact or completed close, or an incomparable security or peer group. A failure to load Radar evidence is not treated as a failure by the company to report. This diagnostic does not change any scoring thresholds, fetch policy, or refresh cadence.

### Upgrade from the legacy SEC cache

The listings worker reads the same R2 object, with metadata schema 5 requiring normalized issuer IDs on every stored row. The next normal listings cron (every 15 minutes, after the listing step succeeds) rebuilds an older cache once using fresh SEC ticker associations and XBRL frames, even if the old file is under a week old. It does not attach current tickers to previously stored numbers. The early rebuild avoids paid AI, preserves prior likely-error holds, and does not publish another weekly phase alert. A failed or competing write leaves the last good file intact. After a successful rebuild there is no manual refresh command, and the weekly cadence resumes. Verify the changed retrieval time in **Data and limits**; remaining gaps can still be legitimate.

Reported Growth can fill a missing sales comparison for up to four SEC-verified issuers per authenticated request, without sending account data or weights. The fallback uses the existing SEC limiter and six-hour public-data cache; a slow provider does not hold the response beyond the 4.5-second fallback budget. Both USD sales figures must be for adjacent full fiscal years in the same annual 10-K (or comparable amendment), with the same US GAAP tag and confirmed filing accession and acceptance time. Fallback grades use the same score function and the same 60% rule. The source link and both fiscal year ends are shown in the card. No amounts are annualized to adjust for 53-week years, acquisitions or spin-offs. No changes to Value, Profitability, Financial Health or Diversification.
