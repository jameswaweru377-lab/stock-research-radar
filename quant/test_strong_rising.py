import unittest
from datetime import date

from quant import strong_rising as sr


def rising_closes():
    # 13 month-ends, steady climb, last month up
    return [10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5, 16]


class StrongRising(unittest.TestCase):
    def test_metrics(self):
        m = sr.metrics(rising_closes())
        self.assertAlmostEqual(m["r1"], 16 / 15.5 - 1)
        self.assertAlmostEqual(m["r12"], 0.6)
        self.assertTrue(m["above_avg"])
        self.assertEqual(m["from_high"], 0)
        self.assertIsNone(sr.metrics(rising_closes()[:12]))

    def test_rising_needs_every_timeframe(self):
        self.assertTrue(sr.is_rising(sr.metrics(rising_closes())))
        down_last_month = rising_closes()[:-1] + [15.4]
        self.assertFalse(sr.is_rising(sr.metrics(down_last_month)))
        far_from_high = [10, 10, 10, 10, 10, 30, 22, 21, 22, 23, 24, 25, 26]  # high 30, now 26 (-13%) passes high rule
        self.assertGreaterEqual(sr.metrics(far_from_high)["from_high"], -0.15)
        too_far = far_from_high[:-1] + [25.4]
        self.assertFalse(sr.is_rising(sr.metrics(too_far)))

    def test_growth(self):
        self.assertTrue(sr.is_growing(120, 100, 0.12))
        self.assertFalse(sr.is_growing(90, 100, 0.20))   # profit fell
        self.assertFalse(sr.is_growing(120, 100, 0.05))  # sales grew too little
        self.assertFalse(sr.is_growing(-5, -10, 0.30))   # still loss-making
        self.assertFalse(sr.is_growing(120, None, 0.30))  # missing
        self.assertTrue(sr.is_growing(5, -10, 0.30))     # turned profitable

    def test_ni_growth(self):
        self.assertAlmostEqual(sr.ni_growth(150, 100), 0.5)
        self.assertEqual(sr.ni_growth(5, -10), sr.GROWTH_CAP)
        self.assertEqual(sr.ni_growth(5000, 1), sr.GROWTH_CAP)
        self.assertIsNone(sr.ni_growth(5, None))

    def test_classify_main_and_tiny(self):
        c = rising_closes()
        self.assertEqual(sr.classify(c, 16, 10e6, 1e9, 120, 100, 0.2), "main")
        self.assertEqual(sr.classify(c, 2, 10e6, 1e9, 120, 100, 0.2), "tiny")
        self.assertEqual(sr.classify(c, 16, 10e6, 1e8, 120, 100, 0.2), "tiny")
        self.assertIsNone(sr.classify(c, 16, 1e6, 1e9, 120, 100, 0.2))  # big enough but too little trading
        self.assertIsNone(sr.classify(c, 16, 10e6, 1e9, 90, 100, 0.2))

    def test_order(self):
        rows = {"A": {"r3": 0.1, "r6": 0.2, "r12": 0.3, "rev_growth": 0.1, "ni_growth": 0.1},
                "B": {"r3": 0.3, "r6": 0.4, "r12": 0.9, "rev_growth": 0.5, "ni_growth": 1.0},
                "C": {"r3": 0.2, "r6": 0.3, "r12": 0.5, "rev_growth": 0.3, "ni_growth": 0.5}}
        self.assertEqual(sr.order(rows), ["B", "C", "A"])
        self.assertEqual(sr.order({}), [])

    def test_rising_steadily_stand_in(self):
        c = [10] + rising_closes()  # 14 closes
        m = sr.rs_metrics(c)
        self.assertAlmostEqual(m["r12_1"], 15.5 / 10 - 1)
        self.assertEqual(m["up_months"], 12)
        self.assertTrue(sr.rs_passes(m, 16, 20e6, 50))
        self.assertFalse(sr.rs_passes(m, 16, 5e6, 50))    # live needs $10M a day
        self.assertFalse(sr.rs_passes(m, 16, 20e6, -1))   # loss-making
        self.assertTrue(sr.rs_passes(m, 16, 20e6, None))  # unknown profit passes, as live
        self.assertEqual(sr.rs_order({"X": m}), ["X"])

    def test_pad_with_spy(self):
        self.assertEqual(sr.pad_with_spy(["A"], top=3), ["A", "SPY#1", "SPY#2"])
        self.assertEqual(sr.pad_with_spy(["A", "B", "C"], top=3), ["A", "B", "C"])


class Phase9(unittest.TestCase):
    def test_prior_income_matches_a_year_earlier(self):
        from quant import phase9_strong_rising as t
        snaps = [(date(2024, 2, 1), date(2023, 12, 31), {"ni": 80.0, "rev": 900.0, "rev_end": date(2023, 12, 31), "shares": 1.0, "shares_end": date(2023, 12, 31)}),
                 (date(2025, 2, 1), date(2024, 12, 31), {"ni": 100.0, "rev": 1000.0, "prior_rev": 900.0, "rev_end": date(2024, 12, 31), "shares": 1.0, "shares_end": date(2024, 12, 31)})]
        v = t.values_at_with_prior_income(snaps, date(2025, 3, 1))
        self.assertEqual(v["ni_prev"], 80.0)
        self.assertAlmostEqual(v["rev_growth"], 1000 / 900 - 1)

    def test_decide(self):
        from quant import phase9_strong_rising as t

        def per(net, spy_diff, dd):
            return {"net_per_month": net, "net_vs_spy": {"mean": spy_diff}, "max_drawdown": dd}
        spy = {"2022-01": -0.05, "2022-02": -0.10, "2022-03": 0.05}
        summary = {"strong": {"buffer": {"test": per(0.012, 0.003, -0.20), "forward": per(0.02, 0.01, -0.1)}},
                   "rising": {"buffer": {"test": per(0.010, 0.001, -0.25), "forward": per(0.01, 0.0, -0.1)}}}
        self.assertTrue(t.decide(summary, spy)["pass"])
        summary["strong"]["buffer"]["forward"] = per(0.005, -0.002, -0.1)
        out = t.decide(summary, spy)
        self.assertFalse(out["pass"])
        self.assertFalse(out["checks"]["beats_spy_forward"])


if __name__ == "__main__":
    unittest.main()
