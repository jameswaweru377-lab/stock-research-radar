from datetime import date, datetime, timezone
import unittest

from quant.ranked_security import Security, SymbolWindow, IdentityIndex
from quant.pit_returns import ListingWindow

def d(s):
    return date.fromisoformat(s)

def at(s):
    return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)

def security(sid, cik, cls, start, end=None):
    return Security(sid, cik, cls, ListingWindow(sid, d(start), d(end) if end else None), "SEC + exchange")

def symbol(sid, start, end=None, known="2020-01-01T00:00:00", ticker="XYZ"):
    return SymbolWindow(sid, ticker, "XNYS", d(start), d(end) if end else None, at(known), "exchange", "verified")

class SecurityTests(unittest.TestCase):
    def test_recycled_ticker_keeps_old_owner_and_active_series(self):
        rows = [security("old", "1", "common", "2021-01-01", "2022-12-30"),
                security("active", "2", "class-a", "2023-01-03")]
        index = IdentityIndex(rows, [symbol("old", "2021-01-01", "2022-12-30"), symbol("active", "2023-01-03")])
        self.assertEqual(index.resolve("XYZ", "XNYS", d("2022-12-01"), at("2022-12-02T00:00:00")).security_id, "old")
        self.assertEqual(index.resolve("XYZ", "XNYS", d("2024-01-02"), at("2024-01-03T00:00:00")).security_id, "active")
        self.assertIsNone(index.securities["active"].listing.last_session)
        self.assertEqual(index.securities["old"].cik, "0000000001")
        self.assertEqual(index.securities["active"].cik, "0000000002")
        self.assertEqual(index.recycled_symbols()[0]["security_ids"], ["active", "old"])

    def test_two_delisted_owners_and_same_cik_different_class_are_separate(self):
        rows = [security("old", "1", "Class A", "2020-01-01", "2022-12-30"),
                security("new", "2", "Common", "2023-01-03", "2025-12-31"),
                security("class-b", "2", "Class B", "2023-01-03", "2025-12-31")]
        index = IdentityIndex(rows, [symbol("old", "2020-01-01", "2022-12-30"),
                                    symbol("new", "2023-01-03", "2025-12-31"),
                                    symbol("class-b", "2023-01-03", "2025-12-31", ticker="XYZ.B")])
        self.assertEqual(index.securities["new"].cik, index.securities["class-b"].cik)
        self.assertEqual(index.securities["class-b"].share_class, "class-b")
        self.assertEqual(index.resolve("XYZ", "XNYS", d("2024-01-02"), at("2024-01-03T00:00:00")).security_id, "new")
        self.assertEqual(index.resolve("XYZ.B", "XNYS", d("2024-01-02"), at("2024-01-03T00:00:00")).security_id, "class-b")

    def test_overlapping_and_late_claims_never_guess(self):
        rows = [security("a", "1", "common", "2020-01-01"), security("b", "2", "common", "2020-01-01")]
        index = IdentityIndex(rows, [symbol("a", "2020-01-01"), symbol("b", "2020-01-01", known="2024-01-05T00:00:00")])
        self.assertEqual(index.resolve("XYZ", "XNYS", d("2024-01-02"), at("2024-01-04T00:00:00")).security_id, "a")
        self.assertEqual(index.resolve("XYZ", "XNYS", d("2024-01-02"), at("2024-01-06T00:00:00")).reason, "ambiguous_security_mapping")
        self.assertEqual(index.resolve("XYZ", "XNAS", d("2024-01-02"), at("2024-01-06T00:00:00")).reason, "unverified_security_mapping")

    def test_does_not_rekey_corrected_boundary_or_accept_outside_alias(self):
        a = security("permanent", "1", "common", "2020-01-01")
        b = security("permanent", "1", "common", "2020-02-01")
        self.assertEqual(a.security_id, b.security_id)
        with self.assertRaises(ValueError):
            IdentityIndex([b], [symbol("permanent", "2020-01-01")])
