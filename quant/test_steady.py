from quant import steady as st
from quant.phase9_steady import decide


def months(last, n):
    out, y, m = [], int(last[:4]), int(last[5:])
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return list(reversed(out))


def series(values, last="2026-11"):
    return {mo: ("d", v, 1e7) for mo, v in zip(months(last, len(values)), values)}


def test_steady_needs_size_steady_climb_and_small_falls():
    calm = series([100 + i for i in range(22)])
    assert st.months_above(calm, "2026-11") == 12
    assert st.largest_fall(calm, "2026-11") == 0
    assert st.is_steady(calm, "2026-11", 20e9, 10e9)
    assert not st.is_steady(calm, "2026-11", 6e9, 10e9)
    assert st.is_steady(calm, "2026-11", 6e9, 5e9)


def test_a_deep_fall_or_too_little_history_is_not_steady():
    crash = series([100 + i for i in range(17)] + [120, 95, 100, 105, 110])  # 25%+ fall from 120
    assert st.largest_fall(crash, "2026-11") > 0.2
    assert not st.is_steady(crash, "2026-11", 50e9, 5e9)
    assert not st.is_steady(series([100] * 8), "2026-11", 50e9, 5e9)


def test_worst_ahead_looks_six_month_ends_forward():
    px = series([100, 95, 90, 104, 110, 98, 101], last="2027-05")  # m = 2026-11 is the first
    assert abs(st.worst_ahead(px, "2026-11") - (-0.10)) < 1e-9
    assert st.worst_ahead(px, "2027-01") is None  # not 6 months known yet


def test_decide_checks_all_three():
    def g(fall, big, ret):
        return {"worst6": fall, "big_fall_share": big, "ret1": ret}
    ok = {"steady": g(-0.06, 0.05, 0.012), "others": g(-0.11, 0.15, 0.013)}
    assert decide(ok)["pass"]
    assert not decide({**ok, "steady": g(-0.09, 0.05, 0.012)})["pass"]   # only 2 points calmer
    assert not decide({**ok, "steady": g(-0.06, 0.20, 0.012)})["pass"]   # more big falls
    assert not decide({**ok, "steady": g(-0.06, 0.05, 0.009)})["pass"]   # 0.4 points a month weaker
