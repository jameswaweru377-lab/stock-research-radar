# Market data and corporate-action evidence

The `/market-data` workspace complements the existing `/history` browser import and optional bounded Alpaca IEX CSV export. It does not add a second credentialed API, a public quote redistribution feed, or any brokerage integration. No paid data service, credentials, account signup or live market data is required for the local workflow.

## Provider review (2026-11-28)

Official documentation reviewed:

| Source | Documented scope | Decision |
|---|---|---|
| [Alpaca market data plans](https://docs.alpaca.markets/us/v1.1/docs/about-market-data-api), [v2 stock bars](https://docs.alpaca.markets/us/reference/stockbars), [corporate actions](https://docs.alpaca.markets/us/reference/corporateactions-1) | Basic market data includes IEX (one exchange) via an account, with bounded historical access. The v2 `adjustment=split` option adjusts prices and volume for forward/reverse splits, distinct from dividend/all adjustments. Corporate actions are a separate authenticated product and may have incomplete records. | Retain the existing opt-in IEX adapter and explicit split-only export. Confirm the owner's account entitlements/terms before enabling other feeds. No new corporate-action credentials or account provisioning. |
| [SEC EDGAR public APIs](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | Public issuer submission history and financial XBRL facts; no API key for these public datasets. SEC Fair Access still applies. Individual issuer filings can document specific stock splits and other events. | Reuse existing configured SEC access. Not a market price or complete corporate-action calendar. Do not infer that there were no actions merely because Company Facts lacks a tag. |
| [Nasdaq Daily List](https://nasdaqtrader.com/Trader.aspx?id=DailyListPD), [migration notice](https://www.nasdaqtrader.com/TraderNews.aspx?id=DTN2026-26) | Nasdaq-listed corporate-action product with subscription and agreements. A November 2026 announced migration includes plans for selected public information, not established complete free historical coverage. | Do not enable a subscription or assume the announced public dataset is available/complete. |
| [FINRA developer documentation](https://developer.finra.org/docs) | OTC Daily List and other OTC-related datasets; individual developers can obtain credentials for the API. | Not a complete U.S. exchange-listed corporate-action source. |
| [Massive Stocks pricing](https://massive.com/pricing?product=stocks), [API overview](https://massive.com/docs/rest/stocks/overview) | The documented Basic individual plan advertises $0/month, EOD coverage and Corporate Actions, with limited call rate/history. It requires account/API credentials. | Candidate only, not enabled or tested against an owner's entitlement. |
| [Alpha Vantage documentation](https://www.alphavantage.co/documentation/), [API keys](https://www.alphavantage.co/support/api-key/) | Account API key required; full adjusted history and certain U.S. quote entitlements have premium constraints. | Not enabled; free access cannot be assumed equivalent to the needed adjusted dataset. |

No reviewed API is both credential-free and established as a comprehensive, authorized U.S. listed-stock price and corporate-action source. That is a documented blocker, not a reason to scrape informal endpoints. Provider plans, access, terms and data quality can change, and these are documentation findings rather than verified owner entitlements. Never charge the owner or bypass provider restrictions.

## Browser-only event workflow

1. Open `/market-data`. Download the empty corporate-action CSV template, or supply a compatible authorized export. Assemble rows from original issuer/SEC/exchange notices or an authorized provider. Use the exact date that a split affects trading prices (the first trading date on its new basis), not only an announcement date; for a cash dividend use its ex-date.
2. Import the CSV for one symbol. The following header is required (case-insensitive, any order):

   ```csv
   symbol,event_type,effective_date,evidence_date,source_kind,source_url,new_shares,old_shares,cash_dividend_usd
   ```

   - `event_type`: `forward_split`, `reverse_split`, `cash_dividend`, `stock_dividend`, `spin_off`, `merger`, `symbol_change`, `other`.
   - `effective_date` and `evidence_date` are real YYYY-MM-DD dates no later than the import date. Evidence date is when the document was filed or published; later confirmation is permitted for retrospective research and must not be treated as point-in-time simulation data.
   - `source_kind`: `sec-filing`, `issuer-ir`, `exchange-notice`, `authorized-provider`. A public HTTPS evidence URL is mandatory. SEC citations must use a direct document within the official SEC EDGAR filing archive. Links are structurally checked, not automatically fetched or authenticated. Other source kinds are the user's declared provenance.
   - Split rows require positive integer `new_shares` and `old_shares` in that order; forward ratios must be greater than one, reverse ratios less than one. Cash dividend rows require a positive USD per-share amount. Leave non-applicable fields blank.
   - Conflicting/duplicate same-day rows fail validation; resolve the underlying evidence rather than choosing arbitrarily. Header-only files indicate no reported events; they do not demonstrate that no event took place.
   - Up to 256 KiB and 1,000 rows, with quoted CSV cells, BOM, CRLF/LF accepted. Unknown, mixed-symbol or malformed events fail; no events are silently fabricated.
3. Inspect the date, event terms, source category and linked evidence. The page keeps the imported status, user's symbol, effective and evidence dates, and browser import UTC timestamp. It cannot authenticate evidence, verify issuer continuity or detect omitted actions from a CSV.
4. Use `/history` to import an authorized price CSV or request the existing optional bounded IEX split-only history export. Enter two actual USD endpoint closes and observation dates from the documented same-security, same-basis source. Enter the sources used for corporate-action completeness, then explicitly attest to reviewing the complete action history for that exact interval. No blanket completeness is inferred from an API, empty file, recent filing, or symbol match.
5. Run the reconciliation. If the basis is unknown, USD confirmation missing, dates/values invalid, evidence missing or not reviewed, or a disruptive action is present, the output remains unavailable with a reason. Prices and event amounts use decimal strings (up to 12 whole digits and eight fractional digits); all split arithmetic and percent rounding use integer `BigInt` rational math. No financial values are stored as floating-point during this calculation.

## Adjustment and coverage

For raw USD endpoint closes, the split-only price change is

```text
100 * ((ending_close * product(new_shares / old_shares)) / starting_close - 1)
```

Only split effective dates **after** the starting observation date and **through** the ending date are applied. Source-adjusted closes are not adjusted a second time. Results are rounded to four decimal places, conditional on user-supplied evidence and coverage attestation, and never described as independently verified prices or total returns. Cash dividends are documented but excluded; spin-offs, mergers, symbol changes, stock dividends and other disruptive events within the interval block reconciliation pending a separate security/return analysis. Endpoint comparisons establish neither every trading session nor broader market coverage.

The result preserves the entered price source, reviewed corporate-action coverage sources, start/end dates, adjustment basis, calculated UTC timestamp and in-range action counts. No live price, fresh market feed, current return ranking, order or investment decision is implied.

## Privacy and verification

All file parsing, evidence checks and exact arithmetic run in browser tab memory. Nothing from the selected file or manually entered price endpoints is uploaded, logged, sent to an external provider or persisted by the workspace. Clear imported data or perform a full reload to discard it. Opening an external source link, or explicitly requesting an IEX CSV via the separate historical workspace, is a separate user-driven network request.

Run `npm test -- src/lib/market-evidence.test.ts` for exact decimal, forward/inverse split, duplicate, source URL, missing metadata, no-double-adjustment and unavailable cases. Run the full typecheck, lint, unit-test and build commands before deployment. A successful structural validator does not constitute live provider verification.
