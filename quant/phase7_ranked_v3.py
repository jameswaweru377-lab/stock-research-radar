"""Ranked v3 vs v2 after trading costs (pre-registered in docs/RANKED_V3_PREREGISTRATION.md).

Same data, months, cost model and ways to hold as the cost test (quant/phase5_costs.py, frozen); the only
difference is the order the top 20 is taken from (quant/ranked_v3.py).
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase7-ranked-v3.json to --out.
"""
import argparse
import json
import os
import time

from . import costs
from . import phase5_costs as p5
from . import ranked_v3 as v3
from .ewom import mean

VARIANTS = ("buffer", "monthly")
MAX_RETURN_GIVE_UP = 0.0025  # per month, 2022-25, buffer
MAX_DEEPER_FALL = 0.05


def v3_data(months, data):
    out = {}
    for m in months:
        d = data[m]
        out[m] = {**d, "order": v3.v3_order(d["order"], d["cap"], d["industry"])}
    return out


def concentration_summary(months, data, first, last):
    rows = [v3.concentration(data[m]["order"], data[m]["cap"], data[m]["industry"]) for m in months
            if first <= m <= last and len(data[m]["order"]) >= v3.TOP]
    return {k: mean([r[k] for r in rows]) if rows else None for k in ("most_from_one_industry", "industries", "small")}


def decide(summary):
    def get(lst, period):
        return summary[lst]["buffer"][period]
    t2, t3, f3 = get("v2", "test"), get("v3", "test"), get("v3", "forward")
    if not (t2 and t3 and f3):
        return {"pass": False, "reasons": ["missing period"]}
    checks = {
        "beats_spy_2022_25": (t3["net_vs_spy"]["mean"] or 0) > 0,
        "beats_spy_forward": (f3["net_vs_spy"]["mean"] or 0) > 0,
        "gives_up_at_most_0.25pct_a_month": t3["net_per_month"] >= t2["net_per_month"] - MAX_RETURN_GIVE_UP,
        "fall_at_most_5_points_deeper": t3["max_drawdown"] >= t2["max_drawdown"] - MAX_DEEPER_FALL,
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
    lists = {"v2": data, "v3": v3_data(months, data)}
    summary = {}
    for name, d in lists.items():
        summary[name] = {}
        for variant in VARIANTS:
            sim = costs.simulate(months, d, variant)
            summary[name][variant] = {p: p5.period_summary(sim, spy, *span) for p, span in p5.PERIODS.items()}
        summary[name]["concentration"] = {p: concentration_summary(months, d, *span) for p, span in p5.PERIODS.items()}
    latest = max(m for m in months if len(data[m]["order"]) >= v3.TOP)
    report = {"preregistration": "docs/RANKED_V3_PREREGISTRATION.md", "rules": {"min_cap": v3.MIN_CAP, "per_industry": v3.PER_INDUSTRY},
              "summary": summary, "verdict": decide(summary), "latest": {"month": latest, "v2_top20": data[latest]["order"][:20],
              "v3_top20": lists["v3"][latest]["order"][:20]}, "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase7-ranked-v3.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("V3_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
