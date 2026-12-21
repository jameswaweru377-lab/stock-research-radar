"""Private record of what a published ranking was computed from: never a public or workflow artifact.

Holds licensed price summaries, so it goes only to the private R2 bucket (ewom_publish). The published file
carries its checksum. SEC bulk archives are too large to keep, so their checksums and each company's accession
numbers and acceptance times are kept instead: enough to check an input, not to rebuild the archives.
"""
from datetime import date, timedelta
import gzip
import hashlib
import json
from pathlib import Path

NAME = "ewom-inputs.json.gz"
RECENT_DAYS = 800  # covers the trailing-twelve-month parts and the prior-year comparison


def file_sha256(path):
    with open(path, "rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def filings_in_use(rows, filings, asof):
    day = date.fromisoformat(asof)
    used = {r["accession"] for r in rows if r["usable_from"] <= day and r["end"] >= day - timedelta(days=RECENT_DAYS)}
    return [[a, filings[a]["accepted_at"].isoformat()] for a in sorted(used) if a in filings]


def write(out, payload):
    data = gzip.compress(json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode(), mtime=0)
    path = Path(out) / NAME
    path.write_bytes(data)
    return path, hashlib.sha256(data).hexdigest()
