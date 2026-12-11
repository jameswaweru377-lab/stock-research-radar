import unittest

from quant.phase3_universe import match_assets, normalise_name, scan_submission


def company(cik, name, tickers=(), former=(), exchanges=()):
    return {"cik": cik, "name": name, "sic": "6021", "tickers": list(tickers), "exchanges": list(exchanges),
            "former_names": list(former), "periodic_reports": 3, "first_report": "2010-01-01", "last_report": "2020-01-01"}


class UniverseTests(unittest.TestCase):
    def test_normalise_name(self):
        self.assertEqual(normalise_name("Apple Inc. Common Stock"), "apple")
        self.assertEqual(normalise_name("AT&T Inc."), "at and t")
        self.assertEqual(normalise_name(None), "")

    def test_scan_requires_periodic_report(self):
        base = {"cik": 5, "name": "X", "filings": {"recent": {"form": ["8-K", "4"], "filingDate": ["2020-01-01"] * 2}}}
        self.assertIsNone(scan_submission(base))
        base["filings"]["recent"] = {"form": ["8-K", "10-K", "10-Q/A"], "filingDate": ["2020-01-01", "2020-02-01", "2021-05-01"]}
        row = scan_submission(base)
        self.assertEqual(row["cik"], "0000000005")
        self.assertEqual((row["periodic_reports"], row["first_report"], row["last_report"]), (2, "2020-02-01", "2021-05-01"))

    def test_assets_that_cannot_be_traded_are_not_linked(self):
        rows, _ = match_assets([company("1", "Apple Inc.", ["AAPL"]), company("2", "Blocked Corp", ["BLK"])],
                               [{"symbol": "AAPL", "name": "Apple Inc.", "status": "active", "tradable": True},
                                {"symbol": "BLK", "name": "Blocked Corp", "status": "active", "tradable": False}])
        by_cik = {r["cik"]: r for r in rows}
        self.assertEqual(by_cik["1"]["symbol"], "AAPL")
        self.assertIsNone(by_cik["2"]["symbol"])

    def test_matching_ticker_name_ambiguous_and_unmatched(self):
        companies = [company("1", "Apple Inc.", ["AAPL"]),
                     company("2", "Old Bank Corp", former=["Silicon Bancorp"]),
                     company("3", "Twin Co"), company("4", "Twin Holdings Inc"),
                     company("5", "Ghost Ltd")]
        assets = [{"symbol": "AAPL", "name": "Apple Inc. Common Stock", "status": "active"},
                  {"symbol": "OLDB", "name": "Silicon Bancorp Common Stock", "status": "inactive"},
                  {"symbol": "TW1", "name": "Twin Inc", "status": "inactive"}]
        rows, summary = match_assets(companies, assets)
        by_cik = {r["cik"]: r for r in rows}
        self.assertEqual((by_cik["1"]["symbol"], by_cik["1"]["match"]), ("AAPL", "ticker"))
        self.assertEqual((by_cik["2"]["symbol"], by_cik["2"]["status"]), ("OLDB", "inactive"))
        self.assertEqual(by_cik["3"]["status"], "unmatched")  # two companies share that normalised name: refuse
        self.assertEqual(by_cik["5"]["status"], "unmatched")
        self.assertEqual(summary["active_by_ticker"], 1)
        self.assertEqual(summary["inactive_by_name"], 1)


if __name__ == "__main__":
    unittest.main()
