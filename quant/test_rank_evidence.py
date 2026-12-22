from datetime import date, datetime
from math import isclose

from quant import phase4_test as ranks
from quant.point_in_time import usable_from
from quant.test_phase4_test import row


def test_revenue_revision_uses_same_decision_vintage():
    for amount in (110, 0, -10):
        rows = [row("Assets", "2025-12-31", "2025-12-31", 1000, "2026-02-10"),
                row("Revenues", "2024-01-01", "2024-12-31", 100, "2025-02-10"),
                row("Revenues", "2025-01-01", "2025-12-31", 120, "2026-02-10"),
                row("Revenues", "2024-01-01", "2024-12-31", amount, "2026-02-23", "10-K/A")]
        snaps = ranks.snapshots_v2(rows)
        friday, monday = [ranks.values_at(snaps, date(2026, 2, day)) for day in (20, 23)]
        assert isclose(friday["rev_growth"], .2)
        if amount > 0:
            assert isclose(monday["rev_growth"], 1/11)
        else:
            assert monday["rev_growth"] is None
        assert rows[-1]["accession"] in monday["revenue_accessions"]


def test_good_friday():
    assert usable_from(datetime.fromisoformat("2026-04-02T22:00:00Z")) == date(2026, 4, 6)


def test_raw_gate():
    d = "2026-11-30"
    for adj, raw, expected in ((4, 8, True), (8, 4, False), (8, None, False)):
        def marks(price):
            return {"S": {"2026-11": (d, price, 10**7)}} if price else {}
        eligible, _ = ranks.month_rows("2026-11", {"S": {"cik": 1}}, marks(adj), marks(raw),
                                       {}, {}, d, sessions={"2026-11": d})
        assert ("S" in eligible) == expected


def test_fallback_cohort():
    rows = {str(i): {"industry": "A" if i < 4 else "B", "parts": {"growth": i}} for i in range(9)}
    cohorts = ranks.rank_cohorts(rows)
    assert cohorts["0"]["growth"] == {"scope": "market", "n": 9, "fallback": True}
    assert cohorts["4"]["growth"] == {"scope": "industry", "n": 5, "fallback": False}


def test_ambiguous_current_ticker_is_withheld():
    from quant.ewom_live import unique_issuers
    rows = [{"symbol": "A", "cik": "1"}, {"symbol": "A", "cik": "2"}, {"symbol": "B", "cik": "3"}]
    for order in (rows, reversed(rows)):
        result, conflicts = unique_issuers(order)
        assert list(result) == ["B"] and conflicts == ["A"]


def test_ranked_trend_label_matches_the_two_prior_month_end_marks():
    from quant.ewom_live import SIGNAL_LABELS
    assert SIGNAL_LABELS["trend"] == "Price trend (11 months before the ranking month)"
