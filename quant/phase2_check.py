"""Phase 2 check: put the 20 hand-checked companies into Fama-French 49 industries and show industry momentum.

Downloads French's SIC definitions and monthly 49-industry returns (public, free), reads each company's SIC
code from SEC, and writes phase2-check.json. Env: SEC_USER_AGENT ("Your Name your-real-email").
Note: SEC's SIC code is the company's current one; a company that changed industry would be misfiled
for older dates. The real run must use the SIC in force at each date before this feeds any model.
"""
import argparse
from datetime import date
import json
import os
from urllib.request import Request, urlopen

from .industry import industry_of, momentum_12_1, parse_monthly_returns, parse_sic_definitions, read_zip_member
from .phase1_check import SUCCESSOR_PINS, TICKERS, fetch

BASE = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/"
FILES = ("Siccodes49.zip", "49_Industry_Portfolios_CSV.zip")


def download(name, folder):
    path = os.path.join(folder, name)
    if not os.path.exists(path):
        with urlopen(Request(BASE + name, headers={"User-Agent": "Mozilla/5.0"}), timeout=120) as response:
            data = response.read()
        with open(path, "wb") as handle:
            handle.write(data)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    agent = os.environ.get("SEC_USER_AGENT", "")
    if "@" not in agent:
        parser.error("Set SEC_USER_AGENT first")
    sic_zip, ret_zip = (download(n, args.out) for n in FILES)
    table = parse_sic_definitions(read_zip_member(sic_zip, (".txt",)))
    names, data = parse_monthly_returns(read_zip_member(ret_zip, (".csv",)))
    print(f"{len(table)} SIC ranges, {len(names)} industries, months {min(data)}-{max(data)}")
    tickers = fetch("https://www.sec.gov/files/company_tickers.json", agent)
    cik_of = {row["ticker"]: str(row["cik_str"]).zfill(10) for row in tickers.values()}
    asof = date.fromisoformat("2023-06-14")
    momentum = momentum_12_1(names, data, asof)
    result = {"asof": asof.isoformat(), "companies": {}}
    for ticker in TICKERS:
        cik = SUCCESSOR_PINS.get(ticker) or cik_of.get(ticker)
        try:
            sub = fetch(f"https://data.sec.gov/submissions/CIK{cik}.json", agent)
        except Exception as error:
            result["companies"][ticker] = f"failed: {type(error).__name__}"
            continue
        found = industry_of(sub.get("sic"), table)
        label = found[1] if found else None
        result["companies"][ticker] = {"sic": sub.get("sic"), "sic_description": sub.get("sicDescription"),
                                       "industry": found[2] if found else None,
                                       "industry_momentum_12_1": momentum.get(label) if label else None}
        print(ticker.ljust(5), str(sub.get("sic")).ljust(5), (found[2] if found else "UNMAPPED").ljust(28),
              "" if label is None or momentum.get(label) is None else f"{momentum[label]:+.1%}")
    with open(os.path.join(args.out, "phase2-check.json"), "w") as handle:
        json.dump(result, handle, indent=1)


if __name__ == "__main__":
    main()
