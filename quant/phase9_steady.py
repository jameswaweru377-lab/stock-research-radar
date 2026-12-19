"""Steady tag test (pre-registered in docs/STEADY_TAG_PREREGISTRATION.md).

Same data and months as the cost test (quant/phase5_costs.py prepare). For each month-end, listed Ranked companies
($2B+) are split into Steady and the others at two size lines, and their next 6 months are compared.
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase9-steady.json to --out.
"""
import argparse
import json
import os
import time

from . import phase5_costs as p5
from . import ranked_guard as g
from . import ranked_v3 as v3
from . import steady as st
from .ewom import mean

MIN_GAP = 0.03
MAX_RETURN_GAP = 0.0025
PERIODS = {"development": ("2017-07", "2021-11"), "test": ("2021-12", "2025-11"), "forward": ("2025-12", p5.FORWARD_LAST)}


def group(rows):
    w = [r["worst6"] for r in rows if r["worst6"] is not None]
    r1 = [r["ret1"] for r in rows if r["ret1"] is not None]
    return {"n": len(rows), "worst6": mean(w) if w else None, "big_fall_share": mean([1.0 if x <= -st.MAX_FALL else 0.0 for x in w]) if w else None,
            "ret1": mean(r1) if r1 else None, "with_6m": len(w)}


def decide(test):
    s, o = test["steady"], test["others"]
    if s["worst6"] is None or o["worst6"] is None:
        return {"pass": False, "reasons": ["missing"]}
    checks = {"calmer_by_3_points": s["worst6"] - o["worst6"] >= MIN_GAP,
              "fewer_big_falls": s["big_fall_share"] < o["big_fall_share"],
              "return_not_weaker_than_0.25_a_month": s["ret1"] >= o["ret1"] - MAX_RETURN_GAP}
    return {"pass": all(checks.values()), "checks": checks}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    ctx = p5.prepare(args, parser)
    months, data, adj = ctx["months"], ctx["data"], ctx["adj"]
    rows = {line: [] for line in st.SIZE_LINES}
    per_month = {line: {} for line in st.SIZE_LINES}
    for m in months:
        d = data[m]
        listed = [s for s in d["order"] if (d["cap"].get(s) or 0) >= v3.MIN_CAP]
        if not listed:
            continue
        top20 = set(g.guarded_order(d["order"], d["cap"], d["industry"], adj, m, mode="average")[:20])
        for line in st.SIZE_LINES:
            tagged = 0
            for s in listed:
                px = adj.get(s, {})
                steady = st.is_steady(px, m, d["cap"].get(s), line)
                tagged += steady
                rows[line].append({"month": m, "steady": steady, "top20": s in top20, "worst6": st.worst_ahead(px, m), "ret1": d["ret"].get(s)})
            per_month[line][m] = {"listed": len(listed), "steady": tagged,
                                  "steady_top20": sum(1 for r in rows[line] if r["month"] == m and r["steady"] and r["top20"])}
    summary = {}
    for line in st.SIZE_LINES:
        key = f"{int(line / 1e9)}B"
        summary[key] = {}
        for p, (a, b) in PERIODS.items():
            rr = [r for r in rows[line] if a <= r["month"] <= b]
            pm = [v for mm, v in per_month[line].items() if a <= mm <= b]
            summary[key][p] = {"steady": group([r for r in rr if r["steady"]]), "others": group([r for r in rr if not r["steady"]]),
                               "avg_listed": mean([v["listed"] for v in pm]) if pm else None,
                               "avg_steady": mean([v["steady"] for v in pm]) if pm else None,
                               "avg_steady_top20": mean([v["steady_top20"] for v in pm]) if pm else None}
        summary[key]["verdict"] = decide(summary[key]["test"])
    choice = "5B" if summary["5B"]["verdict"]["pass"] else "10B" if summary["10B"]["verdict"]["pass"] else None
    latest = max(per_month[st.SIZE_LINES[0]])
    report = {"preregistration": "docs/STEADY_TAG_PREREGISTRATION.md", "summary": summary, "choice": choice,
              "latest": {"month": latest, **{f"{int(l / 1e9)}B": per_month[l][latest] for l in st.SIZE_LINES}},
              "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase9-steady.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("STEADY_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
