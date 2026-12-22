"""The inputs behind a published ranking are saved privately and tied to it by checksum."""
from datetime import date, datetime, timezone
from decimal import Decimal
import gzip
import hashlib
import json

import pytest

from quant import ewom_inputs as inputs
from quant import ewom_publish
from quant.test_ewom_publish import ACCOUNT, NOW, R2, TOKEN


def test_filings_keep_accession_and_acceptance_time_of_facts_in_use():
    at = datetime(2026, 11, 2, 21, 5, tzinfo=timezone.utc)
    fact = lambda accession, end: {"accession": accession, "end": date.fromisoformat(end), "concept": "Assets",
                                   "start": date.fromisoformat(end), "value": Decimal(1), "usable_from": date(2026, 11, 3)}
    got = inputs.filings_in_use([fact("new", "2026-09-30"), fact("old", "2020-12-31")],
                                {"new": {"accepted_at": at}, "old": {"accepted_at": at}}, "2026-11-30")
    assert got == [["new", at.isoformat()]]


def test_archive_is_reproducible_and_published_only_with_the_matching_file(tmp_path):
    path, digest = inputs.write(tmp_path, {"b": 2, "a": 1})
    assert json.loads(gzip.decompress(path.read_bytes())) == {"a": 1, "b": 2}
    assert inputs.write(tmp_path, {"a": 1, "b": 2})[1] == digest == hashlib.sha256(path.read_bytes()).hexdigest()
    report = tmp_path / "ewom-latest.json"
    report.write_text(json.dumps({"asof": "2026-11-30", "month": "2026-11", "inputsSha256": digest}))
    r2 = R2()
    receipt = ewom_publish.publish(report, ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW)
    assert receipt["inputsKey"] == f"ewom/inputs/{digest}.json.gz" and r2.objects[receipt["inputsKey"]] == path.read_bytes()
    path.write_bytes(b"other")
    with pytest.raises(ValueError):
        ewom_publish.publish(report, ACCOUNT, TOKEN, fetch=R2(), now=lambda: NOW)


def test_monthly_build_runs_end_to_end_on_stubbed_sources(tmp_path, monkeypatch):
    """No network or real data: proves the builder writes a report whose checksum matches its inputs record."""
    import io
    import sys
    from quant import ewom_live as live

    symbols = [f"S{chr(65 + i)}" for i in range(26)]
    last = live.last_complete_month(date.today())
    months = live.p3.month_list("2024-01", last)
    from quant.exchange_dates import month_end
    bars = {m: (month_end(m), 20.0 + n / 10, 1e8) for n, m in enumerate(months)}
    rows = [{"cik": str(i + 1), "symbol": s, "name": s, "sic": "1", "last_report": "2026"} for i, s in enumerate(symbols)]
    values = {"op_prof": 0.1, "share_growth": 0.0, "ni": 10.0, "op": 5.0, "rev_growth": 0.1, "shares": 1e9,
              "share_counts": ((1e9, date(2025, 10, 1), date(2025, 10, 20), False), None)}

    class Pool:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def imap_unordered(self, fn, jobs, chunksize=1):
            return [(cik, {day: values for day in days}) for cik, days in jobs]

    class Zip:
        def __init__(self, *a): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False

    stubs = {"download": lambda *a: "subs", "read_zip_member": lambda *a: "", "parse_sic_definitions": lambda *a: {},
             "industry_of": lambda *a: (1, "A", "Retail"), "read_companies": lambda *a: [], "alpaca_assets": lambda *a: [],
             "match_assets": lambda *a: (rows, {}), "Pool": Pool, "ZipFile": Zip, "read_submission": lambda *a: {},
             "filings_from_submissions": lambda *a: {}, "read_company_facts": lambda *a: {}, "fact_rows": lambda *a: []}
    for name, stub in stubs.items():
        monkeypatch.setattr(live, name, stub)
    monkeypatch.setattr(live.p3, "fetch_file", lambda *a: "facts")
    monkeypatch.setattr(live.p3, "price_caps", lambda *a: ({}, {}))
    monkeypatch.setattr(live.p3, "load_prices", lambda syms, *a: ({s: bars for s in syms}, 1))
    monkeypatch.setattr(live.split_basis, "fetch_splits", lambda syms, *a, **k: {s: [] for s in syms})
    monkeypatch.setattr(live.ewom_inputs, "file_sha256", lambda path: "0" * 64)
    monkeypatch.setenv("SEC_USER_AGENT", "test test@example.invalid")
    monkeypatch.setenv("ALPACA_API_KEY", "k")
    monkeypatch.setenv("ALPACA_API_SECRET", "s")
    monkeypatch.setattr(sys, "argv", ["ewom_live", "--cache", str(tmp_path / "c"), "--out", str(tmp_path / "o")])
    for name in ("PRICE_START", "PRICE_END", "ADJUSTMENT"):
        monkeypatch.setattr(live.p3, name, getattr(live.p3, name, None), raising=False)
    live.main()
    report = json.loads((tmp_path / "o" / "ewom-latest.json").read_text())
    saved = (tmp_path / "o" / inputs.NAME).read_bytes()
    assert report["inputsSha256"] == hashlib.sha256(saved).hexdigest()
    archive = json.loads(gzip.decompress(saved))
    assert archive["asof"] == report["asof"] and set(archive["splits"]) == set(symbols)
