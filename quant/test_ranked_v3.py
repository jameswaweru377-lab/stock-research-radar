import unittest

from quant import ranked_v3 as v3


class RankedV3(unittest.TestCase):
    def test_small_companies_are_left_out(self):
        order = ["A", "B", "C"]
        caps = {"A": 1e9, "B": 5e9, "C": 2e9}
        self.assertEqual(v3.v3_order(order, caps, {}), ["B", "C"])

    def test_missing_value_is_left_out(self):
        self.assertEqual(v3.v3_order(["A", "B"], {"B": 3e9}, {}), ["B"])

    def test_at_most_three_per_industry_in_top(self):
        order = ["O1", "O2", "O3", "O4", "T1", "O5", "T2"]
        caps = {s: 10e9 for s in order}
        ind = {s: s[0] for s in order}
        out = v3.v3_order(order, caps, ind, top=5)
        self.assertEqual(out[:5], ["O1", "O2", "O3", "T1", "T2"])
        self.assertEqual(out[5:], ["O4", "O5"])  # moved below the top, still in score order

    def test_cap_only_applies_inside_top(self):
        order = [f"O{i}" for i in range(6)]
        caps = {s: 10e9 for s in order}
        out = v3.v3_order(order, caps, {s: "Oil" for s in order}, top=3)
        self.assertEqual(out, order)  # no other industry: top keeps 3, rest follows in order

    def test_concentration(self):
        order = ["A", "B", "C"]
        c = v3.concentration(order, {"A": 1e9, "B": 5e9, "C": 5e9}, {"A": "Oil", "B": "Oil", "C": "Chips"})
        self.assertEqual(c, {"most_from_one_industry": 2, "industries": 2, "small": 1})


    def test_decide_rule(self):
        from quant import phase7_ranked_v3 as t

        def per(net, spy_diff, dd):
            return {"net_per_month": net, "net_vs_spy": {"mean": spy_diff}, "max_drawdown": dd}
        summary = {"v2": {"buffer": {"test": per(0.012, 0.004, -0.26)}},
                   "v3": {"buffer": {"test": per(0.010, 0.002, -0.28), "forward": per(0.01, 0.01, -0.1)}}}
        self.assertTrue(t.decide(summary)["pass"])
        summary["v3"]["buffer"]["test"] = per(0.009, 0.002, -0.28)  # gives up 0.3% a month
        self.assertFalse(t.decide(summary)["pass"])
        summary["v3"]["buffer"]["test"] = per(0.011, 0.002, -0.33)  # falls 7 points deeper
        self.assertFalse(t.decide(summary)["pass"])


if __name__ == "__main__":
    unittest.main()
