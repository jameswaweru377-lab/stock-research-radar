from datetime import date
from decimal import Decimal
import random
import unittest

from quant import phase4_test as t


def row(concept, start, end, value, usable, form="10-K"):
    return {"concept": concept, "start": date.fromisoformat(start), "end": date.fromisoformat(end), "value": Decimal(value),
            "accession": "0000000000-24-" + usable.replace("-", "")[2:], "form": form, "usable_from": date.fromisoformat(usable)}


class V2Pieces(unittest.TestCase):
    def test_values_point_in_time_with_revenue_growth(self):
        rows = [row("Assets", "2022-12-31", "2022-12-31", 1000, "2023-02-15"),
                row("Revenues", "2022-01-01", "2022-12-31", 500, "2023-02-15"),
                row("NetIncomeLoss", "2022-01-01", "2022-12-31", 50, "2023-02-15"),
                row("OperatingIncomeLoss", "2022-01-01", "2022-12-31", 80, "2023-02-15"),
                row("Assets", "2023-12-31", "2023-12-31", 1100, "2024-02-15"),
                row("Revenues", "2023-01-01", "2023-12-31", 600, "2024-02-15"),
                row("NetIncomeLoss", "2023-01-01", "2023-12-31", -5, "2024-02-15"),
                row("OperatingIncomeLoss", "2023-01-01", "2023-12-31", 70, "2024-02-15")]
        snaps = t.snapshots_v2(rows)
        v = t.values_at(snaps, date(2023, 6, 30))
        self.assertEqual((v["ni"], v["op"], v["rev_growth"]), (50.0, 80.0, None))
        v = t.values_at(snaps, date(2024, 3, 31))
        self.assertAlmostEqual(v["rev_growth"], 0.2)
        self.assertEqual(v["ni"], -5.0)  # the newer loss is what an investor knew
        self.assertIsNone(t.values_at(snaps, date(2023, 2, 14)))

    def test_share_count_falls_back_to_weighted_average_for_multi_class_companies(self):
        base = [row("Assets", "2023-12-31", "2023-12-31", 1000, "2024-02-15"),
                row("Revenues", "2023-01-01", "2023-12-31", 500, "2024-02-15"),
                row("WeightedAverageNumberOfDilutedSharesOutstanding", "2023-10-01", "2023-12-31", 210, "2024-02-15"),
                row("WeightedAverageNumberOfDilutedSharesOutstanding", "2023-01-01", "2023-12-31", 205, "2024-02-15")]
        v = t.values_at(t.snapshots_v2(base), date(2024, 3, 31))
        self.assertEqual(v["shares"], 210.0)  # latest period, shortest span, when no cover-page count exists
        cover = base + [row("EntityCommonStockSharesOutstanding", "2024-02-01", "2024-02-01", 300, "2024-02-15")]
        v = t.values_at(t.snapshots_v2(cover), date(2024, 3, 31))
        self.assertEqual(v["shares"], 300.0)  # the cover-page count wins when it exists

    def test_prev_month(self):
        self.assertEqual(t.prev_month("2024-01"), "2023-12")
        self.assertEqual(t.prev_month("2024-03", 12), "2023-03")

    def test_required_parts_and_scoring(self):
        random.seed(3)
        stocks = {}
        for i in range(60):
            stocks[f"S{i}"] = {"industry": "I" + str(i % 3), "parts": {"profitability": random.random(), "growth": random.random(),
                               "value": random.random(), "trend": random.random(), "shares": random.random()}}
        stocks["NOVALUE"] = {"industry": "I0", "parts": {"profitability": 1, "growth": 1, "value": None, "trend": 1, "shares": 0}}
        stocks["THREE"] = {"industry": "I0", "parts": {"profitability": 1, "growth": None, "value": 1, "trend": 1, "shares": None}}
        out = t.score_v2(stocks)
        self.assertNotIn("NOVALUE", out)  # a required part is missing: not ranked, not averaged around
        self.assertNotIn("THREE", out)    # fewer than 4 of 5 parts
        self.assertEqual(len(out), 60)

    def test_month_rows_gate_losses(self):
        by_symbol = {"WIN": {"cik": "1"}, "LOSS": {"cik": "2"}}
        price = {"2024-01": ("2024-01-31", 10.0, 1e7), "2024-02": ("2024-02-29", 11.0, 1e7), "2023-12": ("2023-12-29", 9.0, 1e7), "2023-01": ("2023-01-31", 5.0, 1e7)}
        adj = {"WIN": price, "LOSS": price}
        vals = lambda ni: {"2024-01-31": {"op_prof": 0.1, "share_growth": 0.0, "ni": ni, "op": 5.0, "rev_growth": 0.1, "shares": 100.0}}
        fundamentals = {"1": vals(10.0), "2": vals(-1.0)}
        eligible, gated = t.month_rows("2024-01", by_symbol, adj, adj, fundamentals, {"1": (1, "A", "A"), "2": (1, "A", "A")}, "2024-01-31")
        self.assertEqual(sorted(eligible), ["LOSS", "WIN"])
        self.assertEqual(list(gated), ["WIN"])
        self.assertAlmostEqual(gated["WIN"]["parts"]["value"], 0.01)  # 10 / (10 * 100)
        self.assertAlmostEqual(gated["WIN"]["parts"]["trend"], 9.0 / 5.0 - 1)


if __name__ == "__main__":
    unittest.main()


class DataQuality(unittest.TestCase):
    def test_impossible_pe_is_treated_as_missing(self):
        by_symbol = {"ODD": {"cik": "1"}}
        price = {"2024-01": ("2024-01-31", 10.0, 1e7), "2024-02": ("2024-02-29", 11.0, 1e7), "2023-12": ("2023-12-29", 9.0, 1e7), "2023-01": ("2023-01-31", 5.0, 1e7)}
        fundamentals = {"1": {"2024-01-31": {"op_prof": 0.1, "share_growth": 0.0, "ni": 900.0, "op": 5.0, "rev_growth": 0.1, "shares": 100.0}}}
        _, gated = t.month_rows("2024-01", by_symbol, {"ODD": price}, {"ODD": price}, fundamentals, {"1": (1, "A", "A")}, "2024-01-31")
        self.assertIsNone(gated["ODD"]["parts"]["value"])  # P/E 1.1
