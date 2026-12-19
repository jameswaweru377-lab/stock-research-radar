from quant import ranked_guard as g
from quant.phase8_ranked_guard import decide, decide_new


def months(last="2026-11", n=12):
    out, y, m = [], int(last[:4]), int(last[5:])
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(out))


def series(values, last="2026-11"):
    return {mo: ("d", v, 1e7) for mo, v in zip(months(last, len(values)), values)}


def test_above_average_needs_ten_months_and_compares_with_their_mean():
    rising = series([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
    falling = series([30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 25, 20])
    assert g.above_average(rising, "2026-11")
    assert not g.above_average(falling, "2026-11")
    assert not g.above_average(series([10, 11, 12]), "2026-11")  # too short: fails


def test_beats_market_over_three_months():
    spy = series([100] * 8 + [100, 100, 100, 95])  # SPY -5% over 3 months
    assert g.beats_market(series([50] * 8 + [50, 50, 50, 49]), spy, "2026-11")  # -2%
    assert not g.beats_market(series([50] * 8 + [50, 50, 50, 40]), spy, "2026-11")  # -20%


def test_guard_moves_failing_stocks_after_passing_ones_keeping_order():
    assert g.guard_order(["A", "B", "C", "D"], {"A": False, "B": True, "C": False, "D": True}) == ["B", "D", "A", "C"]


def test_guarded_order_applies_v3_rules_after_the_guard():
    spy = series([100] * 12)
    up = series(list(range(10, 22)))
    down = series([30] * 9 + [29, 25, 20])
    adj = {"SPY": spy, "A": down, "B": up, "C": up, "S": up}
    caps = {"A": 5e9, "B": 5e9, "C": 5e9, "S": 1e9}
    ind = {"A": "x", "B": "y", "C": "y", "S": "z"}
    assert g.guarded_order(["A", "S", "B", "C"], caps, ind, adj, "2026-11") == ["B", "C", "A"]


def test_decide_needs_all_four_checks():
    def period(net, vs, dd):
        return {"net_per_month": net, "net_vs_spy": {"mean": vs}, "max_drawdown": dd}
    base = {"v3": {"buffer": {"test": period(0.012, 0.004, -0.26), "forward": period(0.02, 0.01, -0.1)}}}
    good = {**base, "guard": {"buffer": {"test": period(0.013, 0.005, -0.24), "forward": period(0.02, 0.01, -0.1)}}}
    worse = {**base, "guard": {"buffer": {"test": period(0.011, 0.003, -0.20), "forward": period(0.02, 0.01, -0.1)}}}
    deep = {**base, "guard": {"buffer": {"test": period(0.013, 0.005, -0.33), "forward": period(0.02, 0.01, -0.1)}}}
    assert decide(good)["pass"]
    assert not decide(worse)["pass"]
    assert not decide(deep)["pass"]


def test_decide_new_waits_for_four_months_then_compares_totals():
    def p(months, net, spy):
        return {"months": months, "net_total": net, "spy_total": spy}
    assert not decide_new({"v3": p(2, 0.01, 0.0), "average_only": p(2, 0.02, 0.0)})["ready"]
    assert decide_new({"v3": p(4, 0.01, 0.0), "average_only": p(4, 0.02, 0.0)})["pass"]
    assert not decide_new({"v3": p(4, 0.03, 0.0), "average_only": p(4, 0.02, 0.0)})["pass"]
    assert not decide_new({"v3": p(4, -0.05, 0.01), "average_only": p(4, -0.02, 0.01)})["pass"]


def test_live_ratio_is_the_mean_of_nine_month_ends_over_the_last():
    px = series([10, 10, 10, 10, 10, 10, 10, 10, 20])  # nine month-ends, last one 20
    assert abs(g.live_ratio(px, "2026-11") - (100 / 9) / 20) < 1e-9
    assert g.live_ratio(series([10, 11]), "2026-11") is None
    # a later price under 10/9*... : p / 20 < ratio means p is under the 10-month average that includes it
    ratio, p = g.live_ratio(px, "2026-11"), 11
    assert (p / 20 < ratio) == (p < (sum([10] * 8 + [20]) + p) / 10)
