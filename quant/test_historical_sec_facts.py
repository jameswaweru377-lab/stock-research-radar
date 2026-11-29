from decimal import Decimal
import io
import json
import unittest
from zipfile import ZipFile

from quant.historical_sec_facts import company_fact_rows, read_company_facts

CIK = "0000320193"
ACCESSION = "0000320193-24-000001"


class HistoricalSecFactsTests(unittest.TestCase):
    def test_currency_provenance_deduplication_and_conflicts(self):
        item = {"accn": ACCESSION, "form": "10-K", "end": "2024-09-30", "val": 100}
        units = {"USD": [
            item, item.copy(), {**item, "val": 110}, {**item, "form": "10-K/A"},
            {**item, "accn": "0000320193-24-000002"}, {**item, "val": True},
            {**item, "val": Decimal("0.00001")}, {**item, "val": Decimal("NaN")},
        ], "EUR": [{**item, "val": 150}]}
        payload = {"cik": 320193, "facts": {"us-gaap": {
            "Assets": {"units": units}, "NetIncomeLoss": {"units": {"USD": [item]}},
        }}}
        filings = [{"accession": ACCESSION, "cik": CIK, "form": "10-K"}]
        rows = list(company_fact_rows(CIK, payload, filings))
        self.assertEqual([row["amount_usd"] for row in rows], ["100", "110"])
        self.assertTrue(all(r["period_start"] == r["period_end"] for r in rows))
        self.assertFalse(list(company_fact_rows(CIK, payload, [{**filings[0], "cik": "0000000001"}])))
        with self.assertRaisesRegex(ValueError, "identity"):
            list(company_fact_rows("0000000001", payload, filings))

    def test_reads_only_requested_bulk_member_with_decimal_precision(self):
        data = io.BytesIO()
        with ZipFile(data, "w") as archive:
            archive.writestr(f"CIK{CIK}.json", '{"number": 42.125}')
            archive.writestr("unrelated.json", json.dumps({"cik": "wrong"}))
        with ZipFile(data) as archive:
            self.assertEqual(read_company_facts(archive, CIK)["number"], Decimal("42.125"))
            with self.assertRaises(KeyError):
                read_company_facts(archive, "0000000001")
