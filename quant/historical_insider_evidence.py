"""Read a manually downloaded SEC Form 3/4/5 ZIP, one CIK, with no network or writes.

The public quarterly dataset presents as-filed structured data; it is not a
point-in-time research feed. This local parser reads only non-derivative rows,
retains amendments separately, and never totals purchases, sales or ownership.

Schema: https://www.sec.gov/files/insider_transactions_readme.pdf
Downloads: https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets
"""
import argparse
import csv
from datetime import date, datetime, timezone
from io import TextIOWrapper
import json
from pathlib import Path
import re
from zipfile import ZipFile

DATASET_URL = "https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets"
MAX_ARCHIVE_BYTES = 40 * 1024 * 1024
MAX_MEMBER_BYTES = 80 * 1024 * 1024
MAX_TABLE_ROWS = 1_000_000
MAX_MATCHED_ROWS = 5_000
ACCESSION = re.compile(r"[0-9]{10}-[0-9]{2}-[0-9]{6}")
FORMS = {"3", "3/A", "4", "4/A", "5", "5/A"}
MONTHS = {name: i for i, name in enumerate(
    ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"), 1)}
SUBMISSION_COLUMNS = (
    "ACCESSION_NUMBER", "ISSUERCIK", "DOCUMENT_TYPE", "FILING_DATE", "PERIOD_OF_REPORT",
)
COMMON_COLUMNS = (
    "ACCESSION_NUMBER", "SECURITY_TITLE", "SHRS_OWND_FOLWNG_TRANS", "DIRECT_INDIRECT_OWNERSHIP",
)
TRANSACTION_COLUMNS = COMMON_COLUMNS + (
    "NONDERIV_TRANS_SK", "TRANS_DATE", "TRANS_CODE", "TRANS_SHARES",
    "TRANS_PRICEPERSHARE", "TRANS_ACQUIRED_DISP_CD",
)
HOLDING_COLUMNS = COMMON_COLUMNS + ("NONDERIV_HOLDING_SK",)


def _canonical_cik(value):
    return value.zfill(10) if isinstance(value, str) and re.fullmatch(r"[0-9]{1,10}", value) and int(value) else None


def _date(value):
    match = re.fullmatch(r"([0-9]{2})-([A-Z]{3})-([0-9]{4})", value)
    if not match or match[2] not in MONTHS:
        raise ValueError("Invalid reported date")
    return date(int(match[3]), MONTHS[match[2]], int(match[1]))


def _quantity(value):
    """Keep the decimal representation; a blank number is unknown, not zero."""
    if not value:
        return None
    if not re.fullmatch(r"[0-9]{1,16}(?:\.[0-9]{1,12})?", value):
        raise ValueError("Invalid reported quantity")
    return value


def _rows(archive, name, columns):
    matching = [entry for entry in archive.infolist() if entry.filename == name]
    if len(matching) != 1 or matching[0].file_size > MAX_MEMBER_BYTES:
        raise ValueError("Missing, duplicate or oversized SEC table: " + name)
    with archive.open(matching[0]) as stream, TextIOWrapper(stream, encoding="utf-8-sig", newline="") as text:
        reader = csv.DictReader(text, delimiter="\t", strict=True)
        headers = reader.fieldnames or []
        if len(headers) != len(set(headers)) or not set(columns) <= set(headers):
            raise ValueError("Invalid SEC table fields: " + name)
        for index, row in enumerate(reader, 1):
            if index > MAX_TABLE_ROWS:
                raise ValueError("SEC table exceeds row limit")
            if None in row or any(value is None for value in row.values()):
                raise ValueError("Malformed SEC table row")
            yield row


def _filing_url(cik, accession):
    return (
        f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/"
        f"{accession.replace('-', '')}/{accession}-index.htm"
    )


def _submission_key(row):
    return tuple(row[column] for column in SUBMISSION_COLUMNS)


def _read_submissions(archive, cik, cutoff):
    """Resolve actual subject issuer by issuer CIK, never by ticker or agent accession prefix."""
    candidates = {}
    for row in _rows(archive, "SUBMISSION.tsv", SUBMISSION_COLUMNS):
        if _canonical_cik(row["ISSUERCIK"]) != cik:
            continue
        accession = row["ACCESSION_NUMBER"]
        if accession in candidates and candidates[accession] != _submission_key(row):
            raise ValueError("Conflicting submission accession")
        candidates[accession] = _submission_key(row)
        if len(candidates) > MAX_MATCHED_ROWS:
            raise ValueError("Issuer filings exceed bounded local limit")

    # Check for cross-issuer conflicts without retaining the entire market in memory.
    if candidates:
        for row in _rows(archive, "SUBMISSION.tsv", SUBMISSION_COLUMNS):
            prior = candidates.get(row["ACCESSION_NUMBER"])
            if prior is not None and prior != _submission_key(row):
                raise ValueError("Conflicting issuer identity for submission accession")

    filings = {}
    invalid = False
    for accession, (_, _, form, raw_filed, raw_report) in candidates.items():
        try:
            filed, report = _date(raw_filed), _date(raw_report)
            if not ACCESSION.fullmatch(accession) or form not in FORMS or not report <= filed <= cutoff:
                raise ValueError("Invalid filing metadata")
        except ValueError:
            invalid = True
            continue
        filings[accession] = {
            "cik": cik, "accession": accession, "form": form,
            "filed": filed.isoformat(), "report_date": report.isoformat(), "url": _filing_url(cik, accession),
        }
    return filings, invalid


def _read_security_row(row, filing, key_column):
    key, security = row[key_column], row["SECURITY_TITLE"]
    ownership = row["DIRECT_INDIRECT_OWNERSHIP"]
    if not re.fullmatch(r"[0-9]{1,38}", key) or not security.strip() or len(security) > 128 or not security.isprintable():
        raise ValueError("Invalid security identity")
    if ownership not in ("D", "I"):
        raise ValueError("Invalid direct/indirect ownership code")
    fn_columns = [key for key in row if key.endswith("_FN")]
    return {
        **filing, "row_key": key, "security_title": security, "ownership_code": ownership,
        "has_footnotes": any(row[key] for key in fn_columns) if fn_columns else None,
    }


def _read_transaction(row, filing, key):
    evidence = _read_security_row(row, filing, key)
    trans_date = _date(row["TRANS_DATE"]).isoformat()
    code, acquired = row["TRANS_CODE"], row["TRANS_ACQUIRED_DISP_CD"]
    if filing["form"].removesuffix("/A") == "3" or trans_date > filing["filed"]:
        raise ValueError("Invalid transaction form or date")
    if code and not re.fullmatch(r"[A-Z]", code) or acquired not in ("A", "D"):
        raise ValueError("Invalid reported transaction code")
    return {
        **evidence, "transaction_date": trans_date, "transaction_code": code or None,
        "acquired_disposed": acquired, "shares": _quantity(row["TRANS_SHARES"]),
        "price_per_share": _quantity(row["TRANS_PRICEPERSHARE"]), "price_currency": None,
        "shares_after": _quantity(row["SHRS_OWND_FOLWNG_TRANS"]),
    }


def _read_holding(row, filing, key):
    return {
        **_read_security_row(row, filing, key),
        "reported_shares": _quantity(row["SHRS_OWND_FOLWNG_TRANS"]),
    }


def _collect_table(archive, name, columns, key_column, parse, filings):
    seen = {}
    invalid = False
    for row in _rows(archive, name, columns):
        filing = filings.get(row["ACCESSION_NUMBER"])
        if filing is None:
            continue
        try:
            record = parse(row, filing, key_column)
        except ValueError:
            invalid = True
            continue
        key = (record["accession"], record["row_key"])
        if key in seen and seen[key] != record:
            raise ValueError("Conflicting non-derivative row key")
        seen[key] = record
        if len(seen) > MAX_MATCHED_ROWS:
            raise ValueError("Issuer observations exceed bounded local limit")
    return sorted(seen.values(), key=lambda row: (row["filed"], row["accession"], row["row_key"]), reverse=True), invalid


def collect_insider_evidence(path, expected_cik, checked_at):
    """Return as-filed observations from one explicitly supplied local quarterly ZIP.

    No archive download, extraction to disk, owner addresses/names, database
    writes or aggregate trading calculation. The caller must obtain the ZIP
    from DATASET_URL; this parser validates schema and subject CIK relationships,
    not the provenance/authenticity of an arbitrary local file.
    """
    cik = _canonical_cik(expected_cik)
    if not cik or not isinstance(checked_at, datetime) or checked_at.utcoffset() is None:
        raise ValueError("A valid CIK and timezone-aware check timestamp are required")
    checked = checked_at.astimezone(timezone.utc)
    path = Path(path)
    if path.stat().st_size > MAX_ARCHIVE_BYTES:
        raise ValueError("Local SEC archive exceeds byte limit")

    with ZipFile(path) as archive:
        if len(archive.infolist()) > 32:
            raise ValueError("Unexpected SEC archive member count")
        filings, invalid_filings = _read_submissions(archive, cik, checked.date())
        transactions, invalid_transactions = _collect_table(
            archive, "NONDERIV_TRANS.tsv", TRANSACTION_COLUMNS, "NONDERIV_TRANS_SK", _read_transaction, filings,
        )
        holdings, invalid_holdings = _collect_table(
            archive, "NONDERIV_HOLDING.tsv", HOLDING_COLUMNS, "NONDERIV_HOLDING_SK", _read_holding, filings,
        )
    incomplete = invalid_filings or invalid_transactions or invalid_holdings
    reason = (
        "Local archive, source authenticity not independently verified. As-filed non-derivative rows only; "
        "amendments remain separate and joint reporting persons are not attributed or summed. "
        "Reported acquisition/disposition codes do not themselves establish open-market buying or selling. "
        "Prices have no independently validated currency; shares are not split-adjusted and footnote text is not read. "
        "The quarterly archive is not a point-in-time feed and its publication may follow the filing dates. "
        "Absence of returned rows does not establish absence of transactions or holdings."
    )
    if incomplete:
        reason += " Some issuer rows were invalid or after the checked date and excluded."
    return {
        "cik": cik, "status": "partial" if incomplete else "ok", "source": "SEC Insider Transactions Data Sets (local archive)",
        "source_url": DATASET_URL, "checked_at": checked.isoformat(), "reason": reason,
        "transactions": transactions, "holdings": holdings,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", required=True, help="Local quarterly ZIP downloaded from SEC's Insider Transactions Data Sets page")
    parser.add_argument("cik", help="SEC subject issuer CIK")
    args = parser.parse_args()
    print(json.dumps(collect_insider_evidence(args.zip, args.cik, datetime.now(timezone.utc)), indent=2))


if __name__ == "__main__":
    main()
