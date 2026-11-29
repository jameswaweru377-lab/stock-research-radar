# Private actual-investment integration

Status: design handoff only. The existing /portfolio page remains simulated. No actual investment data, spreadsheet identifiers, account identifiers, credentials or tokens belong in this repository, public reports, telemetry, or build-time variables.

## Data contract

An owner-controlled, unpublished Google spreadsheet has five tabs. Read bounded ranges using Google Sheets API with authenticated, read-only access and validate header names before reading rows. All timestamps are UTC ISO 8601 strings. All percentage fields use percentage points (not fractions). Blank means unavailable, never zero.

- Portfolio Overview: portfolio_name, retrieved_at_utc, quote_as_of_utc, reporting_currency, portfolio_value, daily_change, daily_change_pct_points, holding_count, transaction_count, purchase_totals_usd, holding_gain_loss_sum_kes, source, status.
- Holdings: holding_key, ticker, company, exchange, share_price_usd, shares_displayed, day_change_kes, day_change_pct_points, gain_loss_kes, return_pct_points, market_value_kes, avg_purchase_price_usd, purchase_cost_usd, retrieved_at_utc.
- Transactions: transaction_key, transaction_date, ticker, company, exchange, action, price_usd, shares_displayed, total_usd, currency, first_seen_at_utc.
- Performance History: retrieved_at_utc, quote_as_of_utc, portfolio_value, currency, daily_change, daily_change_pct_points, holding_count, purchase_totals_usd, holding_gain_loss_sum_kes.
- Synchronization Log: attempt_at_utc, status, source, holding_count, transaction_count, detail. Keep error details sanitized.

The source may display rounded quantities, so never reconstruct cost or portfolio value by multiplying displayed shares by quote price. Transaction totals represent displayed original purchases, not necessarily remaining cost basis after sales. Do not substitute gross purchases for invested capital after sales. Reconcile lots and label cost basis unavailable if reconciliation is unsupported. Preserve distinct identical source transactions using occurrence-indexed keys when no provider ID exists. Source snapshots can be stale on market holidays. Never compare USD price returns directly to KES portfolio returns.

## Security gate before implementation

Use a dedicated separate actual-investments page and a server-only endpoint under /api/account so the existing path-scoped account cookie can be used. Extract and reuse the existing account route's verified Supabase session checks; independently enforce a specific configured owner UUID, not merely any authenticated account. Deny missing, expired, anonymous and non-owner sessions before making any Google request. Do not weaken MFA checks. Feature flag defaults off. Return generic errors and private, no-store cache headers on every path.

Prefer an approved Google OAuth flow with the owner granting only the Google Sheets read permission needed for the designated spreadsheet; validate the target spreadsheet against server-only configuration. Do not reuse a connector token or browser cookies; do not use publish-to-web, public CSV exports, URL-embedded secrets or shared links. If a service identity is proposed instead, obtain explicit approval for the exact identity and reader grant before changing sharing. Store credentials only in approved server secret storage; do not put an actual spreadsheet ID or user ID in this document or source control. The OAuth client and production owner session must be configured and verified before activation.

Use fixed Google API hosts, bounded request sizes and timeouts, no redirects, no data logging, no public caching, and no static generation. Do not pass actual holding symbols to third parties in a way that reveals the private portfolio; use existing independently collected market/sector/news datasets and join server-side. No paper ledger integration, broker access or order controls.

## Display contract

Show latest successful synchronization time, quote time and source currency. Market value and P/L use source reporting currency; original purchase amounts use transaction currency. Clearly distinguish unrealized return from realized gains and net deposits. Allocation weights use same-currency market values and report missing coverage. Sector mapping and news require verified existing market evidence; unknown sectors stay unknown. Benchmark comparisons require same currency, aligned timestamps and a cash-flow-aware return method; show unavailable until sufficient evidence exists.

## Acceptance gates

Synthetic tests only: unauthenticated and other-account requests denied without upstream Google calls, expired access fails closed, no secrets in errors or client bundles, no public response caching, valid owner's read succeeds, malformed schema and inconsistent row counts fail without overwriting last valid records, fractional quantities and cost totals preserved, duplicate reconciliation is idempotent, and actual and paper views isolated. Production activation requires a confirmed owner account, a separately authorized Google read-only credential, and explicit end-to-end tests including privacy. A scheduled task being enabled is not evidence it can access an authenticated browser session. If it cannot, retain last valid snapshot and use authorized manual refresh rather than bypassing Google security.
