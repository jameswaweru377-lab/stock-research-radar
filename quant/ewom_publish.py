"""Publish a Ranked file and record when it actually became visible.

Order matters: the immutable version first, then the replaceable pointers, then a read-back of latest.json,
and only then the receipt. Any failure leaves no receipt, so the site shows "Publication time not recorded".
The concurrency group of ewom-monthly.yml serializes writers (R2's REST API has no atomic create-only write).
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

from .ewom_inputs import NAME


def _call(account, token, key, data=None, *, fetch):
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets/radar-market-listings/objects/{quote(key, safe='')}"
    headers = {"Authorization": f"Bearer {token}"}
    if data is None:
        try:
            with fetch(Request(url, headers=headers, method="GET"), timeout=60) as response:
                return response.read()
        except HTTPError as error:
            if error.code == 404:
                return None
            raise
    with fetch(Request(url, data=data, headers={**headers, "Content-Type": "application/json"}, method="PUT"),
               timeout=120) as response:
        if json.load(response).get("success") is not True:
            raise ValueError("R2 write was not acknowledged: " + key)


def publish(path, account, token, *, fetch=urlopen, now=lambda: datetime.now(timezone.utc)):
    if not re.fullmatch(r"[a-f0-9]{32}", account) or not token:
        raise ValueError("publication requires configured account and token")
    data = Path(path).read_bytes()
    report = json.loads(data)
    asof, month = report["asof"], report["month"]
    digest = hashlib.sha256(data).hexdigest()
    version = f"ewom/versions/{asof}/{digest}.json"
    inputs_digest, inputs_key = report.get("inputsSha256"), None
    if inputs_digest:  # the private inputs record beside the report; stored before anything becomes visible
        inputs = Path(path).with_name(NAME).read_bytes()
        if hashlib.sha256(inputs).hexdigest() != inputs_digest:
            raise ValueError("inputs record does not match the report's checksum")
        inputs_key = f"ewom/inputs/{inputs_digest}.json.gz"
        if _call(account, token, inputs_key, fetch=fetch) is None:
            _call(account, token, inputs_key, inputs, fetch=fetch)
    saved = _call(account, token, version, fetch=fetch)
    if saved is None:
        _call(account, token, version, data, fetch=fetch)
    elif saved != data:
        raise ValueError("version key already holds different bytes; refusing replacement")
    _call(account, token, f"ewom/history/{month}.json", data, fetch=fetch)
    _call(account, token, "ewom/latest.json", data, fetch=fetch)
    if _call(account, token, "ewom/latest.json", fetch=fetch) != data:
        raise ValueError("latest.json did not read back; publication is not verified")
    receipt_key = f"ewom/published/{digest}.json"
    existing = _call(account, token, receipt_key, fetch=fetch)
    if existing is not None:
        return json.loads(existing)
    receipt = {"schema": 1, "sha256": digest, "asof": asof, "month": month, "generatedAt": report.get("generatedAt"),
               "code": report.get("code"), "publishedAt": now().isoformat(), "versionKey": version, "inputsKey": inputs_key}
    _call(account, token, receipt_key, json.dumps(receipt, separators=(",", ":")).encode(), fetch=fetch)
    return receipt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    receipt = publish(args.report, os.environ.get("CLOUDFLARE_ACCOUNT_ID", ""), os.environ.get("CLOUDFLARE_API_TOKEN", ""))
    print("EWOM_PUBLISHED " + json.dumps(receipt))
