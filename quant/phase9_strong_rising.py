""""Strong and rising" list after trading costs (pre-registered in docs/STRONG_AND_RISING_PREREGISTRATION.md).

Same data, months, cost model and ways to hold as the cost test (quant/phase5_costs.py, frozen). Compared in the
same run with SPY, Ranked v3 and a monthly stand-in for Rising steadily.
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase9-strong-rising.json to --out.
"""
import argparse
from bisect import bisect_right
from datetime import date
import json
import os
import time

from . import costs
from . import phase4_test as p4
from . import phase5_costs as p5
from . import strong_rising as sr
from .ewom import mean
from .phase7_ranked_v3 import v3_data

VARIANTS = ("buffer", "monthly")
MAX_DEEPER_FALL_VS_SPY = 0.10
_values_at = p4.values_at


def values_at_with_prior_income(snaps, day):
    """The frozen values plus the net income of the four quarters a year earlier (same matching as revenue)."""
    v = _values_at(snaps, day)
    if not v:
        return v
    v["ni_prev"] = None
    i = bisect_right([s[0] for s in snaps], day)
    cur = snaps[i - 1][2]
    if cur.get("rev_end"):
        for _, _, old in reversed(snaps[:i]):
            if old.get("rev_end") and 345 <= (cur["rev_end"] - old["rev_end"]).days <= 385:
                v["ni_prev"] = old.get("ni")
                break
    return v


def closes_for(prices, m, n):
    keys = [p4.prev_month(m, k) for k in range(n - 1, -1, -1)]
    return [prices[k][1] if k in prices else None for k in keys]


def build_lists(ctx):
    months, adj, raw, fundamentals = ctx["months"], ctx["adj"], ctx["raw"], ctx["fundamentals"]
    by_symbol, month_end_day = ctx["by_symbol"], ctx["month_end_day"]
    strong, tiny, rising = {}, {}, {}
    for m in months:
        day = month_end_day[m]
        main_rows, tiny_rows, rs_rows = {}, [], {}
        for s, r in by_symbol.items():
            p = adj.get(s, {})
            now = p.get(m)
            if not now or now[0] < day[:8] + "20":
                continue
            v = fundamentals.get(r["cik"], {}).get(day) or {}
            ni, ni_prev, rev_growth = v.get("ni"), v.get("ni_prev"), v.get("rev_growth")
            raw_now = raw.get(s, {}).get(m)
            cap = raw_now[1] * v["shares"] if raw_now and v.get("shares") else None
            price = raw_now[1] if raw_now else now[1]
            closes = closes_for(p, m, 14)
            kind = sr.classify(closes, price, now[2], cap, ni, ni_prev, rev_growth)
            if kind == "main":
                mt = sr.metrics(closes)
                main_rows[s] = {"r3": mt["r3"], "r6": mt["r6"], "r12": mt["r12"], "rev_growth": rev_growth,
                                "ni_growth": sr.ni_growth(ni, ni_prev)}
            elif kind == "tiny":
                tiny_rows.append(s)
            rm = sr.rs_metrics(closes)
            if sr.rs_passes(rm, price, now[2], ni):
                rs_rows[s] = rm
        strong[m], tiny[m], rising[m] = sr.order(main_rows), sorted(tiny_rows), sr.rs_order(rs_rows)
    return strong, tiny, rising


def padded(months, data, orders, spy):
    out = {}
    for m in months:
        if m not in spy:
            continue
        o = sr.pad_with_spy(orders[m])
        ret, dv = dict(data[m]["ret"]), dict(data[m]["dv"])
        for s in o:
            if s.startswith("SPY#"):
                ret[s], dv[s] = spy[m], 1e12
        out[m] = {"order": o, "ret": ret, "dv": dv}
    return out


def coverage(orders, months, first, last):
    counts = [len(orders[m]) for m in months if first <= m <= last]
    return {"avg_passing": mean(counts) if counts else None, "months_under_20": sum(c < 20 for c in counts),
            "months_with_none": sum(c == 0 for c in counts), "months": len(counts)}


def tiny_report(months, tiny, data, spy, first, last):
    rows = [m for m in months if first <= m <= last and m in spy]
    counts = [len(tiny[m]) for m in rows]
    rets = [mean([data[m]["ret"][s] for s in tiny[m] if s in data[m]["ret"]]) for m in rows
            if any(s in data[m]["ret"] for s in tiny[m])]
    picks = [data[m]["ret"][s] for m in rows for s in tiny[m] if s in data[m]["ret"]]
    return {"avg_count": mean(counts) if counts else None, "months_with_any": len(rets),
            "avg_month_return_no_costs": mean(rets) if rets else None, "total_no_costs": costs.compound(rets) if rets else None,
            "share_falling_20pct_next_month": sum(x <= -0.2 for x in picks) / len(picks) if picks else None,
            "share_rising_20pct_next_month": sum(x >= 0.2 for x in picks) / len(picks) if picks else None}


def spy_drawdown(spy, first, last):
    return costs.max_drawdown([spy[m] for m in sorted(spy) if first <= m <= last])


def decide(summary, spy):
    s, r = summary["strong"]["buffer"], summary["rising"]["buffer"]
    if not (s["test"] and s["forward"] and r["test"] and r["forward"]):
        return {"pass": False, "reasons": ["missing period"]}
    a, b = p5.PERIODS["test"]
    checks = {
        "beats_spy_2022_25": (s["test"]["net_vs_spy"]["mean"] or 0) > 0,
        "beats_spy_forward": (s["forward"]["net_vs_spy"]["mean"] or 0) > 0,
        "beats_rising_2022_25": s["test"]["net_per_month"] > r["test"]["net_per_month"],
        "beats_rising_forward": s["forward"]["net_per_month"] > r["forward"]["net_per_month"],
        "fall_at_most_10_points_deeper_than_spy": s["test"]["max_drawdown"] >= spy_drawdown(spy, a, b) - MAX_DEEPER_FALL_VS_SPY,
    }
    return {"pass": all(checks.values()), "checks": checks, "spy_max_drawdown_2022_25": spy_drawdown(spy, a, b)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    started = time.time()
    p4.values_at = values_at_with_prior_income  # picked up by the forked workers in p5.prepare
    ctx = p5.prepare(args, parser)
    months, data, spy = ctx["months"], ctx["data"], ctx["spy"]
    strong, tiny, rising = build_lists(ctx)
    lists = {"strong": padded(months, data, strong, spy), "rising": padded(months, data, rising, spy),
             "ranked_v3": v3_data(months, data)}
    summary = {}
    for name, d in lists.items():
        summary[name] = {}
        for variant in VARIANTS:
            sim = costs.simulate(months, d, variant)
            summary[name][variant] = {p: p5.period_summary(sim, spy, *span) for p, span in p5.PERIODS.items()}
    report = {
        "preregistration": "docs/STRONG_AND_RISING_PREREGISTRATION.md", "summary": summary, "verdict": decide(summary, spy),
        "coverage": {name: {p: coverage(o, months, *span) for p, span in p5.PERIODS.items()}
                     for name, o in (("strong", strong), ("rising", rising))},
        "tiny_watch_list": {p: tiny_report(months, tiny, data, spy, *span) for p, span in p5.PERIODS.items()},
        "spy_max_drawdown": {p: spy_drawdown(spy, *span) for p, span in p5.PERIODS.items()},
        "latest": {"month": months[-1], "strong_top20": strong[months[-1]][:20], "strong_count": len(strong[months[-1]]),
                   "tiny": tiny[months[-1]][:30], "rising_top20": rising[months[-1]][:20]},
        "run_date": date.today().isoformat(), "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase9-strong-rising.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("STRONG_JSON " + json.dumps(report))


if __name__ == "__main__":
    main()
