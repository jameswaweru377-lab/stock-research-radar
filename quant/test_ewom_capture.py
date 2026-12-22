from datetime import datetime
from io import BytesIO
import json
from pathlib import Path
from types import SimpleNamespace
from urllib.error import HTTPError

import pytest

from quant import ewom_capture as c, ewom_live

SHA = "a" * 40
ASOF = "2026-12-31"
CAPTURED = datetime.fromisoformat("2027-01-03T07:23:17+00:00")
SEC = "https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm"


def example(evidence=None):
    report = {"version": 2, "asof": ASOF, "month": "2026-12", "code": SHA[:7],
              "generatedAt": "2027-01-03T07:23:16+00:00", "order": ["B", "A"],
              "selectedTop": ["B"], "scoreOrder": ["A", "B"], "rows": {"A": {"score": 100.0}}}
    payload = c.make_capture(report, {"A": .9234567891234567, "B": .92345671234},
                             {"A": {"cik": "320193", "tickers": ["A"], "exchanges": ["Nasdaq"]},
                              "B": {"cik": "1045810"}},
                             {"A": {"2026-12": (ASOF, 100, 5000001.25)}, "B": {"2026-12": ("2026-12-30", 50, 999)}, "SPY": {"2026-12": (ASOF, 500, 999)}},
                             implementation_commit=SHA, run_id="123", run_attempt="2",
                             captured_at=CAPTURED, price_end="2027-01-02", identity_evidence=evidence)
    return report, payload


def evidence(**overrides):
    return {"A": {"cik": "320193", "shareClass": "Common Stock", "exchangeMic": "XNAS",
                  "decisionSession": ASOF, "knownAt": "2026-11-03T13:05:15Z",
                  "source": SEC, "status": "verified", **overrides}}


def test_capture_preserves_latest_contract_and_writes_once(tmp_path):
    report, payload = example()
    latest = tmp_path / "ewom-latest.json"
    ewom_live.write_latest_report(tmp_path, report)
    prior = latest.read_bytes()
    assert json.loads(prior) == report
    assert "captured_at" not in json.loads(prior)
    sidecar = c.write_capture(tmp_path, payload)
    assert sidecar == tmp_path / "captures" / f"123-2-{SHA}.json"
    assert latest.read_bytes() == prior
    assert payload["order"] == report["order"] and payload["selectedTop"] == ["B"]
    assert payload["scoreOrder"] == ["A", "B"]
    assert payload["decision_close_at"] == "2026-12-31T16:00:00-05:00"
    assert payload["captured_at"] == CAPTURED.isoformat()
    assert payload["rows"]["A"]["exactComposite"] == "0.9234567891234567"
    assert payload["rows"]["A"]["selectionDollarVolume"] == 5000001.25
    assert payload["rows"]["B"]["selectionDollarVolume"] is None
    assert payload["price_source"]["ranking_adjustment"] == "all"
    assert (payload["schema_version"], payload["rule_version"]) == (1, 2)
    with pytest.raises(FileExistsError):
        c.write_capture(tmp_path, payload)


def test_unverified_current_ticker_metadata_is_not_history():
    _, payload = example()
    row = payload["rows"]["A"]
    assert row["scoreInputCik"] == "0000320193"
    for field in ("cik", "shareClassEvidence", "exchangeMic"):
        assert row[field] is None and row["identityReasons"][field]
    for wrong in ({'knownAt': '2027-01-01T10:00:00Z'}, {'cik': '1045810'},
                  {'decisionSession': '2026-12-30'}, {'status': 'unverified'}):
        assert example(evidence(**wrong))[1]["rows"]["A"]["cik"] is None
    row = example(evidence())[1]["rows"]["A"]
    assert row["cik"] == "0000320193" and row["exchangeMic"] == "XNAS"
    assert row["shareClassEvidence"]["source"] == SEC and row["identityReasons"] == {}


def test_decision_uses_dated_calendar_and_requires_real_spy_mark():
    assert c.decision_close("2027-05-28", {"2027-05": ("2027-05-28", 100, 10)}).isoformat() == "2027-05-28T16:00:00-04:00"
    assert c.decision_close("2026-11-30", {"2026-11": ("2026-11-30", 100, 10)}).isoformat() == "2026-11-30T16:00:00-05:00"
    with pytest.raises(ValueError):
        c.decision_close("2026-11-27", {"2026-11": ("2026-11-27", 100, 10)})
    with pytest.raises(ValueError):
        c.decision_close(ASOF, {})


def test_commit_must_come_from_checkout_not_a_short_or_stale_env_value(monkeypatch):
    monkeypatch.setattr(c.subprocess, "run", lambda *a, **k: SimpleNamespace(stdout=SHA+"\n"))
    assert c.verified_commit(SHA) == SHA
    with pytest.raises(ValueError):
        c.verified_commit("b"*40)
    monkeypatch.setattr(c.subprocess, "run", lambda *a, **k: SimpleNamespace(stdout=SHA[:7]))
    with pytest.raises(ValueError):
        c.verified_commit(None)


def test_r2_mirror_put_only_for_missing_content_address(tmp_path):
    file = c.write_capture(tmp_path, example()[1])
    calls = []
    def first(request, *, timeout):
        calls.append((request.method, request.full_url))
        if request.method == "GET":
            raise HTTPError(request.full_url, 404, "not found", {}, None)
        assert request.data == file.read_bytes()
        return BytesIO(b'{"success":true}')
    key = c.mirror_capture(file, "b"*32, "token", fetch=first)
    assert key.startswith(f"ewom/captures/123/2/{SHA}/")
    assert [method for method, _ in calls] == ["GET", "PUT"]
    calls.clear()
    def exists(request, *, timeout):
        calls.append(request.method)
        return BytesIO(file.read_bytes())
    assert c.mirror_capture(file, "b"*32, "token", fetch=exists) == key
    assert calls == ["GET"]
    def wrong(request, *, timeout):
        assert request.method == "GET"
        return BytesIO(b"unexpected content")
    with pytest.raises(ValueError):
        c.mirror_capture(file, "b"*32, "token", fetch=wrong)



def test_r2_read_failure_never_attempts_put(tmp_path):
    file = c.write_capture(tmp_path, example()[1])
    def forbidden(request, *, timeout):
        assert request.method == "GET"
        raise HTTPError(request.full_url, 403, "forbidden", {}, None)
    with pytest.raises(HTTPError, match="403"):
        c.mirror_capture(file, "b"*32, "token", fetch=forbidden)


def test_new_policy_captures_raw_turnover_and_preserves_v2():
    report, original = example()
    assert original["rule_version"] == 2
    report["evidenceVersion"] = "asof-v3"
    adj = {"SPY": {"2026-12": (ASOF, 500, 999)}, "A": {"2026-12": (ASOF, 4, 10**7)}}
    raw = {"A": {"2026-12": (ASOF, 8, 20**6)}}
    saved = c.make_capture(report, {"A": .9, "B": .8}, {}, adj, raw_marks=raw,
                           implementation_commit=SHA, run_id="123", run_attempt="2",
                           captured_at=CAPTURED, price_end="2027-01-02")
    assert saved["rule_version"] == 3
    assert saved["rows"]["A"]["selectionDollarVolume"] == 20**6
    assert saved["rows"]["B"]["selectionDollarVolume"] is None
