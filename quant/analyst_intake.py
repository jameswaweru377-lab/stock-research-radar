"""Import a normalized forecast export after confirming the provider's retention rights."""
import argparse
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, build_opener

from .historical_sec import NoRedirect

MAX_BYTES = 150_000
FIELDS = {
    "source_record_id", "source_url", "cik", "ticker", "exchange", "analyst", "firm",
    "published_at", "target", "prior_target", "currency", "action", "horizon_days",
}
REQUIRED = {"source_record_id", "source_url", "cik", "ticker", "analyst", "firm", "published_at"}


def validate(data):
    if not isinstance(data, dict) or set(data) != {"source", "forecasts"}:
        raise ValueError("Expected source and forecasts")
    source, rows = data["source"], data["forecasts"]
    if not isinstance(source, str) or not re.fullmatch(r"[a-z0-9-]{1,80}", source):
        raise ValueError("Invalid source identifier")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 200:
        raise ValueError("Expected 1 to 200 forecasts")
    for row in rows:
        if not isinstance(row, dict) or not REQUIRED <= row.keys() <= FIELDS:
            raise ValueError("Invalid normalized forecast fields")
    return source, rows


def write_export(source, rows):
    origin = urlsplit(os.environ["SUPABASE_URL"])
    if (origin.scheme != "https" or not re.fullmatch(r"[a-z0-9]+\.supabase\.co", origin.netloc)
            or origin.path not in ("", "/") or origin.query or origin.fragment):
        raise ValueError("Expected a hosted Supabase project origin")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    request = Request(
        f"https://{origin.netloc}/rest/v1/rpc/radar_import_licensed_analyst_forecasts",
        method="POST", data=json.dumps({"p_source": source, "p_rows": rows}, allow_nan=False).encode(),
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with build_opener(NoRedirect()).open(request, timeout=15) as response:
        return json.loads(response.read(64))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    with args.export.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        parser.error("Input exceeds 150 KB")
    source, rows = validate(json.loads(raw))
    result = {"input_rows": len(rows), "inserted": write_export(source, rows) if args.write else 0}
    print(json.dumps(result))


if __name__ == "__main__":
    main()
