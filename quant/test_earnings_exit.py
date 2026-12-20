from datetime import time

import pytest

from quant import costs
from quant.earnings_exit import (benefits, find_sales, reaction_day, reaction_table, results_events,
                                 simulate_with_sales, submission_blocks)

DAYS = ["2024-01-31", "2024-02-01", "2024-02-02", "2024-02-05", "2024-02-06", "2024-02-29", "2024-03-01"]


def test_results_events_keeps_only_item_2_02():
    main = {"filings": {"recent": {"form": ["8-K", "8-K", "10-Q", "8-K/A"], "filingDate": ["2024-02-01", "2024-02-02", "2024-02-03", "2024-02-04"],
                                   "acceptanceDateTime": ["2024-02-01T16:05:00.000Z", "2024-02-02T08:00:00.000Z", "", "2024-02-04T09:00:00.000Z"],
                                   "items": ["2.02,9.01", "5.02", "", "2.02"]}}}
    extra = {"form": ["8-K"], "filingDate": ["2019-05-01"], "acceptanceDateTime": ["2019-05-01T07:00:00.000Z"], "items": ["2.02"]}
    ev = results_events(submission_blocks(main, [extra]))
    assert ev == [("2019-05-01", "2019-05-01T07:00:00.000Z"), ("2024-02-01", "2024-02-01T16:05:00.000Z"), ("2024-02-04", "2024-02-04T09:00:00.000Z")]


def test_reaction_day_uses_utc_acceptance_and_not_the_filing_date():
    # 16:05Z is 11:05 ET in February, not an after-close filing.
    assert reaction_day(DAYS, "2024-02-01", "2024-02-01T16:05:00.000Z") == "2024-02-01"
    # Apple 10-Q 0000320193-24-000006: 18:03:38 ET on Feb 1, filed Feb 2.
    assert reaction_day(DAYS, "2024-02-02", "2024-02-01T23:03:38.000Z") == "2024-02-02"
    assert reaction_day(DAYS, "2024-02-01", "2024-02-01T21:00:00Z") == "2024-02-02"
    assert reaction_day(DAYS, "2024-02-01", "2024-02-01T20:59:59Z") == "2024-02-01"
    assert reaction_day(DAYS, "2024-02-03", "2024-02-03T09:00:00.000Z") == "2024-02-05"


def test_reaction_day_verified_daylight_time_and_rollover_samples():
    # NVIDIA Item 2.02 0001045810-24-000113: 16:21:29 ET in May.
    assert reaction_day(["2024-05-22", "2024-05-23"], "2024-05-22",
                        "2024-05-22T20:21:29.000Z") == "2024-05-23"
    # Apple 10-Q 0000320193-26-000020: 06:01:02 ET on July 31.
    assert reaction_day(["2026-07-31", "2026-08-03"], "2026-07-31",
                        "2026-07-31T10:01:02.000Z") == "2026-07-31"
    # Apple 8-K 0001140361-25-025275: 21:18:13 ET July 8 despite July 9 in UTC.
    assert reaction_day(["2025-07-08", "2025-07-09", "2025-07-10"], "2025-07-08",
                        "2025-07-09T01:18:13.000Z") == "2025-07-09"
    assert reaction_day(["2025-07-08", "2025-07-09"], "2025-07-09",
                        "2025-07-08T21:18:13-04:00") == "2025-07-09"


def test_reaction_day_never_claims_an_early_closed_session():
    days = ["2024-11-27", "2024-11-29", "2024-12-02"]
    assert reaction_day(days, "2024-11-29", "2024-11-29T17:59:59Z") == "2024-11-29"
    assert reaction_day(days, "2024-11-29", "2024-11-29T18:00:00Z") == "2024-12-02"
    assert reaction_day(days, "2024-11-27", "2024-11-27T18:00:00Z",
                        session_closes={"2024-11-27": time(13)}) == "2024-11-29"


@pytest.mark.parametrize("stamp", ["", None, 123, "nonsense", "2024-02-01", "2024-02-01T08:30:00",
                                  "2024-02-31T17:00:00Z"])
def test_missing_or_malformed_acceptance_stays_unknown(stamp):
    assert reaction_day(DAYS, "2024-02-01", stamp) is None


def daily(closes):
    return (DAYS, dict(zip(DAYS, closes)))


def test_find_sales_sells_at_reaction_close_after_a_big_drop():
    months, end = ["2024-01", "2024-02"], {"2024-01": "2024-01-31", "2024-02": "2024-02-29"}
    px = {"BAD": daily([100, 100, 80, 78, 75, 70, 70]), "OK": daily([100, 100, 97, 98, 99, 101, 101])}
    ev = {"BAD": [("2024-02-01", "2024-02-01T21:05:00.000Z")], "OK": [("2024-02-01", "2024-02-01T21:05:00.000Z")]}
    sales, seen = find_sales(months, end, {"2024-01": ["BAD", "OK"]}, px, ev)
    assert list(sales) == [("2024-01", "BAD")]
    s = sales[("2024-01", "BAD")]
    assert s["reaction_day"] == "2024-02-02" and s["sale_day"] == "2024-02-02"
    assert abs(s["reaction"] + 0.20) < 1e-12 and abs(s["to_sale"] + 0.20) < 1e-12 and abs(s["after_sale"] - (70 / 80 - 1)) < 1e-12
    assert len(seen) == 2
    later, _ = find_sales(months, end, {"2024-01": ["BAD"]}, px, ev, lag=1)
    assert later[("2024-01", "BAD")]["sale_day"] == "2024-02-05"
    none, _ = find_sales(months, end, {"2024-01": ["BAD"]}, px, ev, threshold=-0.25)
    assert none == {}


def test_simulation_charges_the_sale_and_does_not_charge_it_again_at_month_end():
    order = [f"S{i}" for i in range(costs.TOP)]
    data = {"2024-01": {"order": order, "ret": {s: 0.0 for s in order}, "dv": {s: 200e6 for s in order}},
            "2024-02": {"order": order, "ret": {s: 0.0 for s in order}, "dv": {s: 200e6 for s in order}}}
    sale = {("2024-01", "S0"): {"month": "2024-01", "symbol": "S0", "to_sale": -0.2, "after_sale": -0.1}}
    base = costs.simulate(["2024-01", "2024-02"], data, "buffer")
    rule = simulate_with_sales(["2024-01", "2024-02"], data, sale)
    one = costs.one_way_cost(200e6)
    assert abs(rule[0]["gross"] - ((0.8 * (1 - one) - 1) / costs.TOP)) < 1e-12
    assert rule[0]["sold"] == ["S0"]
    # Next month S0 is bought back (still in the top 20): one buy cost, no sale cost.
    assert abs(rule[1]["cost"] - one / costs.TOP) < 1e-12 and base[1]["cost"] == 0
    b = benefits(sale, data)[0]["benefit"]
    assert abs(b - (0.1 - one)) < 1e-12


def test_reaction_table_buckets():
    t = reaction_table([{"reaction": -0.2, "after": -0.05}, {"reaction": -0.12, "after": 0.02}, {"reaction": 0.03, "after": 0.01}])
    assert t[0]["events"] == 1 and t[1]["events"] == 1 and t[4]["events"] == 1 and t[0]["after_mean"] == -0.05


def test_company_events_reads_main_and_extra_files(tmp_path):
    import json
    import zipfile
    from quant.phase6_earnings_exit import company_events
    path = tmp_path / "submissions.zip"
    main = {"filings": {"recent": {"form": ["8-K"], "filingDate": ["2024-02-01"], "acceptanceDateTime": ["2024-02-01T16:05:00.000Z"], "items": ["2.02"]},
                        "files": [{"name": "CIK0000000042-submissions-001.json"}]}}
    extra = {"form": ["8-K"], "filingDate": ["2015-02-01"], "acceptanceDateTime": ["2015-02-01T07:00:00.000Z"], "items": ["2.02,9.01"]}
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("CIK0000000042.json", json.dumps(main))
        z.writestr("CIK0000000042-submissions-001.json", json.dumps(extra))
    assert company_events(str(path), {"42", "7"}) == {"42": [("2015-02-01", "2015-02-01T07:00:00.000Z"), ("2024-02-01", "2024-02-01T16:05:00.000Z")]}
