from datetime import date
import unittest

from quant.industry import (industry_of, industry_rank, momentum_12_1, months_known,
                            parse_monthly_returns, parse_sic_definitions)

SIC = """ 1 Agric  Agriculture
          0100-0199 Agricultural production - crops
          0200-0299 Agricultural production - livestock
 2 Food   Food Products
          2000-2009 Food and kindred products
          2010-2019 Meat products
"""

CSV = """  Average Value Weighted Returns -- Monthly
,Agric,Food
202401,  1.00, 2.00
202402,  -99.99, 1.00

  Average Equal Weighted Returns -- Monthly
,Agric,Food
202401,  5.00, 5.00
"""


class IndustryTests(unittest.TestCase):
    def test_sic_table_and_lookup(self):
        table = parse_sic_definitions(SIC)
        self.assertEqual(len(table), 4)
        self.assertEqual(industry_of("0150", table), (1, "Agric", "Agriculture"))
        self.assertEqual(industry_of(2015, table), (2, "Food", "Food Products"))
        self.assertIsNone(industry_of("9999", table))
        self.assertIsNone(industry_of(None, table))
        self.assertIsNone(industry_of("abc", table))

    def test_monthly_returns_use_first_block_and_flag_missing(self):
        names, data = parse_monthly_returns(CSV)
        self.assertEqual(names, ["Agric", "Food"])
        self.assertEqual(sorted(data), [202401, 202402])
        self.assertEqual(data[202401], [1.0, 2.0])
        self.assertEqual(data[202402], [None, 1.0])

    def test_months_known_applies_publication_lag(self):
        self.assertEqual(months_known(date(2024, 5, 15)), 202403)
        self.assertEqual(months_known(date(2024, 1, 10)), 202311)
        self.assertEqual(months_known(date(2024, 2, 1)), 202312)

    def test_momentum_skips_latest_month_and_needs_all_months(self):
        names = ["A", "B"]
        data = {}
        for i in range(24):
            y, m = 2022 + i // 12, i % 12 + 1
            data[y * 100 + m] = [1.0, None if (y, m) == (2023, 3) else 2.0]
        out = momentum_12_1(names, data, date(2023, 12, 15))  # last known month 2023-10; uses 2022-11..2023-09
        self.assertAlmostEqual(out["A"], 1.01 ** 11 - 1)
        self.assertIsNone(out["B"])

    def test_momentum_ignores_future_months(self):
        names = ["A"]
        data = {202301 + i: [1.0] for i in range(12)}
        data[202312] = [500.0]
        early = momentum_12_1(names, data, date(2023, 6, 1))
        self.assertIsNone(early["A"])

    def test_industry_rank_needs_enough_peers_and_ties_share(self):
        values = {"a": 1.0, "b": 2.0, "c": 2.0, "d": 4.0, "e": 5.0, "x": 9.0, "y": None}
        industries = {"a": "I", "b": "I", "c": "I", "d": "I", "e": "I", "x": "J", "y": "I"}
        ranks = industry_rank(values, industries, min_peers=5)
        self.assertEqual(ranks["a"], 0.0)
        self.assertEqual(ranks["e"], 1.0)
        self.assertEqual(ranks["b"], ranks["c"])
        self.assertAlmostEqual(ranks["b"], 0.375)
        self.assertIsNone(ranks["x"])  # alone in its industry
        self.assertIsNone(ranks["y"])  # missing feature


if __name__ == "__main__":
    unittest.main()
