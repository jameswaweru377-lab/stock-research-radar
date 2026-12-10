"""Phase 0 feasibility probes for the Evidence-Weighted Opportunity Model. Run on your own computer.

Reads credentials from environment variables only (never printed, never written to the results):
  ALPACA_API_KEY, ALPACA_API_SECRET   your free Alpaca keys
  SEC_USER_AGENT                      "Your Name your-real-email" (SEC Fair Access requires a real contact)
Probes (all read-only, a few hundred small requests, throttled):
  a) do Alpaca bars exist for ~30 delisted tickers?     -> decides how biased price tests are
  b) how many SEC filers report each accounting tag, by year? -> decides which features are usable
  d) how far back does Alpaca news go for a few symbols? -> decides news history
Writes phase0-results.json to the folder given by --out.
"""
import argparse
from datetime import date
import json
import os
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

# Names of companies that stopped trading after acquisition, failure or restructuring. This list is
# written from memory: a symbol Alpaca does not know is reported as "no bars", not as a failure of the plan.
DELISTED = [
    "TWTR", "SIVB", "FRC", "SBNY", "BBBY", "XLNX", "CTXS", "ATVI", "WORK", "VMW",
    "SGEN", "HZNP", "NLSN", "CERN", "KSU", "ZNGA", "JCP", "LVGO", "TIF", "CELG",
    "RTN", "UTX", "WLTW", "ALXN", "MXIM", "XEC", "ETFC", "FLIR", "INFO", "PBCT",
]
TAGS = [
    "Assets", "Liabilities", "GrossProfit", "CostOfRevenue", "CostOfGoodsAndServicesSold",
    "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet",
    "OperatingIncomeLoss", "NetIncomeLoss", "InterestExpense",
    "NetCashProvidedByUsedInOperatingActivities",
]
INSTANT = {"Assets", "Liabilities"}
NEWS_SYMBOLS = ["AAPL", "TSLA", "SIVB"]
NEWS_YEARS = [2015, 2018, 2021]


def get_json(url, headers, retries=4, pause=0.25, opener=urlopen):
    for attempt in range(retries):
        time.sleep(pause)
        try:
            with opener(Request(url, headers=headers), timeout=30) as response:
                return json.loads(response.read())
        except HTTPError as error:
            if error.code in (429, 500, 502, 503) and attempt < retries - 1:
                time.sleep(2 ** attempt)
                continue
            return {"_error": f"HTTP {error.code}"}
        except (OSError, ValueError) as error:
            if attempt == retries - 1:
                return {"_error": type(error).__name__}
    return {"_error": "unreachable"}


def probe_delisted(headers, symbols, fetch=get_json):
    out = {}
    for symbol in symbols:
        params = urlencode({"symbols": symbol, "timeframe": "1Day", "start": "2016-01-04",
                            "end": "2024-12-31", "limit": 10000, "adjustment": "split", "feed": "sip"})
        data = fetch(f"https://data.alpaca.markets/v2/stocks/bars?{params}", headers)
        bars = (data.get("bars") or {}).get(symbol) or []
        out[symbol] = {"bars": len(bars), "first": bars[0]["t"][:10] if bars else None,
                       "last": bars[-1]["t"][:10] if bars else None, "error": data.get("_error")}
    have = sum(1 for v in out.values() if v["bars"] > 0)
    return {"share_with_bars": have / len(symbols), "tested": len(symbols), "detail": out}


def probe_concepts(sec_headers, years, tags=TAGS, fetch=get_json):
    out = {}
    for tag in tags:
        out[tag] = {}
        for year in years:
            period = f"CY{year}Q4I" if tag in INSTANT else f"CY{year}"
            data = fetch(f"https://data.sec.gov/api/xbrl/frames/us-gaap/{tag}/USD/{period}.json", sec_headers)
            out[tag][str(year)] = None if "_error" in data else len({row["cik"] for row in data.get("data", [])})
    return out


def probe_news(headers, fetch=get_json):
    out = {}
    for symbol in NEWS_SYMBOLS:
        out[symbol] = {}
        for year in NEWS_YEARS:
            params = urlencode({"symbols": symbol, "start": f"{year}-03-01T00:00:00Z",
                                "end": f"{year}-03-31T00:00:00Z", "limit": 50})
            data = fetch(f"https://data.alpaca.markets/v1beta1/news?{params}", headers)
            out[symbol][str(year)] = None if "_error" in data else len(data.get("news", []))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True, help="folder for phase0-results.json")
    parser.add_argument("--first-year", type=int, default=2010)
    args = parser.parse_args()
    key, secret, agent = (os.environ.get(n, "") for n in ("ALPACA_API_KEY", "ALPACA_API_SECRET", "SEC_USER_AGENT"))
    if not (key and secret):
        parser.error("Set ALPACA_API_KEY and ALPACA_API_SECRET in the environment")
    if not agent or "@" not in agent or "example.org" in agent or "example.com" in agent:
        parser.error('Set SEC_USER_AGENT to "Your Name your-real-email" (a placeholder is not accepted)')
    alpaca = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}
    result = {"run_on": date.today().isoformat(),
              "delisted_prices": probe_delisted(alpaca, DELISTED),
              "news_depth": probe_news(alpaca),
              "sec_concept_filers": probe_concepts({"User-Agent": agent}, range(args.first_year, date.today().year))}
    os.makedirs(args.out, exist_ok=True)
    path = os.path.join(args.out, "phase0-results.json")
    with open(path, "w") as handle:
        json.dump(result, handle, indent=1)
    d = result["delisted_prices"]
    print(f"Delisted names with price bars: {d['share_with_bars']:.0%} of {d['tested']} (gate: at least 90%)")
    print(f"Results written to {path}")


if __name__ == "__main__":
    main()
