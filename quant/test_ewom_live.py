from datetime import date
import random
import unittest

from quant import ewom_live as live


class EwomLive(unittest.TestCase):
    def test_last_complete_month(self):
        self.assertEqual(live.last_complete_month(date(2026, 12, 10)), "2026-11")
        self.assertEqual(live.last_complete_month(date(2027, 1, 2)), "2026-12")

    def test_focused_needs_two_of_three(self):
        self.assertAlmostEqual(live.focused_score({"gross_profitability": 0.2, "share_growth": 0.6, "accruals": 0.9}), 0.4)
        self.assertIsNone(live.focused_score({"gross_profitability": 0.2, "accruals": 0.9}))

    def test_funds_are_left_out(self):
        self.assertTrue(live.is_fund({"sic": "6221", "name": "Grayscale Bitcoin Trust"}))
        self.assertTrue(live.is_fund({"sic": "1311", "name": "Bitwise Ethereum ETF"}))
        self.assertFalse(live.is_fund({"sic": "6022", "name": "Northern Trust Corp"}))
        self.assertFalse(live.is_fund({"sic": "1311", "name": "APA Corp"}))

    def test_percentiles(self):
        self.assertEqual(live.percentiles({"A": 1.0, "B": 2.0, "C": None, "D": 3.0}), {"A": 0, "B": 50, "C": None, "D": 100})

    def test_forward_check_uses_only_months_with_a_finished_next_month(self):
        random.seed(2)
        scored = {}
        for m in ("2025-12", "2026-01", "2026-02"):
            rows = {}
            for i in range(100):
                s = random.random()
                rows[f"S{i}"] = (s, {"gross_profitability": s, "operating_profitability": s, "share_growth": s}, None,
                                 None if m == "2026-02" else 0.1 * s + random.gauss(0, 0.01))
            scored[m] = rows
        out = live.forward_check(["2025-12", "2026-01", "2026-02"], scored, "2026-02")
        self.assertEqual([r["month"] for r in out["months"]], ["2025-12", "2026-01"])
        self.assertGreater(out["score"]["mean"], 0.5)
        self.assertEqual(out["score"]["right_direction"], 2)


if __name__ == "__main__":
    unittest.main()
