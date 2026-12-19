""""Strong but down" list after trading costs (pre-registered in docs/STRONG_BUT_DOWN_PREREGISTRATION.md).

Same data, months, cost model and ways to hold as the cost test (quant/phase5_costs.py, frozen). Compared in the
same run with SPY and "Strong, not down" (the same strong companies with no fall rule).
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase10-strong-but-down.json to --out.
"""
import argparse
from datetime import date
import json
import os
import time

from . import costs
from . import phase5_costs as p5
from . import strong_but_down as sbd
from . import strong_rising as sr
from .ewom import mean
from .phase9_strong_rising import closes_for, padded, coverage, spy_drawdown

VARIANTS = ("buffer", "monthly")


def build_lists(ctx):
    months, adj, data, fundamentals = ctx["months"], ctx["adj"], ctx["data"], ctx["fundamentals"]
    by_symbol, month_end_day = ctx["by_symbol"], ctx["month_end_day"]
    down, strong = {}, {}
    for m in months:
        day, d = month_end_day[m], data[m]
        pos = {s: i for i, s in enumerate(d["order"])}
        down_rows, strong_rows = {}, {}
        for s in d["order"]:
            r = by_symbol.get(s)
            if not r:
                continue
            v = fundamentals.get(r["cik"], {}).get(day) or {}
            if not sbd.is_strong(True, d["cap"].get(s), v.get("ni"), v.get("rev_growth")):
                continue
            closes = closes_for(adj.get(s, {}), m, 12)
            dp = sbd.dip(closes)
            strong_rows[s] = (pos[s], dp[0] if dp else 0.0)
            if sbd.is_down(closes):
                down_rows[s] = (pos[s], dp[0])
        down[m], strong[m] = sbd.order(down_rows), sbd.order(strong_rows)
    return down, strong


def decide(summary):
    s, c = summary["down"]["buffer"], summary["strong"]["buffer"]
    if not (s["test"] and s["forward"] and c["test"] and c["forward"]):
        return {"pass": False, "reasons": ["missing period"]}
    checks = {
        "beats_spy_test": (s["test"]["net_vs_spy"]["mean"] or 0) > 0,
        "beats_spy_forward": (s["forward"]["net_vs_spy"]["mean"] or 0) > 0,
        "beats_strong_not_down_test": s["test"]["net_per_month"] > c["test"]["net_per_month"],
        "beats_strong_not_down_forward": s["forward"]["net_per_month"] > c["forward"]["net_per_month"],
    }
    return {"pass": all(checks.values()), "checks": checks}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    ctx = p5.prepare(args, parser)
    months, data, spy = ctx["months"], ctx["data"], ctx["spy"]
    down, strong = build_lists(ctx)
    lists = {"down": padded(months, data, down, spy), "strong": padded(months, data, strong, spy)}
    summary = {}
    for name, d in lists.items():
        summary[name] = {}
        for variant in VARIANTS:
            sim = costs.simulate(months, d, variant)
            summary[name][variant] = {p: p5.period_summary(sim, spy, *span) for p, span in p5.PERIODS.items()}
    report = {
        "preregistration": "docs/STRONG_BUT_DOWN_PREREGISTRATION.md", "summary": summary, "verdict": decide(summary),
        "coverage": {name: {p: coverage(o, months, *span) for p, span in p5.PERIODS.items()}
                     for name, o in (("down", down), ("strong", strong))},
        "spy_max_drawdown": {p: spy_drawdown(spy, *span) for p, span in p5.PERIODS.items()},
        "latest": {"month": months[-1], "down_top20": down[months[-1]][:20], "down_count": len(down[months[-1]])},
        "run_date": date.today().isoformat(), "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase10-strong-but-down.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("DOWN_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
