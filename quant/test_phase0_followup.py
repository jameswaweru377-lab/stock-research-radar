import unittest

from quant.phase0_followup import failed_endings, interest_tags, news_diagnostic


class FollowupTests(unittest.TestCase):
    def test_interest_tag_counts(self):
        out = interest_tags({}, years=(2024,), fetch=lambda url, h: {"data": [{"cik": 1}, {"cik": 2}]})
        self.assertEqual(out["InterestExpenseNonoperating"]["2024"], 2)

    def test_news_diagnostic_reports_shape_and_errors(self):
        out = news_diagnostic({}, fetch=lambda url, h: {"_error": "HTTP 403"} if "2015" in url else {"news": [{"created_at": "2024-11-02"}]})
        self.assertEqual(out["AAPL 2015-03-01"]["error"], "HTTP 403")
        self.assertEqual(out["all 2024-11-01"]["articles"], 1)

    def test_failed_endings_shows_collapse_ratio(self):
        bars = [{"t": f"2023-01-{d:02d}T05:00:00Z", "c": c} for d, c in zip(range(1, 8), [100, 90, 60, 20, 5, 2, 1])]
        out = failed_endings({}, fetch=lambda url, h: {"bars": {"SIVB": bars}})
        self.assertAlmostEqual(out["SIVB"]["last_vs_peak"], 0.01)


if __name__ == "__main__":
    unittest.main()
