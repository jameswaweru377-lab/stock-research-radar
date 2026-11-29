import unittest

from quant.analyst_report import instant, report


def forecast(key, published):
    return {"event_key": key * 64, "symbol": "TEST", "available_at": published + "T14:00:00Z",
            "observed_at": published + "T14:00:00Z", "published_day": published, "status": "verified",
            "target": 120, "currency": "USD", "sessions": [
                {"day": "2024-02-01", "completed_at": "2024-02-01T21:00:00Z",
                 "close": 100, "benchmark_close": 400, "share_factor": 1},
                {"day": "2025-02-03", "completed_at": "2025-02-03T21:00:00Z",
                 "close": 120, "benchmark_close": 440, "share_factor": 1},
            ]}


class AnalystReportTests(unittest.TestCase):
    def test_holdout_excludes_conflicts_and_future_evidence(self):
        verified = forecast("a", "2024-02-02")
        conflicted = forecast("b", "2024-02-02")
        data = {"holdout_start": "2024-02-01T00:00:00Z", "forecasts": [
            verified, conflicted, {**conflicted, "status": "conflict"},
            {**verified, "status": "conflict", "observed_at": "2028-01-01T00:00:00Z"},
        ]}
        result = report(data, instant("2025-02-10T00:00:00Z"))
        self.assertEqual(result["evaluated_events"], 1)
        self.assertEqual(result["excluded_events"], 1)
        result = result["cohorts"]["holdout"]["365"]
        self.assertEqual(result["target_accuracy"]["evaluated"], 1)
        self.assertIsNone(result["target_accuracy"]["rate"])
        self.assertEqual(result["excess_return"]["mean"], "0.1")

    def test_development_does_not_use_holdout_prices(self):
        result = report({"holdout_start": "2024-12-31T00:00:00Z",
                         "forecasts": [forecast("a", "2024-02-02")]}, instant("2025-02-10T00:00:00Z"))
        self.assertNotIn("365", result["cohorts"]["development"])
        self.assertEqual(result["pending_windows"], 1)
