"""Phase 1 hand-check: print point-in-time features beside the filings they came from.

Pulls about 20 large companies straight from SEC's API (no bulk download). For each company and
date it prints the features and the raw inputs with their accession numbers, so you can open the
filing on sec.gov and confirm the numbers. Env: SEC_USER_AGENT ("Your Name your-real-email").
Writes phase1-check.json (and prints a short table) to --out.
"""
import argparse
from datetime import date
import json
import os
import time
from urllib.request import Request, urlopen

from .point_in_time import Panel, diagnose, fact_rows, filings_from_submissions

# SEC maps these tickers to a new holding-company CIK with almost no history; pin the long-lived filer.
SUCCESSOR_PINS = {"XOM": "0000034088"}
TICKERS = ["AAPL", "MSFT", "JPM", "XOM", "KO", "PG", "JNJ", "WMT", "HD", "NKE",
           "F", "GE", "INTC", "CSCO", "PEP", "T", "VZ", "MCD", "COST", "CAT"]
DATES = ["2019-06-14", "2021-06-14", "2023-06-14"]


def fetch(url, agent):
    time.sleep(0.2)
    with urlopen(Request(url, headers={"User-Agent": agent}), timeout=60) as response:
        return json.loads(response.read())


def build_panel(cik, agent, get=fetch, with_diagnosis=False):
    submissions = get(f"https://data.sec.gov/submissions/CIK{cik}.json", agent)
    filings = filings_from_submissions(cik, submissions, lambda name: get(f"https://data.sec.gov/submissions/{name}", agent))
    payload = get(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json", agent)
    panel = Panel(fact_rows(cik, payload, filings))
    return (panel, diagnose(cik, payload, filings)) if with_diagnosis else panel


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    agent = os.environ.get("SEC_USER_AGENT", "")
    if "@" not in agent:
        parser.error("Set SEC_USER_AGENT first")
    tickers = fetch("https://www.sec.gov/files/company_tickers.json", agent)
    cik_of = {row["ticker"]: str(row["cik_str"]).zfill(10) for row in tickers.values()}
    result = {}
    for ticker in TICKERS:
        cik = SUCCESSOR_PINS.get(ticker) or cik_of.get(ticker)
        if cik is None:
            result[ticker] = "ticker not found"
            continue
        try:
            panel, why = build_panel(cik, agent, with_diagnosis=True)
        except Exception as error:  # report and carry on; one bad company must not stop the run
            result[ticker] = f"failed: {type(error).__name__}"
            continue
        result[ticker] = {"cik": cik, "diagnosis": why, "dates": {d: {"features": panel.features(date.fromisoformat(d)),
                                                    "inputs": panel.inputs(date.fromisoformat(d))} for d in DATES}}
        f = result[ticker]["dates"][DATES[-1]]["features"]
        print(ticker, {k: (None if v is None else round(v, 3)) for k, v in f.items() if k != "asof"})
    os.makedirs(args.out, exist_ok=True)
    path = os.path.join(args.out, "phase1-check.json")
    with open(path, "w") as handle:
        json.dump(result, handle, indent=1)
    print(f"Written to {path}")


if __name__ == "__main__":
    main()
