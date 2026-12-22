from datetime import date, timedelta
import io
import random
import zipfile

import pytest

from quant import events as ev


def test_forward_return_waits_for_the_window_and_keeps_a_delisted_last_close():
    c = [10, 11, 12, None, None]
    assert ev.forward_return(c, 0, 2) == pytest.approx(0.2)
    assert ev.forward_return(c, 0, 4) == pytest.approx(0.2)  # stopped trading after day 2
    assert ev.forward_return(c, 2, 4) is None  # window not finished
    assert ev.forward_return([None, 5, 6], 0, 1) is None


def test_panel_series_aligns_to_the_calendar():
    days = ["2024-01-02", "2024-01-03", "2024-01-04"]
    bars = [{"t": f"2024-01-0{d}T05:00:00Z", "c": 10.0 + d, "v": 100} for d in (2, 4)]
    close, dv = ev.panel_series(bars, days)
    assert close == [12.0, None, 14.0]
    assert dv == [0.0, None, 0.0]  # fewer than 15 bars of volume


def test_high_signals_need_a_full_year_and_a_quiet_spell():
    c = [100.0] * 300 + [101.0] + [100.0] * 30 + [102.0] + [100.0] * 70 + [103.0]
    hits = ev.high_signals(c)
    assert hits == [300, 402]  # 331 is a new high but only 31 days after the last one
    assert ev.high_signals([float(i) for i in range(1, 200)]) == []  # less than a year of history


def test_high_signals_use_no_future_prices():
    rng = random.Random(7)
    c = [100.0]
    for _ in range(1500):
        c.append(c[-1] * (1 + rng.gauss(0.0005, 0.02)))
    c[700:720] = [None] * 20
    full = ev.high_signals(c)
    for cut in (400, 800, 1200):
        assert ev.high_signals(c[:cut]) == [i for i in full if i < cut]


def test_insider_signal_on_the_third_insiders_filing_and_cooldown():
    d = lambda n: date(2024, 1, 1) + timedelta(days=n)
    rows = [(d(2), d(1), "a"), (d(5), d(4), "b"), (d(9), d(8), "b"), (d(12), d(10), "c"),
            (d(40), d(39), "d"), (d(41), d(40), "e"), (d(41), d(38), "f"), (d(130), d(120), "x"), (d(131), d(125), "y"), (d(132), d(126), "z")]
    assert ev.insider_signals(rows) == [d(12), d(130 + 2)]  # 40-41 fall inside the 90-day cooldown
    late = [(d(2), d(1), "a"), (d(3), d(2), "b"), (d(60), d(3), "c")]  # third purchase filed late
    assert ev.insider_signals(late) == []  # by day 60 the purchases are more than 30 days old


def test_insider_signals_use_no_later_filings():
    d = lambda n: date(2024, 1, 1) + timedelta(days=n)
    rows = [(d(2), d(1), "a"), (d(5), d(4), "b"), (d(12), d(10), "c")]
    assert ev.insider_signals(rows) == ev.insider_signals(rows + [(d(50), d(3), "q"), (d(51), d(49), "r")])[:1]


def _zip(tables):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, rows in tables.items():
            z.writestr(name, "\n".join("\t".join(r) for r in rows) + "\n")
    buf.seek(0)
    return buf


def test_insider_purchases_reads_form4_officer_and_director_buys_only():
    path = _zip({
        "SUBMISSION.tsv": [["ACCESSION_NUMBER", "FILING_DATE", "DOCUMENT_TYPE", "ISSUERCIK"],
                           ["1", "05-MAR-2024", "4", "320193"], ["2", "05-MAR-2024", "4/A", "320193"], ["3", "06-MAR-2024", "4", "320193"]],
        "REPORTINGOWNER.tsv": [["ACCESSION_NUMBER", "RPTOWNERCIK", "RPTOWNER_RELATIONSHIP"],
                               ["1", "111", "Director"], ["2", "222", "Officer"], ["3", "333", "TenPercentOwner"]],
        "NONDERIV_TRANS.tsv": [["ACCESSION_NUMBER", "TRANS_DATE", "TRANS_CODE", "TRANS_ACQUIRED_DISP_CD"],
                               ["1", "01-MAR-2024", "P", "A"], ["1", "02-MAR-2024", "S", "D"], ["2", "01-MAR-2024", "P", "A"], ["3", "01-MAR-2024", "P", "A"]],
    })
    assert ev.insider_purchases(path) == {320193: [(date(2024, 3, 5), date(2024, 3, 1), "111")]}


def _events(month_means, per=3):
    out = []
    for i, m in enumerate(month_means):
        y, mo = divmod(i, 12)
        for k in range(per):
            out.append({"day": f"{2022 + y}-{mo + 1:02d}-1{k}", "excess": m + 0.001 * (k - 1)})
    return out


def test_event_verdict_needs_test_strength_then_forward_evidence():
    rng = random.Random(1)
    fwd = lambda x: [{"day": f"2026-0{m}-10", "excess": x + 0.001 * m} for m in (1, 2, 3)]
    test = _events([0.01 + rng.gauss(0, 0.01) for _ in range(48)])
    early = ev.event_verdict(ev.event_summary(test + fwd(0.02)))
    assert early["pass_bar"] is True and early["status"] == "weak"  # passes, but too little forward evidence
    assert ev.event_verdict(ev.event_summary(test))["pass_bar"] is False  # no forward months yet
    flat = ev.event_summary(_events([rng.gauss(0, 0.01) for _ in range(48)]))
    assert ev.event_verdict(flat)["status"] in ("none", "weak")
    down = ev.event_summary(_events([-0.01 + rng.gauss(0, 0.005) for _ in range(48)]) + fwd(-0.02))
    assert ev.event_verdict(down)["status"] == "fell-back"


def test_calm_report_fixes_the_median_from_development_months_only():
    months = [f"2017-{i:02d}" for i in range(1, 13)] + [f"2018-{i:02d}" for i in range(1, 5)]
    periods = {"development": ("2017-01", "2017-04"), "test": ("2017-05", "2017-10"), "forward": ("2017-11", "2018-04")}
    vol = dict(zip(months, [0.1, 0.2, 0.3, 0.4] + [0.1, 0.5] * 6))
    gap = dict(zip(months, [0.0] * 4 + [0.01, 0.02, 0.015, 0.03, 0.012, 0.01] + [0.01, -0.02, 0.02, -0.01, 0.015, -0.03]))
    r = ev.calm_report(months, gap, vol, periods)
    assert r["median_vol"] == pytest.approx(0.25)
    assert r["groups"]["test"]["calm"]["n"] == 3 and r["groups"]["test"]["stressed"]["n"] == 3
    assert r["holds_in"] == ["calm"] and r["pass_bar"] is False and r["status"] == "weak"


def test_all_years_pools_every_event_but_does_not_decide():
    rng = random.Random(2)
    events = _events([0.01 + rng.gauss(0, 0.01) for _ in range(48)]) + [{"day": "2019-05-10", "excess": 0.5}, {"day": "2026-02-10", "excess": 0.02}]
    summary = ev.event_summary(events)
    assert summary["all"]["events"] == len(events) == sum(summary[p]["events"] for p in ev.EVENT_PERIODS)
    assert ev.event_verdict(summary)["status"] == ev.event_verdict({k: v for k, v in summary.items() if k != "all"})["status"]


def test_only_post_freeze_months_count_for_green_event_status():
    def rows(year, month_count):
        return [{"day": f"{year + i // 12}-{i % 12 + 1:02d}-10",
                 "excess": 0.02 + (i % 3) * 0.001}
                for i in range(month_count) for _ in range(3)]
    historical = rows(2022, 48) + rows(2026, 12)
    early = ev.event_summary(historical + rows(2027, 23))
    assert early["forward"]["months"] == 35
    assert early["prospective"]["months"] == 23
    assert ev.event_verdict(early)["pass_bar"] is True
    assert ev.event_verdict(early)["status"] == "weak"
    enough = ev.event_summary(historical + rows(2027, 24))
    assert enough["prospective"]["months"] == 24
    assert ev.event_verdict(enough)["status"] == "supported"
    assert ev.event_verdict({k: v for k, v in enough.items() if k != "prospective"})["status"] == "weak"


def test_calm_report_requires_24_new_months_per_regime():
    months = [f"{y}-{m:02d}" for y in range(2020, 2031) for m in range(1, 13)]
    vol = {m: 0.1 if i % 2 == 0 else 0.5 for i, m in enumerate(months)}
    gap = {m: 0.02 + (i % 5) * 0.001 for i, m in enumerate(months)}
    periods = {"development": ("2020-01", "2021-12"), "test": ("2022-01", "2025-12"),
               "forward": ("2026-01", "2030-10")}
    early = ev.calm_report(months, gap, vol, periods)
    assert early["groups"]["forward"]["calm"]["n"] >= 24
    assert early["groups"]["prospective"]["calm"]["n"] == 23
    assert early["status"] == "weak"
    periods["forward"] = ("2026-01", "2030-12")
    enough = ev.calm_report(months, gap, vol, periods)
    assert enough["groups"]["prospective"]["calm"]["n"] == 24
    assert enough["groups"]["prospective"]["stressed"]["n"] == 24
    assert enough["status"] == "supported"
