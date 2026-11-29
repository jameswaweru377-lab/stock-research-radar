"""Import curated USD company facts from an official EDGAR companyfacts ZIP."""
import argparse
from datetime import date, datetime, timezone
from decimal import Decimal
import json
import re
from zipfile import ZipFile

from .historical_sec import MAX_BATCH_ROWS, MAX_CIKS, read_partitions, read_submission, store_batch

MAX_MEMBER_BYTES = 20_000_000
CONCEPTS = {
    "Assets", "Liabilities", "StockholdersEquity", "NetIncomeLoss", "OperatingIncomeLoss",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "NetCashProvidedByUsedInOperatingActivities", "PaymentsToAcquirePropertyPlantAndEquipment",
}
FORMS = {"10-K", "10-Q", "20-F", "40-F"}
INSTANT_CONCEPTS = {"Assets", "Liabilities", "StockholdersEquity"}


def company_fact_rows(cik, payload, filings):
    if str(payload.get("cik", "")).zfill(10) != cik:
        raise ValueError("SEC company facts issuer identity mismatch")
    verified_filings = {row["accession"]: row["form"] for row in filings if row["cik"] == cik}
    gaap = payload["facts"].get("us-gaap", {})
    seen = set()
    for concept in sorted(CONCEPTS & gaap.keys()):
        for item in gaap[concept]["units"].get("USD", []):
            accession = item.get("accn")
            form = item.get("form")
            if (not isinstance(form, str) or form.removesuffix("/A") not in FORMS
                    or verified_filings.get(accession) != form):
                continue
            try:
                end = date.fromisoformat(item["end"])
                if concept not in INSTANT_CONCEPTS and "start" not in item:
                    continue
                start = date.fromisoformat(item["start"]) if "start" in item else end
                value = item["val"]
            except (KeyError, TypeError, ValueError):
                continue
            if (start > end or not isinstance(value, (int, Decimal))
                    or isinstance(value, bool) or not Decimal(value).is_finite()
                    or abs(value) > 10**19 or Decimal(value).as_tuple().exponent < -4):
                continue
            key = (accession, concept, start, end, value)
            if key in seen:
                continue
            seen.add(key)
            yield {
                "cik": cik, "accession": accession, "concept": concept,
                "period_start": start.isoformat(), "period_end": end.isoformat(),
                "amount_usd": str(value),
            }


def read_company_facts(archive, cik):
    member = archive.getinfo(f"CIK{cik}.json")
    if member.file_size > MAX_MEMBER_BYTES:
        raise ValueError("SEC company facts member exceeds byte limit")
    with archive.open(member) as stream:
        raw = stream.read(MAX_MEMBER_BYTES + 1)
    if len(raw) > MAX_MEMBER_BYTES:
        raise ValueError("SEC company facts member exceeds byte limit")
    return json.loads(raw, parse_float=Decimal)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--submissions", required=True)
    parser.add_argument("--company-facts", required=True)
    parser.add_argument("--write", action="store_true")
    parser.add_argument("ciks", nargs="+")
    args = parser.parse_args()
    if len(args.ciks) > MAX_CIKS or any(not re.fullmatch(r"[0-9]{1,10}", cik) for cik in args.ciks):
        parser.error(f"Supply up to {MAX_CIKS} numeric CIKs")
    now = datetime.now(timezone.utc)
    with ZipFile(args.submissions) as submissions, ZipFile(args.company_facts) as facts:
        for cik in sorted({cik.zfill(10) for cik in args.ciks}):
            filings = list(read_partitions(cik, read_submission(cik, submissions), submissions, now))
            rows = list(company_fact_rows(cik, read_company_facts(facts, cik), filings))
            inserted = 0
            if args.write:
                for offset in range(0, len(filings), MAX_BATCH_ROWS):
                    store_batch(filings[offset:offset + MAX_BATCH_ROWS])
                for offset in range(0, len(rows), MAX_BATCH_ROWS):
                    inserted += store_batch(rows[offset:offset + MAX_BATCH_ROWS], company_facts=True)
            print(json.dumps({"cik": cik, "eligible": len(rows), "inserted": inserted}))


if __name__ == "__main__":
    main()
