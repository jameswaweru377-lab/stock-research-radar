"""Share counts and raw prices must be on one split basis. Fixtures, not market data."""
from datetime import date
from decimal import Decimal

import pytest

from quant import phase4_test as p4
from quant import split_basis as sb

D = date.fromisoformat
ASOF = "2026-01-30"


def rows(*counts):
    """counts: (end, value, usable_from)."""
    base = [{"concept": c, "start": D("2024-01-01"), "end": D("2024-12-31"), "value": Decimal(v),
             "accession": "a", "form": "10-K", "usable_from": D("2025-02-20")}
            for c, v in (("Assets", 1000), ("NetIncomeLoss", 100), ("OperatingIncomeLoss", 120), ("Revenues", 500))]
    base.append({**base[0], "start": D("2025-09-30"), "end": D("2025-09-30"), "usable_from": D("2025-10-20"), "accession": "q"})
    return base + [{"concept": "EntityCommonStockSharesOutstanding", "start": D(end), "end": D(end), "value": Decimal(value),
                    "accession": "s" + usable, "form": "10-Q", "usable_from": D(usable)} for end, value, usable in counts]


def gated(counts, splits, price=80.0):
    values = p4.values_at(p4.snapshots_v2(rows(*counts)), D(ASOF))
    month = {"2026-01": (ASOF, price, 1e8), "2025-12": ("2025-12-31", price, 1e8), "2025-01": ("2025-01-31", price, 1e8)}
    _, out = p4.month_rows("2026-01", {"X": {"cik": "1"}}, {"X": month}, {"X": month}, {"1": {ASOF: values}},
                           {"1": (1, "A", "A")}, ASOF, splits=splits)
    return out["X"]


OLD = ("2024-10-18", 100, "2024-10-21")


@pytest.mark.parametrize("splits,new,growth", [
    ([("2025-11-17", 10.0)], 1000, 0.0),                             # 10-for-1
    ([("2025-11-17", 1.25)], 125, 0.0),                              # 5-for-4
    ([("2025-11-17", 0.1)], 10, 0.0),                                # reverse
    ([("2025-03-03", 2.0), ("2025-11-17", 3.0)], 600, 0.0),          # two splits
    ([("2025-11-17", 10.0)], 1100, 0.1),                             # real issuance after a split
    ([("2026-03-02", 10.0)], 100, 0.0),                              # not yet effective at the cutoff
])
def test_share_growth_and_cap_use_one_basis(splits, new, growth):
    out = gated([OLD, ("2025-12-01", new, "2025-12-05")], {"X": splits})
    assert out["parts"]["shares"] == pytest.approx(growth)
    assert out["cap"] == pytest.approx(80.0 * new)


def test_count_dated_before_a_split_is_carried_forward_for_market_value():
    out = gated([OLD, ("2025-10-17", 100, "2025-10-20")], {"X": [("2025-11-17", 10.0)]}, price=40.0)
    assert out["cap"] == pytest.approx(40.0 * 1000)
    assert out["parts"]["value"] == pytest.approx(100 / 40000)


@pytest.mark.parametrize("counts,splits", [
    # the older count was re-reported after the split: its basis cannot be told from the number
    ([("2024-10-18", 1000, "2025-12-05"), ("2025-12-01", 1000, "2025-12-05")], {"X": [("2025-11-17", 10.0)]}),
    # no split records for this symbol
    ([OLD, ("2025-12-01", 1000, "2025-12-05")], {}),
])
def test_unverifiable_basis_is_unavailable(counts, splits):
    out = gated(counts, splits)
    assert out["parts"]["shares"] is None
    if not splits:
        assert out["cap"] is None and out["parts"]["value"] is None


def test_two_counts_for_one_date_in_one_filing_are_ambiguous():
    out = gated([OLD, ("2025-12-01", 100, "2025-12-05"), ("2025-12-01", 40, "2025-12-05")], {"X": []})
    assert out["cap"] is None and out["parts"]["shares"] is None


def test_without_split_records_the_frozen_backtest_path_is_unchanged():
    out = gated([OLD, ("2025-12-01", 1000, "2025-12-05")], None)
    assert out["parts"]["shares"] == pytest.approx(9.0) and out["cap"] == pytest.approx(80000)


def test_split_records_are_paged_and_keyed_by_ex_date():
    pages = [{"corporate_actions": {"forward_splits": [{"symbol": "X", "ex_date": "2025-11-17", "new_rate": 10, "old_rate": 1}]},
              "next_page_token": "n"},
             {"corporate_actions": {"reverse_splits": [{"symbol": "Y", "ex_date": "2025-01-02", "new_rate": 1, "old_rate": 5}]},
              "next_page_token": None}]
    urls = []
    got = sb.fetch_splits(["X", "Y", "Z"], {}, "2024-01-01", "2026-01-30",
                          get=lambda url, headers: urls.append(url) or pages[len(urls) - 1], pause=0)
    assert got == {"X": [("2025-11-17", 10.0)], "Y": [("2025-01-02", 0.2)], "Z": []}
    assert "start=2024-01-01" in urls[0] and "page_token=n" in urls[1]
    with pytest.raises(KeyError):
        sb.fetch_splits(["X"], {}, "2024-01-01", "2026-01-30", get=lambda url, headers: {"message": "forbidden"}, pause=0)
