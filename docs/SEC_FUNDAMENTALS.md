# Phase 2 — SEC fundamentals adapter

The server-only endpoint `GET /api/sec/{symbol}` resolves the symbol against the SEC official company ticker file, then reads the issuer's Company Facts and Submissions JSON. It returns a normalized set of common US-GAAP facts and recent periodic filings with filing dates, accession numbers, units, and SEC archive links.

## Configure SEC access

Set server-side `SEC_USER_AGENT` to an identifiable application name and a monitored contact email. Replace the example address below with one you monitor:

```text
SEC_USER_AGENT=Stock Research Radar/1.0 contact@example.org
```

Do not commit a real contact address or expose this variable to client-side code. The endpoint intentionally returns HTTP 503 until configured. Company facts and submissions use server-side caching for six hours. SEC fair-access rules still apply; avoid unbounded symbol fan-out.

## Data semantics

- SEC Company Facts are reported accounting facts, not stock quotes or intraday data.
- Each fact retains taxonomy, XBRL tag, unit, period start/end, form, filing date, accession, and source link.
- A later filed observation for the same metric and period end supersedes an earlier filing.
- This first pass exposes the latest observation for common revenue, operating income, net income, assets, liabilities, cash, operating cash flow, and capital expenditures.
- It does not yet construct TTM values, reconcile issuer-specific custom tags, or calculate ratios. Annual and quarterly observations are not silently mixed or annualized.
- Missing tags remain absent, not zero.

## PostgreSQL migration

`drizzle/0001_sec_fundamentals.sql` defines PostgreSQL tables for issuers, securities, SEC filings, financial facts, and ingestion-run provenance. It is a plain SQL migration. No database is connected in this phase: Neon provisioning, Drizzle runtime wiring, and automated persistence remain pending until a free database connection is explicitly authorized and verified.

## Manual smoke check

After setting the server-only variable, request `/api/sec/AAPL`. Verify issuer name, padded 10-digit CIK, fact dates, and SEC archive links. An unknown ticker should return 404; without the variable, expect 503. Never interpret SEC facts as current prices.
