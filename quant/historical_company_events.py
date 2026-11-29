"""Extract filing-linked event categories from official SEC submissions."""
import argparse
from datetime import datetime, timezone
import json
import os
import re
from urllib.parse import urlsplit
from urllib.request import Request, build_opener
from zipfile import ZipFile

from .historical_sec import MAX_CIKS, MAX_JSON_BYTES, NoRedirect, partition_rows, read_submission

ITEMS = frozenset("1.01 1.02 1.03 2.01 2.02 2.03 2.05 2.06 3.01 3.02 4.01 4.02 5.02 7.01 8.01".split())
FOREIGN_FORMS = {
    "6-K": "foreign-report", "6-K/A": "foreign-report",
    "20-F": "foreign-annual", "20-F/A": "foreign-annual",
    "40-F": "foreign-annual", "40-F/A": "foreign-annual",
}
BATCH_SIZE = 200


def cutoff_date(now):
    year = now.year - 5
    try:
        return now.date().replace(year=year)
    except ValueError:
        return now.date().replace(year=year, day=28)


def extract_partition(cik, columns, now):
    items = columns.get("items")
    by_accession = dict(zip(columns["accessionNumber"], items, strict=True)) if isinstance(items, list) else {}
    cutoff = cutoff_date(now)
    for filing in partition_rows(cik, columns, now):
        if datetime.fromisoformat(filing["available_at"]).astimezone(timezone.utc).date() <= cutoff:
            continue
        form = filing["form"]
        if form in FOREIGN_FORMS:
            codes = [FOREIGN_FORMS[form]]
        elif form in ("8-K", "8-K/A") and isinstance(raw := by_accession.get(filing["accession"]), str):
            codes = sorted({code.strip() for code in raw.split(",")} & ITEMS)
        else:
            continue
        if codes:
            yield filing, [dict(cik=cik, accession=filing["accession"], item=code) for code in codes]


def collect(cik, payload, now, archive=None):
    if str(payload.get("cik", "")).zfill(10) != cik:
        raise ValueError("SEC issuer identity mismatch")
    yield from extract_partition(cik, payload["filings"]["recent"], now)
    if archive:
        for partition in payload["filings"].get("files", [])[:32]:
            filename = partition["name"]
            if (not re.fullmatch(fr"CIK{cik}-submissions-[0-9]+\.json", filename)
                    or partition["filingTo"] < cutoff_date(now).isoformat()):
                continue
            with archive.open(filename) as stream:
                data = stream.read(MAX_JSON_BYTES + 1)
            if len(data) > MAX_JSON_BYTES:
                raise ValueError("SEC partition exceeds byte limit")
            yield from extract_partition(cik, json.loads(data), now)


def import_batch(filings, events):
    project = urlsplit(os.environ["SUPABASE_URL"])
    if (project.scheme != "https" or not re.fullmatch(r"[a-z0-9]+\.supabase\.co", project.netloc)
            or project.path not in ("", "/") or project.query or project.fragment):
        raise ValueError("Expected a hosted Supabase project origin")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    request = Request(f"https://{project.netloc}/rest/v1/rpc/radar_import_historical_company_events",
                      data=json.dumps({"p_filings": filings, "p_events": events}).encode(), method="POST",
                      headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with build_opener(NoRedirect()).open(request, timeout=15) as response:
        return json.loads(response.read(1024))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--zip", help="Official SEC submissions archive")
    source.add_argument("--live", action="store_true", help="Fetch one issuer from SEC")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("ciks", nargs="+")
    args = parser.parse_args()
    limit = 1 if args.live else MAX_CIKS
    if len(args.ciks) > limit or any(not re.fullmatch(r"[0-9]{1,10}", cik) for cik in args.ciks):
        parser.error(f"Supply up to {limit} numeric CIKs")
    now = datetime.now(timezone.utc)
    archive = ZipFile(args.zip) if args.zip else None
    try:
        for cik in sorted({cik.zfill(10) for cik in args.ciks}):
            entries = list(collect(cik, read_submission(cik, archive), now, archive))
            inserted = 0
            for offset in range(0, len(entries), BATCH_SIZE):
                rows = entries[offset:offset+BATCH_SIZE]
                if args.write:
                    inserted += import_batch([f for f, _ in rows], [e for _, events in rows for e in events])["events"]
            print(json.dumps(dict(cik=cik, filings=len(entries), events=sum(len(events) for _, events in entries),
                                  inserted=inserted)))
    finally:
        if archive:
            archive.close()


if __name__ == "__main__":
    main()
