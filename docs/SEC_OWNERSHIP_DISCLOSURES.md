# SEC ownership and issuer disclosures

## Service evidence: filing metadata only

`normalizeOwnershipDisclosures(payload, expectedCik, checkedAt, now)` works on the SEC Submissions JSON already fetched for the issuer. It does not cause another request, scrape a page, retrieve a new archive, change the shared request limit or store raw filing text. The caller supplies the validated issuer CIK and check timestamp. The result contains a source, check time, most recent retained filing date (`asOf`, null when no records), status, reason, and date-sorted `records`.

Each record has its original form, accession, filed date, report date when valid, an EDGAR filing-index URL constructed from the requested CIK and accession, a descriptive label, and a disclosure scope.

| Category | Forms | What the record means |
| --- | --- | --- |
| Insider | 3, 4, 5, amendments | Associated filing. Confirm the issuer and reporting person in the filing itself. Filing metadata cannot identify a purchase, sale, grant, quantity, price or shareholder. |
| Beneficial ownership | SC 13D/G and SCHEDULE 13D/G, amendments | Associated filing. The filing contents establish the subject company, reporting person, class and reported amount. A filing record itself establishes none of those facts. |
| Manager reports | 13F-HR, 13F-NT, amendments | Reports/notifications by the associated reporting manager, not proof of institutional holdings in the selected issuer. |
| Proxy | DEF 14A, amendments | Link to review governance and ownership context. |
| Annual report | 10-K, 20-F, 40-F, amendments | Link to review material risks and segment information. Specific risk or segment facts are not extracted. |

The normalizer inspects at most 3,000 recent rows within 730 calendar days of the check. It retains up to 20 insider, 15 beneficial-ownership, 8 manager, 4 proxy and 4 annual-report links. Different accession numbers remain separate, including amendments; exact duplicate records are deduplicated, conflicting duplicate accessions excluded. Invalid dates, post-check acceptance times, and malformed accession numbers are rejected. Untrusted primary-document paths are not used. A mismatched CIK, missing/misaligned required columns, or malformed supplied acceptance column makes the evidence unavailable. A malformed optional report-date column is discarded in full to avoid shifted date attribution.

`ok` describes valid bounded metadata, even if the window is empty. `partial` describes invalid/conflicting/truncated rows; neither is a completeness measure. `unavailable` means the submission envelope/check could not be validated. The SEC recent submissions window may not span 730 days for active filers. Older partitions are not fetched. Filing date precision is one day; when provided, acceptance timestamps are also validated. An absent record is not proof of absent holdings, transactions, or risks.

## Optional local structured insider dataset

The separately tested offline utility is available for an explicitly supplied, manually downloaded quarterly SEC ZIP:

```bash
python -m quant.historical_insider_evidence --zip /path/to/downloaded_form345.zip 0000320193
```

Download the archive from the SEC's Insider Transactions Data Sets page. The command does not fetch anything, extract files to disk, write to the site's database, save results, include personal addresses or names, or upload data. It prints bounded JSON to standard output. It accepts one issuer CIK and one archive, maximum 40 MiB compressed, up to 80 MiB per selected member, 1,000,000 scanned rows per table and 5,000 selected rows per table. It joins the documented SUBMISSION, NONDERIV_TRANS and NONDERIV_HOLDING tables by accession and exact subject CIK. It rejects duplicate-conflicting subject identities and selected observation keys. The schema and identity checks do not independently authenticate the manually supplied local archive.

The output includes filing and transaction/report dates, accession, row key and filing link. Non-derivative transaction codes, reported acquisition/disposition fields, direct/indirect ownership indicator, share amounts, price per share and shares following a transaction are the structured as-filed values. Decimal quantities are strings to preserve precision. Empty numeric values are null; an explicitly reported zero stays zero. Price currency is not independently validated and is null. Holdings rows provide their reported non-derivative shares. Footnote presence is surfaced when supplied but footnote text is not read. Amendments remain separate and joint filers are not attributed or summed. No purchases/sales/ownership totals are inferred, and derivative records are not parsed.

This utility is not integrated into automated research, the web UI, backtests, or durable storage. Quarterly archive publication follows filing dates and may include amendments and corrections, so it is not a point-in-time feed. Tests use local synthetic ZIP fixtures; live quarterly ZIP extraction was not verified in this upgrade. No numerical SEC 13D/G or 13F positions have been ingested. Matching 13F holdings to a selected security requires validated security-class identifiers and manager-report coverage; manager filing metadata must not be used as a replacement.

## Primary references

- SEC Submissions API: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
- EDGAR archive and accession structure: https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
- Filing form overview: https://www.sec.gov/search-filings/edgar-search-assistance/using-edgar-research-investments
- Institutional manager reports: https://www.sec.gov/rules-regulations/staff-guidance/frequently-asked-questions-about-form-13f
- Public Form 13F data: https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets
- Insider quarterly archives: https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets
- Insider archive schema: https://www.sec.gov/files/insider_transactions_readme.pdf
