"""Ranked list v2 after trading costs (pre-registered in docs/TRADING_COSTS_TEST_PREREGISTRATION.md).

Rebuilds the live v2 ranking point in time for every month-end Dec 2016 - Oct 2026 (frozen code:
quant/phase4_test.py) and simulates holding its top 20 monthly, monthly with a buffer, and quarterly, after costs.
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase5-costs.json to --out.
"""
import argparse
from datetime import date, timedelta
import json
from multiprocessing import Pool
import os
import time

from . import costs
from .legacy_exit_diagnostics import SCOPE, STRESSES, exposure, stress_cost_rows
from . import phase3_test as p3
from . import phase4_test as p4
from .ewom import mean
from .industry import industry_of, parse_sic_definitions, read_zip_member
from .phase3_universe import SUBMISSIONS_URL, alpaca_assets, download, match_assets, read_companies

# The forward period grows with every scheduled run: up to the month-end whose next month is complete.
_LAST_COMPLETE = date.today().replace(day=1) - timedelta(days=1)
FORWARD_LAST = p4.prev_month(f"{_LAST_COMPLETE.year:04d}-{_LAST_COMPLETE.month:02d}")
PERIODS = {"development": ("2016-12", "2021-11"), "test": ("2021-12", "2025-11"), "forward": ("2025-12", FORWARD_LAST),
           # Every month together: reported next to the deciding periods, never used to decide (docs/CONTINUOUS_RESEARCH.md).
           "all": ("2016-12", FORWARD_LAST)}
VARIANTS = ("monthly", "buffer", "quarterly")


def period_summary(rows, spy, first, last):
    rows = [r for r in rows if first <= r["month"] <= last and r["month"] in spy]
    if not rows:
        return None
    net, gross, s = [r["net"] for r in rows], [r["gross"] for r in rows], [spy[r["month"]] for r in rows]
    s_net = [(1 + s[0]) * (1 - costs.BROKER_FX) - 1, *s[1:]]
    diff = [a - b for a, b in zip(net, s_net)]
    return {"months": len(rows), "gross_per_month": mean(gross), "cost_per_month": mean([r["cost"] for r in rows]),
            "net_per_month": mean(net), "net_total": costs.compound(net), "gross_total": costs.compound(gross),
            "spy_total": costs.compound(s_net), "swaps_per_month": mean([r["swaps"] for r in rows]),
            "max_drawdown": costs.max_drawdown(net), "net_vs_spy": p3.stat(diff), "months_beating_spy": sum(d > 0 for d in diff)}


def verdict(summary):
    beats = lambda v, p: summary[v][p] is not None and (summary[v][p]["net_vs_spy"]["mean"] or 0) > 0
    real = beats("buffer", "test") and beats("buffer", "forward")
    ok = [v for v in VARIANTS if beats(v, "forward") and summary[v]["test"]]
    best = max(ok, key=lambda v: summary[v]["test"]["net_per_month"]) if ok else None
    return {"real_edge_after_costs": real, "recommended": best}


def regime_report(months, data, market_up, spy):
    """Pre-registered in docs/MOMENTUM_MARKET_SWITCH_PREREGISTRATION.md (same rule, applied to Ranked v2)."""
    summary = {}
    for mode in ("always", "spy", "cash"):
        sim = costs.simulate_switch(months, data, market_up, spy, mode)
        summary[mode] = {}
        for name, (a, b) in PERIODS.items():
            rows = [r for r in sim if a <= r["month"] <= b]
            if not rows:
                summary[mode][name] = None
                continue
            net, s = [r["net"] for r in rows], [r["spy"] for r in rows]
            s[0] = (1 + s[0]) * (1 - costs.BROKER_FX) - 1
            summary[mode][name] = {"months": len(rows), "months_in_stocks": sum(r["on"] for r in rows), "net_per_month": mean(net),
                                   "net_total": costs.compound(net), "spy_total": costs.compound(s), "max_drawdown": costs.max_drawdown(net),
                                   "vs_spy": p3.stat([x - y for x, y in zip(net, s)])}
    base = {r["month"]: r for r in costs.simulate(months, data, "buffer")}
    def split(up):
        d = [base[m]["net"] - spy[m] for m in months if m in base and m in spy and market_up.get(m) is up]
        return {"months": len(d), "vs_spy_per_month": mean(d) if d else None, "beat_share": sum(x > 0 for x in d) / len(d) if d else None}
    better = lambda p: summary["spy"][p] and summary["always"][p] and summary["spy"][p]["net_per_month"] > summary["always"][p]["net_per_month"]
    shallower = lambda p: summary["spy"][p] and summary["always"][p] and summary["spy"][p]["max_drawdown"] >= summary["always"][p]["max_drawdown"]
    helps = all(better(p) and shallower(p) for p in ("test", "forward"))
    return {"list": "Ranked v2", "summary": summary, "byMarket": {"marketUp": split(True), "marketDown": split(False)}, "switch_helps": bool(helps)}


def prepare(args, parser):
    """Shared by the cost, market-switch and results-exit tests: the Ranked v2 list at every month-end,
    each stock's next-month return and dollar volume, SPY, prices and the SEC submissions archive."""
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    os.makedirs(args.cache, exist_ok=True)
    diagnostic = getattr(args, "legacy_exit_stress", False)
    if not diagnostic:
        os.makedirs(args.out, exist_ok=True)
    alpaca, sec = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}, {"User-Agent": agent}

    sub_path = download(SUBMISSIONS_URL, os.path.join(args.cache, "submissions.zip"), agent)
    facts_path = p3.fetch_file(p3.FACTS_URL, os.path.join(args.cache, "companyfacts.zip"), sec)
    sic_zip = p3.fetch_file(p3.FRENCH + "Siccodes49.zip", os.path.join(args.cache, "Siccodes49.zip"), {"User-Agent": "Mozilla/5.0"})
    table = parse_sic_definitions(read_zip_member(sic_zip, (".txt",)))
    rows, coverage = match_assets(read_companies(sub_path), alpaca_assets(alpaca))
    linked = [r for r in rows if r["symbol"]]
    industry = {r["cik"]: industry_of(r["sic"], table) for r in linked}
    linked = [r for r in linked if industry[r["cik"]] and not p4.is_fund(r)]

    p3.PRICE_START, p3.PRICE_END = "2015-11-01", (date.today() - timedelta(days=1)).isoformat()
    end_caps, blocked_caps = p3.price_caps(linked, rows)
    symbols = sorted({r["symbol"] for r in linked})
    p3.ADJUSTMENT = "all"
    adj, _ = p3.load_prices(symbols + ["SPY"], alpaca, end_caps)
    p3.ADJUSTMENT = "raw"
    raw, _ = p3.load_prices([s for s in symbols if s in adj], alpaca, end_caps)

    months = p3.month_list(PERIODS["development"][0], PERIODS["forward"][1])
    spy_px = adj.get("SPY", {})
    month_end_day = {m: spy_px[m][0] if m in spy_px else f"{m}-28" for m in months}
    spy = {m: spy_px[p3.next_month(m)][1] / spy_px[m][1] - 1 for m in months if m in spy_px and p3.next_month(m) in spy_px}
    priced = [r for r in linked if r["symbol"] in adj]
    jobs = [(r["cik"], [month_end_day[m] for m in months]) for r in priced]
    fundamentals = {}
    with Pool(args.workers, initializer=p3._init, initargs=(sub_path, facts_path)) as pool:
        for cik, out in pool.imap_unordered(p4._company, jobs, chunksize=8):
            if out:
                fundamentals[cik] = out
    by_symbol = {}
    for r in priced:
        if r["symbol"] not in by_symbol or (r["last_report"] or "") > (by_symbol[r["symbol"]]["last_report"] or ""):
            by_symbol[r["symbol"]] = r

    data, missing = {}, {}
    for m in months:
        nxt = p3.next_month(m)
        eligible, gated = p4.month_rows(m, by_symbol, adj, raw, fundamentals, industry, month_end_day[m])
        scored = p4.score_v2(gated)
        order = sorted(scored, key=lambda s: (-scored[s][0], s))
        ret, dv = {}, {}
        for s in by_symbol:  # every priced stock, so a held stock that left the list still has a return
            now, later = adj[s].get(m), adj[s].get(nxt)
            if now and now[1] > 0:
                ret[s] = (later[1] if later else now[1]) / now[1] - 1
                dv[s] = now[2]
                if diagnostic and later is None:
                    missing.setdefault(m, set()).add(s)
        # Market value and industry of each ranked stock, for the v3 list (docs/RANKED_V3_PREREGISTRATION.md).
        data[m] = {"order": order, "ret": ret, "dv": dv, "cap": {s: gated[s]["cap"] for s in scored},
                   "industry": {s: gated[s]["industry"] for s in scored},
                   "universe": mean(list(eligible.values())) if eligible else None}

    ctx = {"months": months, "data": data, "spy": spy, "adj": adj, "by_symbol": by_symbol, "month_end_day": month_end_day,
           "sub_path": sub_path, "alpaca": alpaca, "raw": raw, "fundamentals": fundamentals}
    if diagnostic:
        ctx.update(exposure=exposure(priced, blocked_caps, adj, raw, missing), missing_exits=missing)
    return ctx


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out")
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    parser.add_argument("--regime", action="store_true", help="market-switch test instead of the cost test")
    parser.add_argument("--legacy-exit-stress", action="store_true", help="print an audit-only JSON line; do not write a report")
    args = parser.parse_args()
    if args.legacy_exit_stress and args.regime:
        parser.error("--legacy-exit-stress cannot be combined with --regime")
    if not args.legacy_exit_stress and not args.out:
        parser.error("--out is required unless --legacy-exit-stress is set")
    started = time.time()
    ctx = prepare(args, parser)
    months, data, spy, alpaca, month_end_day = ctx["months"], ctx["data"], ctx["spy"], ctx["alpaca"], ctx["month_end_day"]
    if args.regime:
        spy_daily = p3.get_json("https://data.alpaca.markets/v2/stocks/bars?" + __import__("urllib.parse").parse.urlencode(
            {"symbols": "SPY", "timeframe": "1Day", "feed": "sip", "adjustment": "all", "start": p3.PRICE_START, "end": p3.PRICE_END, "limit": 10000}), alpaca)["bars"]["SPY"]
        closes = [(b["t"][:10], b["c"]) for b in spy_daily]
        market_up = {}
        for m in months:
            idx = [i for i, (d, _) in enumerate(closes) if d <= month_end_day[m]]
            if idx and idx[-1] >= 199:
                i = idx[-1]
                market_up[m] = closes[i][1] > sum(c for _, c in closes[i - 199:i + 1]) / 200
        report = regime_report(months, data, market_up, spy)
        with open(os.path.join(args.out, "phase5-regime.json"), "w") as handle:
            json.dump(report, handle, indent=1)
        print("SWITCH_JSON " + json.dumps(report))
        return
    if args.legacy_exit_stress:
        baseline = {v: costs.simulate(months, data, v) for v in VARIANTS}
        def summarize(variants):
            return {v: {name: period_summary(rows, spy, *span) for name, span in PERIODS.items()}
                    for v, rows in variants.items()}
        print("PHASE5_STRESS_JSON " + json.dumps({
            "scope": SCOPE, **ctx["exposure"],
            "baseline_legacy_zero_fallback": summarize(baseline),
            "selected_missing_return_key_count_by_variant": {
                v: sum(s not in data[row["month"]]["ret"] for row in rows for s in row["holdings"])
                for v, rows in baseline.items()},
            "scenarios": {key: {"assumed_missing_exit_return": loss,
                                "summary": summarize({v: stress_cost_rows(rows, ctx["missing_exits"], loss)
                                                      for v, rows in baseline.items()})}
                          for key, loss in STRESSES.items()},
        }))
        return
    summary = {}
    for v in VARIANTS:
        sim = costs.simulate(months, data, v)
        summary[v] = {name: period_summary(sim, spy, *span) for name, span in PERIODS.items()}
    report = {"preregistration": "docs/TRADING_COSTS_TEST_PREREGISTRATION.md", "list": "Ranked v2", "summary": summary,
              **verdict(summary), "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase5-costs.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("COSTS_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
