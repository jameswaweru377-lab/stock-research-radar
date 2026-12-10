"""EWOM live scores and forward check (runs monthly online).

Uses the score exactly as pre-registered and tested in docs/EWOM_FULL_MARKET_TEST_PREREGISTRATION.md
(PASS on 2022-2025), with frozen code: quant/phase3_test.py. Nothing is re-fitted.

1. Scores every eligible US stock at the latest completed month-end (the live "Quality rank").
2. Forward check: recomputes, point in time, the score at every month-end from Dec 2025 (after the test's
   last month) and measures the next month's returns. These months were never used to design the score.
   A second, narrower variant (profitability + low share issuance), suggested by the test's own numbers,
   is tracked side by side; it is NOT used on the site unless it proves itself on these forward months.

Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes ewom-latest.json to --out.
"""
import argparse
from datetime import date, datetime, timedelta, timezone
import json
from multiprocessing import Pool
import os
import re
import subprocess
import time

from . import phase3_test as p3
from .ewom import mean, spearman
from .industry import industry_of, momentum_12_1, parse_monthly_returns, parse_sic_definitions, read_zip_member
from .phase3_universe import SUBMISSIONS_URL, alpaca_assets, download, match_assets, read_companies

FORWARD_FIRST = "2025-12"
# Funds and trusts that hold crypto, commodities or other securities file SEC reports too, but their
# "profit" and "share growth" say nothing about a business. They are left out of the ranking.
FUND_SIC = {"6221", "6722", "6726"}
FUND_NAME = re.compile(r"\b(ETF|ETN|ETP|fund|bitcoin|ethereum|ether|crypto|solana|xrp)\b", re.I)


def is_fund(row):
    return str(row.get("sic") or "") in FUND_SIC or bool(FUND_NAME.search(row.get("name") or ""))
FOCUSED = ("gross_profitability", "operating_profitability", "share_growth")
SIGNAL_LABELS = {"gross_profitability": "Gross profit vs assets", "operating_profitability": "Operating profit vs assets",
                 "accruals": "Profit backed by cash (low accruals)", "asset_growth": "Slow asset growth",
                 "share_growth": "Few new shares issued", "interest_burden": "Low interest burden",
                 "industry_momentum": "Industry trend (12 months)"}


def last_complete_month(today):
    first = today.replace(day=1) - timedelta(days=1)
    return f"{first.year:04d}-{first.month:02d}"


def percentiles(values):
    ranks = p3.cross_rank(values)
    return {k: None if v is None else round(100 * v) for k, v in ranks.items()}


def focused_score(signed):
    vals = [signed[k] for k in FOCUSED if k in signed]
    return mean(vals) if len(vals) >= 2 else None


def forward_check(months, scored, last):
    out = []
    for m in months:
        if p3.next_month(m) > last:
            continue
        rows = {s: v for s, v in (scored.get(m) or {}).items() if v[3] is not None}
        if len(rows) < p3.MIN_STOCKS:
            continue
        syms = sorted(rows)
        ret = [rows[s][3] for s in syms]
        order = sorted(syms, key=lambda s: rows[s][0])
        k = max(1, len(order) // 10)
        foc = [(focused_score(rows[s][1]), rows[s][3]) for s in syms]
        foc = [x for x in foc if x[0] is not None]
        out.append({"month": m, "stocks": len(syms), "ic": spearman([rows[s][0] for s in syms], ret),
                    "ic_focused": spearman([a for a, _ in foc], [b for _, b in foc]) if len(foc) >= p3.MIN_STOCKS else None,
                    "top_minus_bottom": mean([rows[s][3] for s in order[-k:]]) - mean([rows[s][3] for s in order[:k]])})
    def summary(key):
        xs = [r[key] for r in out if r[key] is not None]
        st = p3.stat(xs) if len(xs) >= 3 else {"n": len(xs), "mean": mean(xs) if xs else None, "t": None}
        st["right_direction"] = sum(x > 0 for x in xs)
        return st
    return {"months": out, "score": summary("ic"), "focused": summary("ic_focused"), "spread": summary("top_minus_bottom")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    os.makedirs(args.cache, exist_ok=True)
    os.makedirs(args.out, exist_ok=True)
    started = time.time()
    alpaca, sec = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}, {"User-Agent": agent}

    sub_path = download(SUBMISSIONS_URL, os.path.join(args.cache, "submissions.zip"), agent)
    facts_path = p3.fetch_file(p3.FACTS_URL, os.path.join(args.cache, "companyfacts.zip"), sec)
    sic_zip = p3.fetch_file(p3.FRENCH + "Siccodes49.zip", os.path.join(args.cache, "Siccodes49.zip"), {"User-Agent": "Mozilla/5.0"})
    ret_zip = p3.fetch_file(p3.FRENCH + "49_Industry_Portfolios_CSV.zip", os.path.join(args.cache, "49_Industry_Portfolios_CSV.zip"), {"User-Agent": "Mozilla/5.0"})
    table = parse_sic_definitions(read_zip_member(sic_zip, (".txt",)))
    names, french = parse_monthly_returns(read_zip_member(ret_zip, (".csv",)))
    rows, coverage = match_assets(read_companies(sub_path), alpaca_assets(alpaca))
    linked = [r for r in rows if r["symbol"]]
    industry = {r["cik"]: industry_of(r["sic"], table) for r in linked}
    linked = [r for r in linked if industry[r["cik"]] and not is_fund(r)]

    last = last_complete_month(date.today())
    months = p3.month_list(FORWARD_FIRST, last)
    y, m = map(int, FORWARD_FIRST.split("-"))
    p3.PRICE_START = (date(y, m, 1) - timedelta(days=45)).isoformat()  # 20 trading days before the first month-end
    p3.PRICE_END = (date.today() - timedelta(days=1)).isoformat()  # free SIP data refuses the latest 15 minutes (HTTP 403)
    end_caps = {r["symbol"]: (date.fromisoformat(r["last_report"]) + timedelta(days=365)).isoformat()
                for r in linked if r["status"] == "inactive" and r["last_report"]}
    prices, requests = p3.load_prices(sorted({r["symbol"] for r in linked}), alpaca, end_caps)

    month_end_day = {}
    for mm in months:
        days = [p[mm][0] for p in list(prices.values())[:400] if mm in p]
        month_end_day[mm] = max(days) if days else f"{mm}-28"
    priced = [r for r in linked if r["symbol"] in prices]
    jobs = [(r["cik"], [month_end_day[mm] for mm in months]) for r in priced]
    fundamentals = {}
    with Pool(args.workers, initializer=p3._init, initargs=(sub_path, facts_path)) as pool:
        for cik, out in pool.imap_unordered(p3._company, jobs, chunksize=8):
            if out:
                fundamentals[cik] = out
    by_symbol = {}
    for r in priced:
        if r["cik"] in fundamentals and (r["symbol"] not in by_symbol or (r["last_report"] or "") > (by_symbol[r["symbol"]]["last_report"] or "")):
            by_symbol[r["symbol"]] = r

    scored = {}
    for mm in months:
        nxt, day = p3.next_month(mm), month_end_day[mm]
        momentum = momentum_12_1(names, french, date.fromisoformat(day))
        stocks = {}
        for symbol, r in by_symbol.items():
            p = prices[symbol]
            now, later = p.get(mm), p.get(nxt)
            feats = fundamentals[r["cik"]].get(day)
            if not now or not feats or now[0] < day[:8] + "20" or now[1] < p3.MIN_PRICE or now[2] < p3.MIN_DOLLARS:
                continue
            ret = None if nxt > last else (later[1] if later else now[1]) / now[1] - 1
            stocks[symbol] = {"industry": industry[r["cik"]][1], "features": feats, "ret": ret}
        scored[mm] = p3.score_month(stocks, momentum)

    current = scored.get(last) or {}
    score_pct = percentiles({s: v[0] for s, v in current.items()})
    focused_pct = percentiles({s: focused_score(v[1]) for s, v in current.items()})
    rows_out = {}
    for s, v in current.items():
        r = by_symbol[s]
        rows_out[s] = {"score": score_pct[s], "focused": focused_pct.get(s), "industry": industry[r["cik"]][2],
                       "signals": {k: round(x, 2) for k, x in v[1].items()}}
    try:
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip() or None
    except OSError:
        commit = None
    report = {"version": 1, "asof": month_end_day.get(last), "month": last,
              "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "code": commit,
              "stocks": len(rows_out), "tier": "Supported by our data",
              "test": {"period": "2022-2025", "ic": 0.035, "t": 3.14, "preregistration": "docs/EWOM_FULL_MARKET_TEST_PREREGISTRATION.md"},
              "signalLabels": SIGNAL_LABELS, "forward": forward_check(months, scored, last),
              "coverage": {**coverage, "linked_with_industry": len(linked), "priced": len(priced), "with_features": len(fundamentals), "price_requests": requests},
              "minutes": round((time.time() - started) / 60, 1), "rows": rows_out}
    with open(os.path.join(args.out, "ewom-latest.json"), "w") as handle:
        json.dump(report, handle, separators=(",", ":"))
    fwd = report["forward"]
    print("SUMMARY_JSON " + json.dumps({k: report[k] for k in ("asof", "month", "stocks", "minutes", "coverage")} | {"forward": {k: fwd[k] for k in ("score", "focused", "spread")}, "forward_months": fwd["months"]}))


if __name__ == "__main__":
    main()
