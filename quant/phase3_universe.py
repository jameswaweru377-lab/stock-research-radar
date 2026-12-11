"""Phase 3, step 1: build the full-market universe and report how much of it we can price.

Reads SEC's bulk submissions archive (every filer), lists Alpaca's active AND inactive (delisted)
US equities, and links them by ticker (active) or by normalised company name (delisted). Nothing is
guessed: a company with no link is counted as unmatched, and the coverage report says how many.

Env: SEC_USER_AGENT ("Your Name your-real-email"), ALPACA_API_KEY, ALPACA_API_SECRET.
Writes universe.json and universe-coverage.json to --out; downloads submissions.zip (about 1.5 GB) once.
"""
import argparse
import json
import os
import re
import shutil
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zipfile

SUBMISSIONS_URL = "https://www.sec.gov/Archives/edgar/daily-index/bulkdata/submissions.zip"
ALPACA_ASSETS = "https://paper-api.alpaca.markets/v2/assets?asset_class=us_equity&status="
REPORT_FORMS = {"10-K", "10-Q", "20-F", "40-F"}
LISTED = {"NYSE", "Nasdaq", "NYSE American", "NYSE Arca", "Cboe", "BATS", "CBOE"}
NOISE = re.compile(r"\b(common stock|ordinary shares?|class [a-z]|inc|incorporated|corp|corporation|co|company|"
                   r"ltd|limited|plc|holdings?|group|the|de|sa|nv|ag|lp|llc|trust|adr|ads|depositary|shares?)\b")


def normalise_name(name):
    text = re.sub(r"[^a-z0-9 ]+", " ", (name or "").lower().replace("&", " and "))
    text = NOISE.sub(" ", text)
    return " ".join(text.split())


def scan_submission(payload):
    """One SEC submissions JSON -> summary row, or None if the issuer never filed a periodic report."""
    recent = payload.get("filings", {}).get("recent", {})
    forms = recent.get("form", [])
    reports = [f for f in forms if f.removesuffix("/A") in REPORT_FORMS]
    if not reports:
        return None
    dates = [d for f, d in zip(forms, recent.get("filingDate", [])) if f.removesuffix("/A") in REPORT_FORMS]
    return {"cik": str(payload.get("cik", "")).zfill(10), "name": payload.get("name"), "sic": payload.get("sic"),
            "tickers": payload.get("tickers") or [], "exchanges": payload.get("exchanges") or [],
            "former_names": [x.get("name") for x in payload.get("formerNames", []) if x.get("name")],
            "periodic_reports": len(reports), "first_report": min(dates) if dates else None,
            "last_report": max(dates) if dates else None}


def match_assets(companies, assets):
    """Link companies to Alpaca assets. Returns (rows, summary). Active: by ticker. Inactive: by unique normalised name."""
    by_ticker = {a["symbol"]: a for a in assets if a.get("status") == "active" and a.get("tradable", True)}
    inactive = {}
    for a in assets:
        if a.get("status") == "inactive":
            inactive.setdefault(normalise_name(a.get("name")), []).append(a)
    names = {}
    for c in companies:
        for n in [c["name"], *c["former_names"]]:
            names.setdefault(normalise_name(n), set()).add(c["cik"])
    rows, summary = [], {"companies": len(companies), "active_by_ticker": 0, "inactive_by_name": 0,
                         "ambiguous_name": 0, "unmatched": 0}
    for c in companies:
        link = next(((t, by_ticker[t]) for t in c["tickers"] if t in by_ticker), None)
        if link:
            summary["active_by_ticker"] += 1
            rows.append({**c, "symbol": link[1]["symbol"], "status": "active", "match": "ticker"})
            continue
        keys = {normalise_name(n) for n in [c["name"], *c["former_names"]] if normalise_name(n)}
        hits = [a for k in keys for a in inactive.get(k, []) if len(names.get(k, ())) == 1]
        distinct = {a["symbol"] for a in hits}
        if len(distinct) == 1:
            summary["inactive_by_name"] += 1
            rows.append({**c, "symbol": hits[0]["symbol"], "status": "inactive", "match": "name"})
        elif distinct:
            summary["ambiguous_name"] += 1
            rows.append({**c, "symbol": None, "status": "ambiguous", "match": "name"})
        else:
            summary["unmatched"] += 1
            rows.append({**c, "symbol": None, "status": "unmatched", "match": None})
    return rows, summary


def download(url, path, agent):
    if os.path.exists(path):
        return path
    part = path + ".part"
    with urlopen(Request(url, headers={"User-Agent": agent}), timeout=300) as response, open(part, "wb") as handle:
        shutil.copyfileobj(response, handle, 1 << 20)
    os.replace(part, path)
    return path


def read_companies(path):
    out = []
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if not re.fullmatch(r"CIK\d{10}\.json", name):
                continue
            row = scan_submission(json.loads(archive.read(name)))
            if row:
                out.append(row)
    return out


def alpaca_assets(headers):
    """Active + inactive US equities. Paper-account keys open paper-api; live keys open api.alpaca.markets."""
    last = None
    for base in (ALPACA_ASSETS, ALPACA_ASSETS.replace("paper-api.", "api.")):
        try:
            assets = []
            for status in ("active", "inactive"):
                with urlopen(Request(base + status, headers=headers), timeout=120) as response:
                    assets += json.loads(response.read())
            return assets
        except HTTPError as error:
            if error.code not in (401, 403):
                raise
            last = error
            print(f"Alpaca assets: {base.split('/')[2]} refused these keys (HTTP {error.code}); trying the other endpoint")
    raise last


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    archive = download(SUBMISSIONS_URL, os.path.join(args.out, "submissions.zip"), agent)
    companies = read_companies(archive)
    assets = alpaca_assets({"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret})
    rows, summary = match_assets(companies, assets)
    listed = [r for r in rows if set(r["exchanges"]) & LISTED]
    summary["alpaca_assets"] = len(assets)
    summary["with_listed_exchange_now"] = len(listed)
    summary["listed_now_matched"] = sum(1 for r in listed if r["symbol"])
    with open(os.path.join(args.out, "universe.json"), "w") as handle:
        json.dump(rows, handle)
    with open(os.path.join(args.out, "universe-coverage.json"), "w") as handle:
        json.dump(summary, handle, indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
