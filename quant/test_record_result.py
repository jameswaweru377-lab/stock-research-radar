from quant.record_result import card

def period(events, months, mean, t):
    return {"events": events, "months": months, "monthly": {"mean": mean, "t": t}}

def test_card_text_from_the_drift_numbers():
    report = {"run_date": "2026-12-18", "status": "none",
              "summary": {"test": period(1446, 48, -0.00395, -0.74), "forward": period(506, 11, -0.0111, -1.08)}}
    name, row = card("drift", report)
    assert name == "After a big good results day" and row["verdict"] == "none"
    assert "1,446 jumps, behind SPY by about 0.4% a month (t −0.7" in row["result"]
    assert "11 months, 506 jumps): behind SPY by about 1.1% a month (t −1.1" in row["result"]

def test_ahead_and_missing_months():
    report = {"run_date": "2027-01-08", "status": "weak",
              "summary": {"test": period(900, 48, 0.0052, 2.4), "forward": period(0, 0, None, None)}}
    _, row = card("highs", report)
    assert "ahead of the average stock by about 0.5% a month (t 2.4" in row["result"] and "too few months to measure" in row["result"]
