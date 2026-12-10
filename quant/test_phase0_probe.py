import unittest

from quant.phase0_probe import probe_concepts, probe_delisted, probe_news


class Phase0ProbeTests(unittest.TestCase):
    def test_delisted_share_counts_only_names_with_bars(self):
        def fake(url, headers):
            if "AAA" in url:
                return {"bars": {"AAA": [{"t": "2018-01-02T05:00:00Z"}, {"t": "2019-06-03T04:00:00Z"}]}}
            return {"bars": {}} if "BBB" in url else {"_error": "HTTP 403"}
        out = probe_delisted({}, ["AAA", "BBB", "CCC"], fetch=fake)
        self.assertAlmostEqual(out["share_with_bars"], 1 / 3)
        self.assertEqual(out["detail"]["AAA"]["last"], "2019-06-03")
        self.assertEqual(out["detail"]["CCC"]["error"], "HTTP 403")

    def test_concept_counts_distinct_filers_and_marks_failures_unknown(self):
        def fake(url, headers):
            if "CY2011" in url:
                return {"_error": "HTTP 404"}
            return {"data": [{"cik": 1}, {"cik": 1}, {"cik": 2}]}
        out = probe_concepts({}, [2010, 2011], tags=["Assets", "GrossProfit"], fetch=fake)
        self.assertEqual(out["Assets"]["2010"], 2)
        self.assertIsNone(out["GrossProfit"]["2011"])

    def test_news_depth_reports_counts(self):
        out = probe_news({}, fetch=lambda url, headers: {"news": [{}] * 3})
        self.assertEqual(out["AAPL"]["2015"], 3)


if __name__ == "__main__":
    unittest.main()
