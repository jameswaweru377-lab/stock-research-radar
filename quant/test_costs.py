import unittest

from quant import costs


def month_data(order, ret=0.01, dv=50e6):
    return {"order": order, "ret": {s: ret for s in set(order) | {f"S{i}" for i in range(80)}}, "dv": {s: dv for s in order}}


class Costs(unittest.TestCase):
    def test_cost_tiers(self):
        self.assertAlmostEqual(costs.one_way_cost(200e6), 0.0015)
        self.assertAlmostEqual(costs.one_way_cost(50e6), 0.0025)
        self.assertAlmostEqual(costs.one_way_cost(10e6), 0.0040)
        self.assertAlmostEqual(costs.one_way_cost(1e6), 0.0070)

    def test_first_month_buys_everything_then_no_swaps_if_list_unchanged(self):
        order = [f"S{i}" for i in range(60)]
        data = {"2024-01": month_data(order), "2024-02": month_data(order)}
        out = costs.simulate(["2024-01", "2024-02"], data, "monthly")
        self.assertEqual(out[0]["swaps"], 20)
        self.assertAlmostEqual(out[0]["cost"], 0.0025)  # 20 buys x 5% x 0.25%
        self.assertEqual(out[1]["swaps"], 0)
        self.assertAlmostEqual(out[1]["cost"], 0.0)

    def test_buffer_keeps_holdings_in_top_40(self):
        a = [f"S{i}" for i in range(60)]
        b = a[10:30] + a[:10] + a[30:]  # old holdings S0-S9 drop to places 21-30
        data = {"2024-01": month_data(a), "2024-02": month_data(b)}
        monthly = costs.simulate(["2024-01", "2024-02"], data, "monthly")
        buffer = costs.simulate(["2024-01", "2024-02"], data, "buffer")
        self.assertEqual(monthly[1]["swaps"], 10)
        self.assertEqual(buffer[1]["swaps"], 0)

    def test_quarterly_only_swaps_at_quarter_ends(self):
        a, b = [f"S{i}" for i in range(60)], [f"S{i}" for i in range(30, 80)]
        data = {"2024-01": month_data(a), "2024-02": month_data(b), "2024-03": month_data(b)}
        out = costs.simulate(["2024-01", "2024-02", "2024-03"], data, "quarterly")
        self.assertEqual([r["swaps"] for r in out], [20, 0, 20])

    def test_switch_to_spy_when_market_is_down(self):
        order = [f"S{i}" for i in range(60)]
        data = {m: month_data(order, ret=0.05, dv=200e6) for m in ("2024-01", "2024-02", "2024-03")}
        spy = {"2024-01": 0.01, "2024-02": 0.01, "2024-03": 0.01}
        out = costs.simulate_switch(["2024-01", "2024-02", "2024-03"], data, {"2024-01": True, "2024-02": False, "2024-03": True}, spy, "spy")
        self.assertEqual([r["on"] for r in out], [True, False, True])
        self.assertAlmostEqual(out[1]["net"], 1.01 * (1 - 0.0015 - 0.001) - 1)
        self.assertAlmostEqual(out[2]["net"], 1.05 * (1 - 0.001 - 0.0015) - 1)

    def test_net_and_compound(self):
        self.assertAlmostEqual(costs.compound([0.1, -0.1]), -0.01)
        self.assertAlmostEqual(costs.max_drawdown([0.1, -0.5, 0.2]), -0.5)


if __name__ == "__main__":
    unittest.main()
