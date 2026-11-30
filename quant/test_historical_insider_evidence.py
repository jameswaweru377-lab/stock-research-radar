"""Synthetic fixtures matching the SEC quarterly insider transaction table schema."""
from datetime import datetime, timezone
from tempfile import TemporaryDirectory
from pathlib import Path
import unittest
from zipfile import ZipFile

from quant.historical_insider_evidence import collect_insider_evidence

CIK = "0000320193"
OTHER_CIK = "0000001234"
A1 = "0001193125-26-000001"
A2 = "0001193125-26-000002"
A3 = "0001193125-26-000003"
A4 = "0001193125-26-000004"
NOW = datetime(2026, 11, 30, 12, tzinfo=timezone.utc)

SUBMISSION_HEADER = "ACCESSION_NUMBER\tISSUERCIK\tDOCUMENT_TYPE\tFILING_DATE\tPERIOD_OF_REPORT"
TRANSACTION_HEADER = ("ACCESSION_NUMBER\tNONDERIV_TRANS_SK\tSECURITY_TITLE\tTRANS_DATE\t"
                      "TRANS_CODE\tTRANS_SHARES\tTRANS_PRICEPERSHARE\tTRANS_ACQUIRED_DISP_CD\t"
                      "SHRS_OWND_FOLWNG_TRANS\tDIRECT_INDIRECT_OWNERSHIP\tTRANS_PRICEPERSHARE_FN")
HOLDING_HEADER = ("ACCESSION_NUMBER\tNONDERIV_HOLDING_SK\tSECURITY_TITLE\t"
                  "SHRS_OWND_FOLWNG_TRANS\tDIRECT_INDIRECT_OWNERSHIP")


def submission(accession=A1, cik=CIK, form="4", filed="21-NOV-2026", report="20-NOV-2026"):
    return (accession, cik, form, filed, report)


def transaction(accession=A1, row="1", code="P", quantity="12.25", price="23.40", acquired="A",
                date="20-NOV-2026", shares_after="", footnote=""):
    return (accession, row, "Common stock", date, code, quantity, price, acquired, shares_after, "D", footnote)


class HistoricalInsiderEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.archive = Path(self.directory.name) / "2026q3_form345.zip"

    def make_archive(self, filings, transactions, holdings=()):
        with ZipFile(self.archive, "w") as archive:
            for name, header, rows in (
                ("SUBMISSION.tsv", SUBMISSION_HEADER, filings),
                ("NONDERIV_TRANS.tsv", TRANSACTION_HEADER, transactions),
                ("NONDERIV_HOLDING.tsv", HOLDING_HEADER, holdings),
            ):
                archive.writestr(name, header + "\n" + "\n".join("\t".join(row) for row in rows) + "\n")

    def collect(self):
        return collect_insider_evidence(self.archive, CIK, NOW)

    def test_joins_actual_non_derivative_reports_to_issuer_cik_and_accession(self):
        self.make_archive(
            [submission(), submission(A2, OTHER_CIK), submission(A3, form="3")],
            [transaction(shares_after="120.25", footnote="F1"), transaction(A2)],
            [(A3, "1", "Common stock", "100.00", "I")],
        )
        result = self.collect()
        [reported] = result["transactions"]
        self.assertEqual(reported["shares"], "12.25")
        self.assertEqual(reported["price_per_share"], "23.40")
        self.assertIsNone(reported["price_currency"])
        self.assertEqual(reported["shares_after"], "120.25")
        self.assertEqual(reported["transaction_code"], "P")
        self.assertEqual(reported["acquired_disposed"], "A")
        self.assertEqual(reported["transaction_date"], "2026-11-20")
        self.assertEqual(reported["filed"], "2026-11-21")
        self.assertEqual(reported["url"], "https://www.sec.gov/Archives/edgar/data/320193/000119312526000001/0001193125-26-000001-index.htm")
        self.assertTrue(reported["has_footnotes"])
        [holding] = result["holdings"]
        self.assertEqual(holding["form"], "3")
        self.assertEqual(holding["reported_shares"], "100.00")
        self.assertEqual(holding["report_date"], "2026-11-20")
        self.assertEqual(holding["ownership_code"], "I")
        self.assertIsNone(reported.get("trade_direction"))
        self.assertIn("not independently verified", result["reason"])

    def test_retains_as_filed_amendments_grants_and_missing_numeric_fields_without_summing(self):
        self.make_archive([submission(), submission(A2, form="4/A"), submission(A3, form="5")], [
            transaction(code="A", price="0.00"), transaction(A2, code="G", quantity="", price="", acquired="D"),
            transaction(A3, code="F", quantity="5", price="", acquired="D"),
        ])
        result = self.collect()
        self.assertEqual(len(result["transactions"]), 3)
        by_accession = {row["accession"]: row for row in result["transactions"]}
        self.assertEqual(by_accession[A1]["price_per_share"], "0.00")
        self.assertEqual(by_accession[A2]["form"], "4/A")
        self.assertEqual(by_accession[A2]["transaction_code"], "G")
        self.assertIsNone(by_accession[A2]["shares"])
        self.assertIsNone(by_accession[A3]["shares_after"])
        self.assertNotIn("net_purchases", result)
        self.assertIn("amendments", result["reason"])

    def test_invalid_and_future_rows_are_excluded_and_partial_not_zero(self):
        self.make_archive([submission(),
                           submission(A2, filed="01-DEC-2026", report="30-NOV-2026"),
                           submission(A3, filed="29-FEB-2026"),
                           submission(A4, form="3")], [
            transaction(row="1", price="NaN"), transaction(row="2", quantity="-2"),
            transaction(row="3", date="22-NOV-2026"), transaction(A2), transaction(A3), transaction(A4),
            transaction(row="4", acquired="X"),
        ])
        result = self.collect()
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["transactions"], [])
        self.assertIn("does not establish", result["reason"])

    def test_conflicting_accessions_and_row_keys_fail_closed(self):
        self.make_archive([submission(), submission(cik=OTHER_CIK)], [transaction()])
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.collect()
        self.make_archive([submission()], [transaction(), transaction(quantity="9999")])
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.collect()

    def test_missing_tables_malformed_cik_and_archive_members_are_rejected(self):
        self.make_archive([submission()], [])
        with self.assertRaises(ValueError):
            collect_insider_evidence(self.archive, "0", NOW)
        with ZipFile(self.archive, "w") as archive:
            archive.writestr("../SUBMISSION.tsv", SUBMISSION_HEADER)
        with self.assertRaises(ValueError):
            self.collect()

    def test_exact_duplicate_transaction_is_not_double_counted(self):
        self.make_archive([submission()], [transaction(), transaction()])
        self.assertEqual(len(self.collect()["transactions"]), 1)
