from datetime import datetime, timezone
import unittest

from quant.historical_company_events import collect


class HistoricalCompanyEventTests(unittest.TestCase):
    def test_keeps_known_items_only_and_validates_cik(self):
        cik = "0000320193"
        now = datetime(2026, 11, 29, tzinfo=timezone.utc)
        recent = {
            "accessionNumber": ["0000320193-26-000001", "0000320193-26-000002", "0000320193-21-000003"],
            "form": ["8-K/A", "10-K", "8-K"],
            "acceptanceDateTime": ["2026-11-01T15:30:00Z", "2026-11-03T15:30:00Z", "2021-11-28T15:30:00Z"],
            "items": ["8.01, 2.02,2.02,9.01", "2.02", "2.02"],
        }
        payload = {"cik": 320193, "filings": {"recent": recent}}
        [(filing, items)] = list(collect(cik, payload, now))
        self.assertEqual(filing["form"], "8-K/A")
        self.assertEqual([row["item"] for row in items], ["2.02", "8.01"])
        with self.assertRaisesRegex(ValueError, "identity"):
            list(collect("0000000001", payload, now))
        payload["filings"]["recent"]["items"].pop()
        with self.assertRaises(ValueError):
            list(collect(cik, payload, now))

    def test_foreign_reports_use_form_level_categories_without_item_codes(self):
        cik = "0001015922"
        now = datetime(2026, 11, 29, tzinfo=timezone.utc)
        recent = {
            "accessionNumber": ["0001015922-26-000001", "0001015922-26-000002",
                                "0001015922-26-000003", "0001015922-26-000004"],
            "form": ["6-K/A", "20-F", "40-F", "8-K"],
            "acceptanceDateTime": ["2026-11-01T15:30:00Z"] * 4,
        }
        result = list(collect(cik, {"cik": 1015922, "filings": {"recent": recent}}, now))
        self.assertEqual([(f["form"], items[0]["item"]) for f, items in result],
                         [("6-K/A", "foreign-report"), ("20-F", "foreign-annual"),
                          ("40-F", "foreign-annual")])
