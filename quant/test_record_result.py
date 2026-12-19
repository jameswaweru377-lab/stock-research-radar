from quant.record_result import card

def period(events, months, mean, t):
    return {"events": events, "months": months, "monthly": {"mean": mean, "t": t}}

def test_card_text_from_the_drift_numbers():
    report = {"run_date": "2026-12-18", "status": "none",
              "summary": {"test": period(1446, 48, -0.00395, -0.74), "forward": period(506, 11, -0.0111, -1.08)}}
    name, row = card("drift", report)
    assert name == "After a big good results day" and row["verdict"] == "none"
    assert "1,446 jumps, behind SPY by about 0.4% over 20 trading days (t −0.7, after costs)" in row["result"]
    assert "11 months, 506 jumps): behind SPY by about 1.1% over 20 trading days (t −1.1, after costs)" in row["result"]

def test_ahead_and_missing_months():
    report = {"run_date": "2027-01-08", "status": "weak",
              "summary": {"test": period(900, 48, 0.0052, 2.4), "forward": period(0, 0, None, None)}}
    _, row = card("highs", report)
    assert "ahead of the average stock by about 0.5% over 20 trading days (t 2.4, after costs)" in row["result"] and "too few months to measure" in row["result"]

def test_calm_card_names_both_kinds_of_market():
    from quant.record_result import calm_card
    g = lambda m, t: {"n": 30, "mean": m, "t": t}
    report = {"run_date": "2027-01-09", "status": "weak", "groups": {"test": {"calm": g(0.004, 2.1), "stressed": g(0.002, 0.9)}, "forward": {"calm": g(0.001, 0.4), "stressed": g(-0.003, -0.8)}}}
    name, row = calm_card(report)
    assert name == "Ranked in calm and stressed markets"
    assert "Calm months, 2021–2025: ahead of the average stock by about 0.4% a month (t 2.1" in row["result"] and "stressed: behind the average stock by about 0.3%" in row["result"]

def test_no_t_is_shown_for_a_short_calm_sample():
    from quant.record_result import calm_card
    g = lambda n, t: {"n": n, "mean": 0.028, "t": t}
    report = {"run_date": "2027-01-09", "status": "weak", "groups": {"test": {"calm": g(8, 0.8), "stressed": g(40, 3.1)}, "forward": {"calm": g(4, 18.7), "stressed": g(7, 0.5)}}}
    _, row = calm_card(report)
    assert "18.7" not in row["result"] and "too few months to judge" in row["result"]
    assert "too few months" in row["sure"] and "3.1 stressed" in row["sure"]
