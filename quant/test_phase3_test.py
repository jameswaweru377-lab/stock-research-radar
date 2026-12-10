from datetime import date
from decimal import Decimal
import random
import unittest

from quant import phase3_test as t


def row(concept, start, end, value, usable, acc="0000000000-24-000001"):
    return {"concept": concept, "start": date.fromisoformat(start), "end": date.fromisoformat(end),
            "value": Decimal(value), "accession": acc, "form": "10-K", "usable_from": date.fromisoformat(usable)}


class Phase3TestPieces(unittest.TestCase):
    def test_snapshots_are_point_in_time_and_go_stale(self):
        rows = [row("Assets", "2022-12-31", "2022-12-31", 1000, "2023-02-15"),
                row("GrossProfit", "2022-01-01", "2022-12-31", 300, "2023-02-15")]
        snaps = t.feature_snapshots(rows)
        self.assertIsNone(t.features_at(snaps, date(2023, 2, 14)))  # not yet filed
        self.assertAlmostEqual(t.features_at(snaps, date(2023, 3, 31))["gross_profitability"], 0.3)
        self.assertIsNone(t.features_at(snaps, date(2024, 6, 30)))  # balance sheet older than 460 days

    def test_summarise_bars_and_cap(self):
        bars = [{"t": f"2024-01-{d:02d}T05:00:00Z", "c": 10.0, "v": 1e6} for d in range(2, 31)]
        bars += [{"t": "2024-02-01T05:00:00Z", "c": 11.0, "v": 1e6}]
        out = t.summarise_bars(bars)
        self.assertEqual(out["2024-01"][1], 10.0)
        self.assertAlmostEqual(out["2024-01"][2], 1e7)
        self.assertNotIn("2024-02", t.summarise_bars(bars, end_cap="2024-01-31"))

    def test_months(self):
        self.assertEqual(t.month_list("2024-11", "2025-02"), ["2024-11", "2024-12", "2025-01", "2025-02"])
        self.assertEqual(t.next_month("2024-12"), "2025-01")

    def test_score_and_evaluate_find_a_planted_signal(self):
        random.seed(1)
        scored = {}
        for m in t.month_list("2020-01", "2020-12"):
            stocks = {}
            for i in range(200):
                gp = random.random()
                stocks[f"S{i}"] = {"industry": "Ind" + str(i % 4),
                                   "features": {"gross_profitability": gp, "operating_profitability": random.random(),
                                                "accruals": random.random(), "asset_growth": random.random(),
                                                "share_growth": None, "interest_burden": None, "leverage": random.random()},
                                   "ret": 0.05 * gp + random.gauss(0, 0.01)}
            scored[m] = t.score_month(stocks, {"Ind0": 0.1, "Ind1": 0.0, "Ind2": -0.1, "Ind3": 0.2})
        res = t.evaluate(t.month_list("2020-01", "2020-12"), scored)
        s = t.summary(res, "2020-01", "2020-12")
        self.assertGreater(s["signals"]["gross_profitability"]["mean"], 0.5)
        self.assertGreater(s["ic"]["mean"], 0.1)
        self.assertGreater(s["top_minus_bottom_decile"]["mean"], 0)
        self.assertLess(abs(s["signals"]["accruals"]["mean"]), 0.1)  # noise stays near zero


if __name__ == "__main__":
    unittest.main()


class FetchBarsSplit(unittest.TestCase):
    def test_bad_symbol_is_isolated(self):
        from urllib.error import HTTPError
        from urllib.parse import parse_qs, urlparse
        calls = []

        def fake(url, headers, tries=6):
            syms = parse_qs(urlparse(url).query)["symbols"][0].split(",")
            calls.append(syms)
            if "BAD" in syms:
                raise HTTPError(url, 400, "Bad Request", {}, None)
            return {"bars": {s: [{"t": "2024-01-02T05:00:00Z", "c": 1, "v": 1}] for s in syms}}
        original, sleep = t.get_json, t.time.sleep
        t.get_json, t.time.sleep = fake, (lambda s: None)
        try:
            counter = {"requests": 0, "rejected": []}
            rows = t.fetch_bars(["AAA", "BAD", "CCC", "DDD"], {}, counter)
        finally:
            t.get_json, t.time.sleep = original, sleep
        self.assertEqual(sorted(rows), ["AAA", "CCC", "DDD"])
        self.assertEqual(counter["rejected"], ["BAD"])
