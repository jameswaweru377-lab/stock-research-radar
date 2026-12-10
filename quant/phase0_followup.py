"""Phase 0 follow-up probes. Same environment variables as quant.phase0_probe.

  a) which SEC tag replaced InterestExpense in 2024-2025 (filer counts per candidate tag)
  b) why Alpaca news looked empty (raw response shape, several windows, with and without a symbol)
  c) what the last price bars of failed companies look like (does the collapse show up?)
Writes phase0-followup.json to --out. Credentials are never printed or saved.
"""
import argparse
import json
import os
from urllib.parse import urlencode

from .phase0_probe import get_json

INTEREST_CANDIDATES = [
    "InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense",
    "InterestIncomeExpenseNet", "InterestIncomeExpenseNonoperatingNet", "InterestExpenseLongTermDebt",
    "InterestPaidNet", "InterestExpenseRelatedParty", "InterestExpenseOther",
]
FAILED = {"SIVB": "2023-03-01", "FRC": "2023-04-01", "BBBY": "2023-04-01", "JCP": "2020-04-01", "TWTR": "2022-10-01"}


def interest_tags(sec_headers, years=(2019, 2022, 2024), fetch=get_json):
    out = {}
    for tag in INTEREST_CANDIDATES:
        out[tag] = {}
        for year in years:
            data = fetch(f"https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/USD/CY{year}.json", sec_headers)
            out[tag][str(year)] = None if "_error" in data else len({row["cik"] for row in data.get("data", [])})
    return out


def news_diagnostic(headers, fetch=get_json):
    out = {}
    windows = [("2015-03-01", "2015-03-31"), ("2021-03-01", "2021-03-31"), ("2024-11-01", "2024-11-30")]
    for symbols in ("AAPL", None):
        for start, end in windows:
            query = {"start": f"{start}T00:00:00Z", "end": f"{end}T00:00:00Z", "limit": 10}
            if symbols:
                query["symbols"] = symbols
            data = fetch(f"https://data.alpaca.markets/v1beta1/news?{urlencode(query)}", headers)
            out[f"{symbols or 'all'} {start}"] = {
                "error": data.get("_error"), "keys": sorted(data)[:6], "articles": len(data.get("news", [])),
                "oldest": min((a.get("created_at", "") for a in data.get("news", [])), default=None)}
    return out


def failed_endings(headers, fetch=get_json):
    out = {}
    for symbol, around in FAILED.items():
        params = urlencode({"symbols": symbol, "timeframe": "1Day", "start": "2016-01-04", "end": "2024-12-31",
                            "limit": 10000, "adjustment": "split", "feed": "sip"})
        bars = (fetch(f"https://data.alpaca.markets/v2/stocks/bars?{params}", headers).get("bars") or {}).get(symbol) or []
        if not bars:
            out[symbol] = None
            continue
        peak = max(b["c"] for b in bars[-260:])
        out[symbol] = {"last_date": bars[-1]["t"][:10], "last_close": bars[-1]["c"],
                       "peak_close_final_year": peak, "last_vs_peak": bars[-1]["c"] / peak if peak else None,
                       "last_five_closes": [b["c"] for b in bars[-5:]]}
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    key, secret, agent = (os.environ.get(n, "") for n in ("ALPACA_API_KEY", "ALPACA_API_SECRET", "SEC_USER_AGENT"))
    if not (key and secret) or "@" not in agent:
        parser.error("Set ALPACA_API_KEY, ALPACA_API_SECRET and SEC_USER_AGENT first")
    alpaca = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}
    result = {"interest_tags": interest_tags({"User-Agent": agent}),
              "news_diagnostic": news_diagnostic(alpaca), "failed_endings": failed_endings(alpaca)}
    os.makedirs(args.out, exist_ok=True)
    path = os.path.join(args.out, "phase0-followup.json")
    with open(path, "w") as handle:
        json.dump(result, handle, indent=1)
    print(f"Written to {path}")


if __name__ == "__main__":
    main()
