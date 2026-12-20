from datetime import date
import unittest

from quant import ewom_live as live


class EwomLiveV2(unittest.TestCase):
    def test_last_complete_month(self):
        self.assertEqual(live.last_complete_month(date(2026, 12, 10)), "2026-11")
        self.assertEqual(live.last_complete_month(date(2027, 1, 2)), "2026-12")

    def test_funds_are_left_out(self):
        self.assertTrue(live.is_fund({"sic": "6221", "name": "Grayscale Bitcoin Trust"}))
        self.assertTrue(live.is_fund({"sic": "1311", "name": "Bitwise Ethereum ETF"}))
        self.assertFalse(live.is_fund({"sic": "6022", "name": "Northern Trust Corp"}))

    def test_percentiles(self):
        self.assertEqual(live.percentiles({"A": 1.0, "B": 2.0, "C": None, "D": 3.0}), {"A": 0, "B": 50, "C": None, "D": 100})

    def test_top_percentile_precision_and_metadata_keep_original_order(self):
        scores = {f"S{i:04}": i / 1000 for i in range(1001)}
        scores["LOW-A"] = scores["LOW-B"] = .00000001
        order, metadata = live.score_metadata(scores)
        self.assertEqual(order, live.top_symbols(scores, None))
        self.assertEqual(metadata["S1000"], {"score": 100.0, "composite": 1.0, "scoreRank": 1})
        self.assertEqual(metadata["S0999"]["score"], 99.9)
        self.assertEqual(metadata["LOW-B"]["scoreRank"], metadata["LOW-A"]["scoreRank"] + 1)

    def test_listed_order_skips_small_and_spreads_industries(self):
        scores = {f"O{i}": 100 - i for i in range(5)} | {"T": 50, "S": 99}
        gated = {s: {"cap": 5e9, "industry": s[0]} for s in scores} | {"S": {"cap": 1e9, "industry": "S"}}
        order = live.listed_order(scores, gated)
        self.assertNotIn("S", order)
        self.assertEqual(order[:4], ["O0", "O1", "O2", "T"])
        self.assertEqual(order[4:], ["O3", "O4"])

    def test_listed_order_puts_companies_under_their_10_month_average_after_the_rest(self):
        months = [f"2026-{m:02d}" for m in range(2, 12)]
        up = {m: ("d", 10 + i, 1e7) for i, m in enumerate(months)}
        down = {m: ("d", 30 - i, 1e7) for i, m in enumerate(months)}
        scores = {"A": 100, "B": 90, "C": 80}
        gated = {s: {"cap": 5e9, "industry": s} for s in scores}
        adj = {"A": down, "B": up, "C": up}
        self.assertEqual(live.listed_order(scores, gated, adj, "2026-11"), ["B", "C", "A"])
        self.assertEqual(live.listed_order(scores, gated), ["A", "B", "C"])

    def test_selection_never_promotes_overflow_or_unknown_industry(self):
        scores = {"A": .50, "B": .50, "C": .51, "Z": .52, "U": .99, "S": .9}
        gated = {s: {"industry": "Oil", "cap": 2e9} for s in scores}
        gated["U"]["industry"] = None
        gated["S"]["cap"] = 1e9
        order, top = live.live_selection(scores, gated)
        self.assertEqual(top, ["Z", "C", "A"])
        self.assertEqual(order, ["Z", "C", "A", "U", "B"])
        self.assertEqual(live.previous_selection("2026-11", "2026-11-30", scores, gated, {})["symbols"], top)

    def test_live_unknown_industry_differs_from_legacy_v3(self):
        scores = {"NONE": .9, "BLANK": .8, "KNOWN": .7}
        industries = {"NONE": None, "BLANK": " ", "KNOWN": "Software"}
        caps = {s: 5e9 for s in scores}
        gated = {s: {"cap": caps[s], "industry": industries[s]} for s in scores}
        self.assertEqual(live.live_selection(scores, gated)[1], ["KNOWN"])
        self.assertEqual(live.v3.v3_order(list(scores), caps, industries), list(scores))

    def test_close_scores_order_above_ticker_with_fractional_display_percentiles(self):
        scores = {f"T{i:03}": i / 300 for i in range(301)} | {"AAA": .501, "ZZZ": .502}
        pct = live.percentiles(scores)
        self.assertLess(pct["AAA"], pct["ZZZ"])
        gated = {s: {"cap": 2e9, "industry": s} for s in scores}
        order, _ = live.live_selection(scores, gated)
        self.assertLess(order.index("ZZZ"), order.index("AAA"))

    def test_top_symbols_break_ties_by_ticker(self):
        self.assertEqual(live.top_symbols({"B": 99, "A": 99, "C": None, "D": 100, "E": 1}, 3), ["D", "A", "B"])

    def test_unranked_reasons_are_plain(self):
        self.assertEqual(live.unranked_reason(None, None), "No recent SEC financial statements")
        self.assertEqual(live.unranked_reason(None, {"ni": -5.0, "op": 3.0}), "Loss-making over the last 12 months")
        self.assertEqual(live.unranked_reason(None, {"ni": 5.0, "op": -1.0}), "Operating loss over the last 12 months")
        gated = {"parts": {"profitability": 0.1, "value": None, "trend": 0.2}}
        self.assertEqual(live.unranked_reason(gated, {"ni": 5.0, "op": 1.0}), "Missing data: Value (earnings vs price)")

    def test_forward_check_summarises(self):
        results = {"2025-12": {"ranked": 900, "ic": 0.02, "top10_vs_universe": 0.01, "top20_vs_universe": 0.02},
                   "2026-01": {"ranked": 910, "ic": -0.01, "top10_vs_universe": 0.005, "top20_vs_universe": -0.01},
                   "2026-02": None}
        out = live.forward_check(results)
        self.assertEqual(len(out["months"]), 2)
        self.assertEqual(out["top10"]["right_direction"], 2)



class EwomOfflineRepair(unittest.TestCase):
    def test_repair_only_uses_no_credentials_and_writes_new_version(self):
        import json
        import os
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        from quant.test_ranked_repair import raw_doc

        with TemporaryDirectory() as tmp, patch.dict(os.environ, {}, clear=True):
            directory = Path(tmp)
            archive = directory / "archive.json"
            archive.write_text(json.dumps(raw_doc()), encoding="utf-8")
            frozen = directory / "ewom-latest.json"
            frozen.write_text("frozen", encoding="utf-8")
            target = directory / "repaired.json"
            with patch("sys.argv", ["ewom_live", "--repair-only", str(archive), "--repair-out", str(target)]):
                live.main()
                with self.assertRaises(FileExistsError):
                    live.main()
            self.assertEqual(frozen.read_text(encoding="utf-8"), "frozen")
            report = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(report["mode"], "synthetic")
            self.assertEqual(report["strict"]["top20"]["periods"][0]["coverage"]["unknown"], 1)

    def test_legacy_report_name_is_not_a_repaired_output(self):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "ewom-latest.json"
            with patch("sys.argv", ["ewom_live", "--repair-only", "archive.json", "--repair-out", str(target)]):
                with self.assertRaises(SystemExit):
                    live.main()
            self.assertFalse(target.exists())


if __name__ == "__main__":
    unittest.main()
