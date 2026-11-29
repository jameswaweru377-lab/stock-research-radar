"""Collect bounded filing metadata from official EDGAR submissions or a local SEC ZIP."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
import re
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import ZipFile

MAX_JSON_BYTES = 8 * 1024 * 1024
MAX_BATCH_ROWS = 500
MAX_CIKS = 5
SEC_ORIGIN = "https://data.sec.gov"
FORMS = {"10-K", "10-Q", "8-K", "20-F", "40-F", "6-K", "3", "4", "5"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_json(url, headers):
    with build_opener(NoRedirect()).open(Request(url, headers=headers), timeout=15) as response:
        content = response.read(MAX_JSON_BYTES + 1)
    if len(content) > MAX_JSON_BYTES:
        raise ValueError("Response exceeds byte limit")
    return json.loads(content)


def read_submission(cik, archive=None):
    filename = f"CIK{cik}.json"
    if archive is None:
        agent = os.environ.get("SEC_USER_AGENT", "")
        if not re.search(r"[^\s@]+@[^\s@]+\.[^\s@]+", agent):
            raise ValueError("SEC_USER_AGENT must identify the application and contact")
        return read_json(f"{SEC_ORIGIN}/submissions/{filename}", {"User-Agent": agent})
    info = archive.getinfo(filename)
    if info.file_size > MAX_JSON_BYTES:
        raise ValueError("ZIP member exceeds byte limit")
    with archive.open(info) as stream:
        return json.loads(stream.read(MAX_JSON_BYTES + 1))


def filing_rows(cik, payload, now):
    if str(payload.get("cik", "")).zfill(10) != cik:
        raise ValueError("SEC issuer identity mismatch")
    recent = payload["filings"]["recent"]
    yield from partition_rows(cik, recent, now)


def partition_rows(cik, recent, now):
    fields = ("accessionNumber", "form", "acceptanceDateTime")
    cutoff = now - timedelta(days=5 * 366)
    for accession, form, accepted in zip(*(recent[field] for field in fields), strict=True):
        if not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession) or form.removesuffix("/A") not in FORMS:
            continue
        try:
            available = datetime.fromisoformat(accepted)
        except (TypeError, ValueError):
            continue
        if available.tzinfo is not None and cutoff <= available <= now:
            yield {"accession": accession, "cik": cik, "form": form, "available_at": available.isoformat()}


def read_partitions(cik, payload, archive, now):
    yield from filing_rows(cik, payload, now)
    cutoff = (now - timedelta(days=5 * 366)).date()
    partitions = payload["filings"].get("files", [])
    for partition in partitions[:32]:
        filename = partition["name"]
        if (not re.fullmatch(fr"CIK{cik}-submissions-[0-9]+\.json", filename)
                or datetime.fromisoformat(partition["filingTo"]).date() < cutoff):
            continue
        with archive.open(filename) as stream:
            data = stream.read(MAX_JSON_BYTES + 1)
        if len(data) > MAX_JSON_BYTES:
            raise ValueError("ZIP partition exceeds byte limit")
        yield from partition_rows(cik, json.loads(data), now)


def store_batch(rows, *, company_facts=False):
    project = urlsplit(os.environ["SUPABASE_URL"])
    if (project.scheme != "https" or not re.fullmatch(r"[a-z0-9]+\.supabase\.co", project.netloc)
            or project.path not in ("", "/") or project.query or project.fragment):
        raise ValueError("Expected a hosted Supabase project origin")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    rpc = "radar_import_historical_sec_facts" if company_facts else "radar_import_historical_sec_filings"
    url = f"https://{project.netloc}/rest/v1/rpc/{rpc}"
    request = Request(url, method="POST", data=json.dumps({"batch": rows}).encode(), headers={
        "apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
    })
    with build_opener(NoRedirect()).open(request, timeout=15) as response:
        return json.loads(response.read(64))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ciks", nargs="+")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--zip", help="Local official SEC submissions archive")
    source.add_argument("--live", action="store_true", help="Fetch one issuer over EDGAR")
    parser.add_argument("--write", action="store_true", help="Write filing metadata to the private archive")
    args = parser.parse_args()
    limit = 1 if args.live else MAX_CIKS
    if len(args.ciks) > limit or any(not re.fullmatch(r"[0-9]{1,10}", cik) for cik in args.ciks):
        parser.error(f"Supply up to {limit} numeric CIKs")
    now = datetime.now(timezone.utc)
    ciks = sorted({cik.zfill(10) for cik in args.ciks})
    archive = ZipFile(args.zip) if args.zip else None
    try:
        for cik in ciks:
            payload = read_submission(cik, archive)
            rows = list(read_partitions(cik, payload, archive, now) if archive
                        else filing_rows(cik, payload, now))
            for offset in range(0, len(rows), MAX_BATCH_ROWS):
                batch = rows[offset:offset + MAX_BATCH_ROWS]
                inserted = store_batch(batch) if args.write else 0
                print(json.dumps({"cik": cik, "eligible": len(batch), "inserted": inserted}))
            if not rows:
                print(json.dumps({"cik": cik, "eligible": 0, "inserted": 0}))
    finally:
        if archive:
            archive.close()


if __name__ == "__main__":
    main()
