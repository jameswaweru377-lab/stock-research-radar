"""Runs each scheduled test end to end on a small synthetic market (no network)."""
from datetime import date, timedelta
import random

from quant import phase8_events as p8
from quant import phase5_costs as p5

DAYS = [d.isoformat() for d in (date(2016, 1, 4) + timedelta(days=i) for i in range(3700)) if d.weekday() < 5]


def _market(seed=3):
    rng = random.Random(seed)
    closes, dvs = {}, {}
    for k in range(12):
        c, x = [], 50.0
        for _ in DAYS:
            x *= 1 + rng.gauss(0.0004, 0.02)
            c.append(x)
        closes[f"S{k}"], dvs[f"S{k}"] = c, [50e6] * len(DAYS)
    closes["SPY"] = [400 * (1.0003 ** i) for i in range(len(DAYS))]
    return closes, dvs


def _ctx():
    by_symbol = {f"S{k}": {"cik": f"{k + 1:010d}"} for k in range(12)}
    months = sorted({d[:7] for d in DAYS})
    ends = {m: max(d for d in DAYS if d[:7] == m) for m in months}
    raw = {s: {m: (ends[m], 100.0, 1e6) for m in months} for s in by_symbol}
    fundamentals = {r["cik"]: {ends[m]: {"shares": 5e7} for m in months} for r in by_symbol.values()}  # $5B each
    return {"by_symbol": by_symbol, "raw": raw, "fundamentals": fundamentals, "month_end_day": ends, "months": months, "sub_path": None}


def test_highs_and_drift_produce_events_with_costs(monkeypatch):
    closes, dvs = _market()
    ctx = _ctx()
    cap = p8.cap_lookup(ctx)
    highs = p8.run_highs(ctx, DAYS, closes, dvs, cap)
    assert highs and all({"day", "symbol", "excess"} <= set(e) for e in highs)
    # A results day with a 15% jump on S0, accepted before the close.
    i = 2000
    closes["S0"][i] = closes["S0"][i - 1] * 1.15
    monkeypatch.setattr(p8, "company_events", lambda sub, ciks: {"0000000001": [(DAYS[i], DAYS[i] + "T10:00:00.000Z")], "0000000002": [(DAYS[i], DAYS[i] + "T10:00:00.000Z")]})
    drift = p8.run_drift(ctx, DAYS, closes, dvs, cap)
    assert [e["symbol"] for e in drift] == ["S0"] and abs(drift[0]["reaction"] - 0.15) < 1e-9


def test_insider_runs_on_parsed_purchases(monkeypatch):
    closes, dvs = _market()
    ctx = _ctx()
    d = date.fromisoformat(DAYS[1500])
    monkeypatch.setattr(p8, "insider_quarters", lambda cache, agent: ["q"])
    monkeypatch.setattr(p8.ev, "insider_purchases", lambda path: {3: [(d, d, "a"), (d, d, "b"), (d, d, "c")], 999: [(d, d, "x")]})
    monkeypatch.setenv("SEC_USER_AGENT", "test test@example.com")
    found, companies = p8.run_insider(ctx, DAYS, closes, dvs, "cache")
    assert companies == 2 and [e["symbol"] for e in found] == ["S2"] and found[0]["day"] == d.isoformat()


def test_calm_runs_on_the_ranked_months(monkeypatch):
    closes, _ = _market()
    months = [m for m in sorted({x[:7] for x in DAYS}) if "2016-12" <= m <= p5.PERIODS["forward"][1]]
    ends = {m: max(x for x in DAYS if x[:7] <= m) for m in months}
    rng = random.Random(5)
    data = {m: {"order": [f"T{k}" for k in range(40)], "ret": {f"T{k}": rng.gauss(0.01, 0.03) for k in range(40)}, "universe": 0.0} for m in months}
    monkeypatch.setattr(p8.p3, "fetch_bars", lambda batch, headers, counter: {"SPY": [{"t": x, "c": c} for x, c in zip(DAYS, closes["SPY"])]})
    r = p8.run_calm({"months": months, "month_end_day": ends, "data": data, "alpaca": {}})
    assert set(r["groups"]) == {"development", "test", "forward", "all", "prospective"}
    # This synthetic market ends in 2026: later historical data must not
    # count as genuinely new evidence in either volatility regime.
    assert all(r["groups"]["prospective"][group]["n"] == 0 for group in ("calm", "stressed"))
    assert r["status"] in ("weak", "none")


def test_fetch_quarter_falls_back_to_the_newer_sec_folder():
    from urllib.error import HTTPError
    seen = []
    def fake(url, path, headers):
        seen.append(url)
        if "structureddata" in url:
            raise HTTPError(url, 404, "Not Found", {}, None)
        return path
    assert p8.fetch_quarter(2026, 2, "x.zip", "agent", fake) == "x.zip"
    assert "structureddata" in seen[0] and "datastandardsinnovation" in seen[1]


def test_fetch_quarter_raises_when_neither_folder_has_it():
    from urllib.error import HTTPError
    import pytest
    def missing(url, path, headers):
        raise HTTPError(url, 404, "Not Found", {}, None)
    with pytest.raises(HTTPError):
        p8.fetch_quarter(2030, 1, "x.zip", "agent", missing)
