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

## Weekly data check

After each weekly SEC frames download, `src/lib/market/sec-data-check.ts` checks every company's figures. Rows that break an accounting identity (negative revenue, a zero share count, current assets above total assets, current liabilities above total liabilities) are held back from SEC screens outright. Rows that are unusual but possible (revenue changing more than 20 times in a year, net income or operating cash flow more than 20 times revenue, assets far from liabilities plus equity, an unusual share count) go to one free Cloudflare Workers AI call (`@cf/meta/llama-3.1-8b-instruct-fp8-fast`, largest 25 companies, 200 output tokens) that returns a verdict code only: likely error, unsure or plausible. Only "likely error" rows are held back; if the model is unavailable they stay visible. The screener says how many companies were held back. The call runs once per weekly file, a few dozen neurons against the free 10,000 a day.

## Dividends and the latest quarter

The same weekly download adds four dividend frames for the year (`CommonStockDividendsPerShareDeclared`,
then `CommonStockDividendsPerShareCashPaid`, in `USD-per-shares`; `PaymentsOfDividendsCommonStock`, then
`PaymentsOfDividends`) and the latest calendar quarter whose 10-Qs are mostly filed (45 days after the
quarter ends; a thin quarter, usually Q4, falls back one) against the same quarter a year earlier
(`NetIncomeLoss` and both revenue tags). That is up to 11 more requests a week. Missing frames leave
those columns blank; they never fail the file.

- Dividend yield = dividends per share for the year ÷ completed close. Yields above 40% are left blank.
- Payout ratio = cash dividends paid ÷ net income, only on a profit.
- Quarter growth compares the same calendar quarter a year apart; earnings growth needs a profit a year ago.

The screener gains the Latest quarter view, a working Dividends view, and the Dividend payers and
Growing this quarter presets. Files written before this carry no `schema: 2` metadata and are refreshed
on the next scheduled run.

## Lifecycle phase

The weekly file also carries four calendar years of revenue and operating income and three years of
cash flow, capital spending, dividends, buybacks and acquisitions (22 more frames requests a week,
schema 4). Each company gets a lifecycle phase (startup, hyper growth, operating leverage, capital
return, decline, Unclear or Not labelled) by the rules in `docs/LIFECYCLE_PHASE_SPEC.md`, shown in the
screener's Lifecycle view and the "Phase:" presets. Banks, insurers, REITs and funds (SIC 6000–6799)
are not labelled. Stock pages compute the same label from Company Facts.
