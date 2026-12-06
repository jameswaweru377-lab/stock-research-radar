# Co-pilot 2: educational trade checker and scheduled events

Mount `<CheckThisTrade symbol={symbol} />` from `src/components/copilot/trade-check.tsx` in regular HTML on stock chart or overview. Owner-only `/api/market/copilot?symbol=NVDA` runs only on explicit click/refresh. Uses existing quote, chart, completed-session history and frozen risk reader; no automated polling. The 45-day schedule is a finite official-date snapshot checked 2026-12-06, not a live news feed. Earnings only if existing curated issuer calendar has an announcement. Hourly range is observed 60-minute high-low, not extrapolated ATR. Hypothetical loss excludes execution costs and is not a maximum. Timestamp/coverage shown. No orders.

Local Chromium screenshots at 1366×768, 1440×900, 390×844; source is a clearly marked synthetic fixture (not live market data). No horizontal overflow. Temporary preview route excluded from commits.
