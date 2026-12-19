"""Four scheduled tests pre-registered on 18 Dec 2026 (rules in the docs named in quant/events.py).

  python -m quant.phase8_events --test insider|drift|highs|calm --cache cache --out research-output

Rebuilds the Ranked v2 universe point in time with the trading-costs test's code (quant/phase5_costs.prepare),
adds daily prices where a test needs them, and writes phase8-<test>.json. Env: SEC_USER_AGENT,
ALPACA_API_KEY, ALPACA_API_SECRET. Read-only downloads; deploys nothing.
"""
import argparse
from bisect import bisect_right
from datetime import date
import json
import os
import time
from urllib.error import HTTPError

from . import events as ev
from . import phase3_test as p3
from . import phase4_test as p4
from . import phase5_costs as p5
from .earnings_exit import reaction_day
from .ewom import mean
from .phase6_earnings_exit import company_events

# SEC moved newer quarters (2026 Q2 on) to a second folder; each quarter is tried in both, old folder first.
INSIDER_URLS = ("https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/{}q{}_form345.zip",
                "https://www.sec.gov/files/datastandardsinnovation/data/insider-transactions-data-sets/{}q{}_form345.zip")
DOCS = {"insider": "docs/INSIDER_CLUSTER_BUYS_PREREGISTRATION.md", "drift": "docs/POST_EARNINGS_DRIFT_PREREGISTRATION.md",
        "highs": "docs/NEW_52_WEEK_HIGHS_PREREGISTRATION.md", "calm": "docs/RANKED_CALM_VS_STRESSED_PREREGISTRATION.md"}
BIG = 2e9


def load_panel(symbols, alpaca):
    """SPY's trading days, and closes and dollar volume on those days for each symbol (adjusted for splits and dividends)."""
    p3.ADJUSTMENT = "all"
    counter = {"requests": 0, "rejected": []}
    spy = p3.fetch_bars(["SPY"], alpaca, counter).get("SPY") or []
    days = [b["t"][:10] for b in spy]
    closes, dvs = {"SPY": ev.panel_series(spy, days)[0]}, {}
    symbols = sorted(s for s in symbols if p3.SYMBOL.fullmatch(s) and s != "SPY")
    for i in range(0, len(symbols), 100):
        for s, bars in p3.fetch_bars(symbols[i:i + 100], alpaca, counter).items():
            closes[s], dvs[s] = ev.panel_series(bars, days)
        if i % 2000 == 0:
            print(json.dumps({"progress": "daily", "done": min(i + 100, len(symbols)), "of": len(symbols)}), flush=True)
    return days, closes, dvs


def cap_lookup(ctx):
    """cap(symbol, day): market value at the latest month-end before the day's month."""
    raw, fundamentals, by_symbol, ends = ctx["raw"], ctx["fundamentals"], ctx["by_symbol"], ctx["month_end_day"]

    def at(symbol, month):
        r, cik = raw.get(symbol, {}).get(month), by_symbol[symbol]["cik"] if symbol in by_symbol else None
        v = (fundamentals.get(cik) or {}).get(ends.get(month)) if cik else None
        return r[1] * v["shares"] if r and v and v.get("shares") else None

    memo = {}

    def cap(symbol, day):
        key = (symbol, day[:7])
        if key not in memo:
            m = p4.prev_month(day[:7])
            # shortcut: falls back one more month while the newest month-end is outside prepare()'s range; a one-month-old value barely moves a $2B line.
            got = at(symbol, m)
            memo[key] = got if got is not None else at(symbol, p4.prev_month(m))
        return memo[key]
    return cap


def run_highs(ctx, days, closes, dvs, cap):
    big = lambda s, i: s != "SPY" and (cap(s, days[i]) or 0) >= BIG
    bench, events = {}, []
    for s, c in closes.items():
        if s == "SPY":
            continue
        for i in ev.high_signals(c):
            e = i + 1  # bought at the next day's close
            if e >= len(days) or not big(s, i):
                continue
            r = ev.forward_return(c, e, 20)
            if r is None:
                continue
            if e not in bench:
                bench[e] = ev.universe_forward(closes, big, e, 20)
            if bench[e] is not None:
                events.append({"day": days[i], "symbol": s, "excess": ev.excess(r, bench[e], dvs[s][e])})
    return events


def run_drift(ctx, days, closes, dvs, cap):
    ciks = {}
    for s, r in ctx["by_symbol"].items():
        if s in closes:
            ciks.setdefault(r["cik"], []).append(s)
    found = company_events(ctx["sub_path"], list(ciks))
    events, seen, pos = [], set(), {d: i for i, d in enumerate(days)}
    for cik, filings in found.items():
        for filing_date, accepted in filings:
            rd = reaction_day(days, filing_date, accepted)
            if not rd:
                continue
            i = pos[rd]
            # The company's most-traded listed symbol that day.
            s = max(ciks[cik], key=lambda x: dvs[x][i] or 0)
            c = closes[s]
            prev = next((c[k] for k in range(i - 1, max(-1, i - 6), -1) if c[k]), None)
            if (s, rd) in seen or not c[i] or not prev or (cap(s, rd) or 0) < BIG:
                continue
            seen.add((s, rd))
            reaction = c[i] / prev - 1
            if reaction < 0.10:
                continue
            r, spy = ev.forward_return(c, i, 20), ev.forward_return(closes["SPY"], i, 20)
            if r is not None and spy is not None:
                events.append({"day": rd, "symbol": s, "reaction": reaction, "excess": ev.excess(r, spy, dvs[s][i])})
    return events


def fetch_quarter(y, q, path, agent, fetch=None):
    """One quarter's zip from whichever SEC folder has it; raises the last 403/404 if neither does."""
    fetch = fetch or p3.fetch_file
    for n, url in enumerate(INSIDER_URLS):
        try:
            return fetch(url.format(y, q), path, {"User-Agent": agent})
        except HTTPError as error:
            if error.code not in (403, 404) or n == len(INSIDER_URLS) - 1:
                raise
    raise AssertionError("unreachable")


def insider_quarters(cache, agent):
    """Every posted quarter from 2016 Q1; stops at the first quarter not posted yet."""
    paths, y, q, today = [], 2016, 1, date.today()
    current = today.year * 4 + (today.month - 1) // 3
    while y * 4 + q - 1 <= current:
        path = os.path.join(cache, f"insider-{y}q{q}.zip")
        try:
            paths.append(fetch_quarter(y, q, path, agent))
        except HTTPError as error:
            if error.code in (403, 404) and current - (y * 4 + q - 1) <= 1:
                break  # the newest quarter is posted a few weeks after it ends
            raise
        time.sleep(0.2)
        y, q = (y + 1, 1) if q == 4 else (y, q + 1)
    return paths


def run_insider(ctx, days, closes, dvs, cache):
    purchases = {}
    for path in insider_quarters(cache, os.environ["SEC_USER_AGENT"]):
        for cik, rows in ev.insider_purchases(path).items():
            purchases.setdefault(cik, []).extend(rows)
    ciks = {}
    for s, r in ctx["by_symbol"].items():
        if s in closes:
            ciks.setdefault(int(r["cik"]), []).append(s)
    ok = lambda s, i: s != "SPY" and (closes[s][i] or 0) >= 2 and (dvs[s][i] or 0) >= 1e6
    bench, events = {}, []
    for cik, rows in purchases.items():
        if cik not in ciks:
            continue
        for f in ev.insider_signals(rows):
            e = bisect_right(days, f.isoformat())  # first trading day after the filing date: bought at its close
            if e >= len(days):
                continue
            s = max(ciks[cik], key=lambda x: dvs[x][e] or 0)
            if not ok(s, e):
                continue
            r = ev.forward_return(closes[s], e, 60)
            if r is None:
                continue
            if e not in bench:
                bench[e] = ev.universe_forward(closes, ok, e, 60)
            if bench[e] is not None:
                events.append({"day": f.isoformat(), "symbol": s, "excess": ev.excess(r, bench[e], dvs[s][e])})
    return events, len(purchases)


def run_calm(ctx):
    counter = {"requests": 0, "rejected": []}
    p3.ADJUSTMENT = "all"
    spy = p3.fetch_bars(["SPY"], ctx["alpaca"], counter).get("SPY") or []
    days, close = [b["t"][:10] for b in spy], [b["c"] for b in spy]
    vol, gap = {}, {}
    for m in ctx["months"]:
        i = bisect_right(days, ctx["month_end_day"][m]) - 1
        vol[m] = ev.realised_vol(close, i) if i >= 0 else None
        d = ctx["data"][m]
        if len(d["order"]) >= p3.MIN_STOCKS and d["universe"] is not None:
            top = d["order"][:max(1, len(d["order"]) // 10)]
            gap[m] = mean([d["ret"][s] for s in top]) - d["universe"]
    return ev.calm_report(ctx["months"], gap, vol, p5.PERIODS)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test", required=True, choices=sorted(DOCS))
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    ctx = p5.prepare(args, parser)
    report = {"preregistration": DOCS[args.test], "run_date": date.today().isoformat()}
    if args.test == "calm":
        report.update(run_calm(ctx))
    else:
        if args.test == "insider":
            days, closes, dvs = load_panel(ctx["by_symbol"], ctx["alpaca"])
            found, report["companies_with_purchases"] = run_insider(ctx, days, closes, dvs, args.cache)
        else:
            cap = cap_lookup(ctx)
            ever_big = [s for s in ctx["by_symbol"] if any((cap(s, m + "-15") or 0) >= BIG for m in ctx["months"])]
            days, closes, dvs = load_panel(ever_big, ctx["alpaca"])
            found = (run_highs if args.test == "highs" else run_drift)(ctx, days, closes, dvs, cap)
        summary = ev.event_summary(found)
        report.update({"periods": ev.EVENT_PERIODS, "last_price_day": days[-1] if days else None, "summary": summary, **ev.event_verdict(summary),
                       "latest_events": sorted(found, key=lambda e: e["day"])[-20:]})
    report["minutes"] = round((time.time() - started) / 60, 1)
    with open(os.path.join(args.out, f"phase8-{args.test}.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print(args.test.upper() + "_JSON " + json.dumps({k: v for k, v in report.items() if k != "latest_events"}))


if __name__ == "__main__":
    main()
