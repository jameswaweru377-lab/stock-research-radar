from datetime import date, datetime, timezone
from decimal import Decimal
import unittest

from quant.analyst_history import Forecast, Session, accuracy, evaluate, shadow_evidence
from quant.historical_sec import filing_rows


def instant(day):
    return datetime.fromisoformat(day + "T21:00:00+00:00")


class AnalystHistoryTests(unittest.TestCase):
    def test_split_adjustment_and_calendar_matching(self):
        forecast = Forecast("event", "TEST", instant("2024-02-03"), instant("2024-02-03"),
                            date(2024, 2, 3), Decimal(120), "USD", 90, "verified")
        sessions = [
            Session(date.fromisoformat(day), instant(day), Decimal(price), Decimal(spy), Decimal(factor))
            for day, price, spy, factor in [
                ("2024-02-02", 100, 400, 1), ("2024-05-03", 55, 420, 2), ("2025-02-03", 60, 440, 2),
            ]
        ]
        results = evaluate(forecast, sessions, instant("2025-02-03"))
        self.assertEqual(results["365"]["actual_on_forecast_share_basis"], 120)
        self.assertEqual(results["365"]["excess_return"], Decimal("0.10"))
        self.assertTrue(results["365"]["direction_hit"])
        self.assertNotIn("hit", results["90"])
        self.assertIn("hit", results["stated"])
        self.assertIn("missing", evaluate(forecast, sessions, instant("2025-02-02"))["365"])
        self.assertIn("missing", results["30"])

    def test_conflicts_and_future_observations_do_not_count(self):
        current = instant("2024-01-04")
        def call(key, day, status):
            return Forecast(key, "TEST", instant("2024-01-02"), instant(day),
                            date(2024, 1, 2), None, None, None, status)
        forecasts = [call("one", "2024-01-03", "verified")] * 2 + [
            call("two", "2024-01-03", "verified"),
            call("two", "2024-01-03", "conflict"),
            call("three", "2024-01-05", "verified"),
        ]
        self.assertEqual(shadow_evidence(forecasts, current), {"TEST": 1})
        self.assertFalse(evaluate(forecasts[-1], [], current))

    def test_accuracy_display_floor_and_coverage(self):
        self.assertIsNone(accuracy([{"hit": True}] * 4)["rate"])
        score = accuracy([{"hit": True}] * 5 + [{}])
        self.assertEqual((score["eligible"], score["evaluated"], score["rate"]), (6, 5, 1.0))
        self.assertLess(score["interval"][0], 1)


class SecFilingTests(unittest.TestCase):
    def test_rejects_mismatched_identity_and_filters_unknown_dates(self):
        payload = {"cik": 1, "filings": {"recent": {
            "accessionNumber": ["0000000001-24-123456", "0000000001-24-123457"],
            "form": ["10-K/A", "8-K"],
            "acceptanceDateTime": ["2024-01-01T01:00:00Z", "2024-01-01"],
        }}}
        now = datetime(2025, 1, 1, tzinfo=timezone.utc)
        self.assertEqual(len(list(filing_rows("0000000001", payload, now))), 1)
        with self.assertRaises(ValueError):
            list(filing_rows("0000000002", payload, now))
        payload["filings"]["recent"]["form"].pop()
        with self.assertRaises(ValueError):
            list(filing_rows("0000000001", payload, now))
