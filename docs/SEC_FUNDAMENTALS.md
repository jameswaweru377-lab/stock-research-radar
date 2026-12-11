# Phase 2 — SEC fundamentals adapter

The server-only endpoint `GET /api/sec/{symbol}` resolves the symbol against the SEC's official company ticker file, then reads Company Facts and Submissions JSON. It returns reported facts, period history, selected calculated ratios, and recent periodic filings with filing dates, accession numbers, units, and SEC archive links.

## Configure SEC access

Set server-side `SEC_USER_AGENT` to an identifiable application name and a monitored contact email. Replace the example address with one you monitor:

```text
SEC_USER_AGENT=Stock Research Radar/1.0 contact@example.org
```

Do not commit a real contact address or expose this variable to client-side code. The endpoint intentionally returns HTTP 503 until configured. Company facts and submissions use server-side caching for six hours. SEC fair-access rules still apply; avoid unbounded symbol fan-out.

## Data semantics and ratios

- SEC Company Facts are reported accounting facts, not stock quotes or intraday data.
- Facts retain taxonomy, XBRL tag, unit, period start/end, form, filing date, accession, and source link.
- Annual/quarterly duration facts are kept separate from instant balance-sheet facts; instant facts do not require a period start.
- A later filed amendment supersedes an earlier filing for the same metric, period, form family, and unit.
- The endpoint exposes bounded history for revenue, gross profit, operating income, net income, assets, current assets, liabilities, current liabilities, equity, cash, operating cash flow, and capital expenditures.
- Margins require numerator and revenue to share period, duration, and unit. Current ratio and liabilities/equity use matching balance-sheet dates and units.
- These initial ratios are screening aids, not investment conclusions. TTM, average-balance ROA/ROE, issuer-specific custom tags, and full accounting reconciliation are not implemented. Missing values stay missing; annual and quarterly facts are never silently annualized.

## PostgreSQL migration

`drizzle/0001_sec_fundamentals.sql` defines PostgreSQL tables for issuers, securities, SEC filings, financial facts, and ingestion-run provenance. No database is connected in this phase: provisioning, Drizzle runtime wiring, and automated persistence remain pending until a free database connection is provisioned and verified.

## Manual smoke check

After setting the server-only variable, request `/api/sec/AAPL`. Verify issuer name, padded CIK, fact periods, calculated ratio bases, and SEC archive links. Unknown ticker returns 404; missing configuration returns 503. Never interpret SEC facts as current prices.

## Market-wide fundamentals screener

The listings worker downloads one weekly file of annual facts for every SEC filer from the
official XBRL frames API (`src/lib/market/sec-fundamentals.ts`, stored in R2 at
`fundamentals/sec-frames-v1.json`). About sixteen sequential requests cover the whole market,
sent with `SEC_USER_AGENT` and spaced 150 ms apart. A failed download keeps the last good file
and waits six hours before trying again.

- Year: the latest calendar year whose 10-Ks are mostly filed (falls back one year while thin).
- Revenue uses `Revenues`, then `RevenueFromContractWithCustomerExcludingAssessedTax`.
- Free cash flow is operating cash flow minus capital spending, only when both are reported.
- Market cap is an estimate: completed close × diluted weighted-average shares for the year.
- P/E, P/S, P/FCF, ROE and liabilities/equity are shown only when their base is positive.

The screener at `/market-analysis?mode=history` joins the file by ticker and adds the
Fundamentals, Valuation and Balance sheet views and six SEC-based presets. `/screener` now
links into these screens; the bundled 20-company filter list was removed.
