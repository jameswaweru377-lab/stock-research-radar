"""Ranked trend guard vs v3 after trading costs (pre-registered in docs/RANKED_TREND_GUARD_PREREGISTRATION.md).

Same data, months, cost model and ways to hold as the cost test (quant/phase5_costs.py, frozen); the only
difference is the order the top 20 is taken from (quant/ranked_guard.py on top of quant/ranked_v3.py).
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase8-ranked-guard.json to --out.
"""
import argparse
import json
import os
import time

from . import costs
from . import phase5_costs as p5
from . import ranked_guard as g
from . import ranked_v3 as v3
from .phase7_ranked_v3 import concentration_summary

VARIANTS = ("buffer", "monthly")
MAX_DEEPER_FALL = 0.05


def build(months, data, adj):
    lists = {"v3": {}, "guard": {}, "average_only": {}, "market_only": {}}
    for m in months:
        d = data[m]
        lists["v3"][m] = {**d, "order": v3.v3_order(d["order"], d["cap"], d["industry"])}
        for name, mode in (("guard", "both"), ("average_only", "average"), ("market_only", "market")):
            lists[name][m] = {**d, "order": g.guarded_order(d["order"], d["cap"], d["industry"], adj, m, mode)}
    return lists


def decide(summary):
    t3, tg, fg = summary["v3"]["buffer"].get("test"), summary["guard"]["buffer"].get("test"), summary["guard"]["buffer"].get("forward")
    if not (t3 and tg and fg):
        return {"pass": False, "reasons": ["missing period"]}
    checks = {
        "beats_spy_2022_25": (tg["net_vs_spy"]["mean"] or 0) > 0,
        "beats_spy_forward": (fg["net_vs_spy"]["mean"] or 0) > 0,
        "at_least_v3_return_2022_25": tg["net_per_month"] >= t3["net_per_month"],
        "fall_at_most_5_points_deeper": tg["max_drawdown"] >= t3["max_drawdown"] - MAX_DEEPER_FALL,
    }
    return {"pass": all(checks.values()), "checks": checks}


def guard_share(months, lists, first, last):
    """How often the guard changed the top 20: average number of v3 top-20 names it moved out."""
    moved = [len(set(lists["v3"][m]["order"][:20]) - set(lists["guard"][m]["order"][:20]))
             for m in months if first <= m <= last and len(lists["v3"][m]["order"]) >= v3.TOP]
    return sum(moved) / len(moved) if moved else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    ctx = p5.prepare(args, parser)
    months, data, spy, adj = ctx["months"], ctx["data"], ctx["spy"], ctx["adj"]
    lists = build(months, data, adj)
    summary = {}
    for name, d in lists.items():
        summary[name] = {}
        for variant in VARIANTS:
            sim = costs.simulate(months, d, variant)
            summary[name][variant] = {p: p5.period_summary(sim, spy, *span) for p, span in p5.PERIODS.items()}
        summary[name]["concentration"] = {p: concentration_summary(months, d, *span) for p, span in p5.PERIODS.items()}
    latest = max(m for m in months if len(data[m]["order"]) >= v3.TOP)
    report = {"preregistration": "docs/RANKED_TREND_GUARD_PREREGISTRATION.md",
              "rules": {"avg_months": g.AVG_MONTHS, "trend_months": g.TREND_MONTHS},
              "summary": summary, "verdict": decide(summary),
              "moved_out_of_top20": {p: guard_share(months, lists, *span) for p, span in p5.PERIODS.items()},
              "latest": {"month": latest, "v3_top20": lists["v3"][latest]["order"][:20],
                         "guard_top20": lists["guard"][latest]["order"][:20]},
              "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase8-ranked-guard.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("GUARD_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
