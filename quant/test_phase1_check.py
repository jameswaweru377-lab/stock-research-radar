from datetime import date
import unittest

from quant.phase1_check import build_panel


class Phase1CheckTests(unittest.TestCase):
    def test_build_panel_reads_submissions_partitions_and_facts_through_one_fetcher(self):
        cik = "0000000001"
        recent = {"accessionNumber": ["0000000001-22-000001"], "form": ["10-K"],
                  "acceptanceDateTime": ["2022-02-10T14:00:00.000Z"]}
        old = {"accessionNumber": ["0000000001-18-000001"], "form": ["10-K"],
               "acceptanceDateTime": ["2018-02-10T14:00:00.000Z"]}
        calls = []

        def get(url, agent):
            calls.append(url)
            if url.endswith(f"CIK{cik}.json") and "submissions" in url:
                return {"cik": 1, "filings": {"recent": recent, "files": [{"name": f"CIK{cik}-submissions-001.json"}]}}
            if "submissions-001" in url:
                return old
            return {"cik": 1, "facts": {"us-gaap": {"Assets": {"units": {"USD": [
                {"accn": "0000000001-18-000001", "form": "10-K", "end": "2017-12-31", "val": 100},
                {"accn": "0000000001-22-000001", "form": "10-K", "end": "2021-12-31", "val": 150}]}}}}}
        panel = build_panel(cik, "test agent@example", get)
        self.assertEqual(len(calls), 3)
        self.assertEqual(panel.inputs(date(2019, 1, 1))["Assets"]["value"], "100")
        self.assertEqual(panel.inputs(date(2022, 3, 1))["Assets"]["value"], "150")


if __name__ == "__main__":
    unittest.main()
