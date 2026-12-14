"""Sell a Ranked stock after bad results? (pre-registered in docs/EARNINGS_DROP_EXIT_PREREGISTRATION.md).

Rebuilds the Ranked v2 portfolio exactly as the trading-costs test (quant/phase5_costs.prepare), finds every
8-K Item 2.02 results release of a held company, and compares selling after a reaction of -10% or worse
with waiting for the monthly update. Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET.
Prints EXIT_JSON and writes phase6-earnings-exit.json to --out.
"""
import argparse
import json
import os
import time
import zipfile

from . import costs
from . import phase3_test as p3
from . import phase5_costs as p5
from .earnings_exit import benefits, find_sales, reaction_table, results_events, simulate_with_sales, submission_blocks
from .ewom import mean

PERIODS = p5.PERIODS


def company_events(sub_path, ciks):
    """{cik: [(filing_date, accepted)]} for the given CIKs from the SEC submissions archive."""
    out = {}
    with zipfile.ZipFile(sub_path) as archive:
        names = set(archive.namelist())
        for cik in ciks:
            main_name = f"CIK{int(cik):010d}.json"
            if main_name not in names:
                continue
            main = json.loads(archive.read(main_name))
            extras = []
            for f in ((main.get("filings") or {}).get("files") or []):
                if f.get("name") in names:
                    extras.append(json.loads(archive.read(f["name"])))
            out[cik] = results_events(submission_blocks(main, extras))
    return out


def daily_closes(symbols, headers):
    """{symbol: (sorted days, {day: adjusted close})} for the held symbols."""
    out = {}
    symbols = sorted(symbols)
    counter = {"requests": 0, "rejected": []}
    p3.ADJUSTMENT = "all"
    for i in range(0, len(symbols), 100):
        for s, bars in p3.fetch_bars(symbols[i:i + 100], headers, counter).items():
            days = [b["t"][:10] for b in bars]
            out[s] = (days, {b["t"][:10]: b["c"] for b in bars})
    return out


def sale_stats(rows, first, last):
    rows = [r for r in rows if first <= r["month"] <= last]
    if not rows:
        return {"sales": 0}
    st = p3.stat([r["benefit"] for r in rows])
    return {"sales": len(rows), "benefit": st, "share_helped": sum(r["benefit"] > 0 for r in rows) / len(rows),
            "mean_reaction": mean([r["reaction"] for r in rows]), "mean_after_sale": mean([r["after_sale"] for r in rows])}


def portfolio_stats(sim, spy, first, last):
    rows = [r for r in sim if first <= r["month"] <= last and r["month"] in spy]
    if not rows:
        return None
    net = [r["net"] for r in rows]
    s = [spy[r["month"]] for r in rows]
    return {"months": len(rows), "net_per_month": mean(net), "net_total": costs.compound(net), "max_drawdown": costs.max_drawdown(net),
            "spy_total": costs.compound(s), "months_beating_spy": sum(a > b for a, b in zip(net, s)), "sales": sum(len(r.get("sold", [])) for r in rows)}


def run_rule(ctx, daily, events, threshold, lag, park_spy, base_holdings):
    months, data = ctx["months"], ctx["data"]
    sales, seen = find_sales(months, ctx["month_end_day"], base_holdings, daily, events, threshold, lag)
    park = None
    if park_spy and "SPY" in daily:
        days, close = daily["SPY"]
        park = {}
        for k, v in sales.items():
            m = v["month"]
            nxt = months[months.index(m) + 1]
            end = ctx["month_end_day"][nxt]
            end_close = [close[d] for d in days if d <= end][-1]
            park[k] = end_close / close[v["sale_day"]] - 1 if v["sale_day"] in close else 0.0
    sim = simulate_with_sales(months, data, sales, park)
    return sales, seen, sim


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    ctx = p5.prepare(args, parser)
    months, data, spy = ctx["months"], ctx["data"], ctx["spy"]

    base = costs.simulate(months, data, "buffer")
    # A sale changes later holdings, so collect every symbol that could be held under any rule tested:
    # the base holdings plus each month's top 40 (the buffer only ever buys from there).
    held_any = set()
    for r in base:
        held_any.update(r["holdings"])
    for m in months:
        if m in data:
            held_any.update(data[m]["order"][:costs.BUFFER])
    daily = daily_closes(held_any | {"SPY"}, ctx["alpaca"])
    cik_of = {s: ctx["by_symbol"][s]["cik"] for s in held_any if s in ctx["by_symbol"]}
    by_cik = company_events(ctx["sub_path"], set(cik_of.values()))
    events = {s: by_cik.get(c, []) for s, c in cik_of.items()}
    print(json.dumps({"stage": "events", "symbols": len(held_any), "with_daily": len(daily), "companies_with_results": sum(bool(v) for v in events.values()),
                      "results_events": sum(len(v) for v in events.values())}), flush=True)

    # Holdings are decided month by month inside the simulation (a sale removes the stock at the next
    # rebalance), so the sales are found on the holdings the rule itself produces: iterate to a fixed point.
    def rule(threshold=-0.10, lag=0, park_spy=False):
        holdings = {r["month"]: r["holdings"] for r in base}
        for _ in range(6):
            sales, seen, sim = run_rule(ctx, daily, events, threshold, lag, park_spy, holdings)
            new = {r["month"]: r["holdings"] for r in sim}
            if new == holdings:
                break
            holdings = new
        return sales, seen, sim

    variants = {"primary": rule(), "minus5": rule(-0.05), "minus15": rule(-0.15), "next_day": rule(lag=1), "park_spy": rule(park_spy=True)}
    report = {"preregistration": "docs/EARNINGS_DROP_EXIT_PREREGISTRATION.md", "list": "Ranked v2 top 20, buffer"}
    for name, (sales, seen, sim) in variants.items():
        b = benefits(sales, data)
        report[name] = {p: {"sales": sale_stats(b, *span), "portfolio": portfolio_stats(sim, spy, *span)} for p, span in PERIODS.items()}
    report["base"] = {p: portfolio_stats([{**r, "sold": []} for r in base], spy, *span) for p, span in PERIODS.items()}
    _, seen, _ = variants["primary"]
    report["reaction_table"] = {p: reaction_table([e for e in seen if span[0] <= e["month"] <= span[1]]) for p, span in PERIODS.items()}

    prim = report["primary"]
    t_ok = prim["test"]["sales"].get("sales", 0) > 0 and (prim["test"]["sales"]["benefit"]["mean"] or 0) > 0 and (prim["test"]["sales"]["benefit"]["t"] or 0) >= 2.0
    f_ok = prim["forward"]["sales"].get("sales", 0) > 0 and (prim["forward"]["sales"]["benefit"]["mean"] or 0) > 0
    p_ok = bool(prim["test"]["portfolio"] and report["base"]["test"] and prim["test"]["portfolio"]["net_per_month"] >= report["base"]["test"]["net_per_month"])
    report["pass_bar"] = {"test_benefit_t2": t_ok, "forward_benefit_positive": f_ok, "portfolio_not_worse": p_ok}
    report["verdict"] = "PASS" if t_ok and f_ok and p_ok else "FAIL"
    report["minutes"] = round((time.time() - started) / 60, 1)
    with open(os.path.join(args.out, "phase6-earnings-exit.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("VERDICT " + report["verdict"])
    print("EXIT_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
