"""A month-end price must be from the expected session; an unseen exit is unknown, not 0%."""
import random

from quant import phase4_test as p4

SESSIONS = {"2026-11": "2026-11-30", "2026-12": "2026-12-31"}
VALUES = {"op_prof": 0.1, "share_growth": 0.0, "ni": 10.0, "op": 5.0, "rev_growth": 0.1, "shares": 100.0}


def run(last_bar="2026-11-30", next_bar=("2026-12-31", 11.0), day="2026-11-30", sessions=SESSIONS, delisted=()):
    month = {"2026-11": (last_bar, 10.0, 1e7), "2026-10": ("2026-10-30", 9.0, 1e7), "2025-11": ("2025-11-28", 5.0, 1e7)}
    if next_bar:
        month["2026-12"] = (next_bar[0], next_bar[1], 1e7)
    coverage = {}
    eligible, gated = p4.month_rows("2026-11", {"X": {"cik": "1"}}, {"X": month}, {"X": month}, {"1": {day: VALUES}},
                                    {"1": (1, "A", "A")}, day, sessions=sessions, delisted=delisted, coverage=coverage)
    return eligible, gated, coverage


def test_an_early_last_bar_is_stale_and_counted():
    eligible, gated, coverage = run(last_bar="2026-11-20", next_bar=None)
    assert eligible == {} and gated == {} and coverage["stale"] == ["X"]


def test_a_shortened_month_end_session_is_valid():
    eligible, _, _ = run(last_bar="2026-11-27", day="2026-11-27",
                         sessions={**SESSIONS, "2026-11": "2026-11-27"})
    assert eligible["X"] == 11.0 / 10.0 - 1


def test_missing_or_early_next_month_price_is_unresolved():
    for next_bar in (None, ("2026-12-08", 3.0)):
        eligible, gated, coverage = run(next_bar=next_bar)
        assert eligible["X"] is None and gated["X"]["ret"] is None and coverage["unresolved"] == ["X"]


def test_a_verified_delisting_exits_at_its_last_price():
    eligible, _, coverage = run(next_bar=("2026-12-08", 3.0), delisted={"X"})
    assert eligible["X"] == 3.0 / 10.0 - 1 and coverage["unresolved"] == []


def test_the_frozen_backtest_path_is_unchanged():
    eligible, _, _ = run(last_bar="2026-11-20", next_bar=None, sessions=None)
    assert eligible["X"] == 0.0


def test_evaluation_drops_unresolved_returns_from_every_average():
    random.seed(1)
    gated = {f"S{i}": {"industry": "I", "ret": 0.01, "parts": {k: random.random() for k in p4.PARTS}} for i in range(120)}
    gated["S0"]["ret"] = gated["S1"]["ret"] = None
    out = p4.evaluate_month({s: v["ret"] for s, v in gated.items()}, gated)
    assert (out["ranked"], out["eligible"], out["unresolved"]) == (120, 120, 2)
    assert abs(out["universe"] - 0.01) < 1e-12 and abs(out["top20"] - 0.01) < 1e-12
