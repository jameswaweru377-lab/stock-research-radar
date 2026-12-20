import unittest

from quant import phase3_test as p3, phase4_test as p4, phase5_costs as p5


class LegacyExitDiagnostics(unittest.TestCase):
    def test_active_guard_uses_prefilter_rows_and_keeps_inactive_only_caps(self):
        old = {"symbol": "S", "status": "inactive", "last_report": "2020-03-31"}
        active = {"symbol": "S", "status": "active", "last_report": None}
        other = {"symbol": "OLD", "status": "inactive", "last_report": "2020-01-01"}
        self.assertEqual(p3.price_caps([old, other], [active, old, other]),
                         ({"OLD": "2020-12-31"}, {"S": "2021-03-31"}))
        self.assertEqual(p3.price_caps([active, old], [old, active]), ({}, {"S": "2021-03-31"}))

    def test_exposure_counts_observed_truncation_and_unique_ciks(self):
        from quant.legacy_exit_diagnostics import exposure
        candidates = [{"symbol": "S", "cik": "old"}, {"symbol": "S", "cik": "new"},
                      {"symbol": "S", "cik": "new"}, {"symbol": "T", "cik": "one"}]
        got = exposure(candidates, {"S": "2021-03-31", "T": "2021-03-31"},
                       {"S": {"2021-04": ("2021-04-30", 20, 1)}},
                       {"T": {"2021-03": ("2021-03-31", 20, 1)}},
                       {"2021-04": {"S"}, "2021-05": {"S"}})
        self.assertEqual(got["ticker_collisions"], 1)
        self.assertEqual(got["top_collisions"][0]["ciks"], ["new", "old"])
        self.assertEqual(got["truncated_active_symbols"], 1)
        self.assertEqual(got["truncated_active_tickers"], ["S"])
        self.assertEqual(got["missing_exit_count"], 2)

    def test_phase4_records_missing_later_not_observed_flat_or_missing_entry(self):
        bar = ("2022-01-31", 20.0, 99e6)
        by = {s: {"cik": s} for s in ("unknown", "flat", "no_entry")}
        adj = {"unknown": {"2022-01": bar}, "flat": {"2022-01": bar, "2022-02": bar}}
        missing = set()
        eligible, gated = p4.month_rows("2022-01", by, adj, {}, {}, {}, "2022-01-31", missing_exits=missing)
        self.assertEqual(eligible, {"unknown": 0.0, "flat": 0.0})
        self.assertEqual(missing, {"unknown"})
        from quant.legacy_exit_diagnostics import stress_rows
        stressed, _ = stress_rows(eligible, gated, missing, -1.0)
        self.assertEqual(stressed, {"unknown": -1.0, "flat": 0.0})
        self.assertEqual(eligible["unknown"], 0.0)

    def test_phase5_stress_keeps_holdings_costs_weights_and_known_flat(self):
        from quant.legacy_exit_diagnostics import stress_cost_rows
        month = "2022-01"
        row = {"month": month, "gross": .1, "net": .089, "cost": .01,
               "holdings": ["unknown", "flat"], "swaps": 2}
        stressed = stress_cost_rows([row], {month: {"unknown"}}, -0.30)[0]
        self.assertAlmostEqual(stressed["gross"], -.05)
        self.assertAlmostEqual(stressed["net"], .95 * .99 - 1)
        self.assertEqual(stressed["holdings"], row["holdings"])
        self.assertEqual(stressed["cost"], .01)
        self.assertEqual(row["gross"], .1)

    def test_phase5_diagnostic_does_not_write_or_compute_verdict(self):
        import contextlib
        from io import StringIO
        import json
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch

        with TemporaryDirectory() as td:
            out = Path(td) / "phase5-costs.json"
            out.write_text("frozen", encoding="utf-8")
            ctx = {"months": [], "data": {}, "spy": {}, "alpaca": {}, "month_end_day": {},
                   "exposure": {"ticker_collisions": 0}, "missing_exits": {}}
            stdout = StringIO()
            with patch("sys.argv", ["phase5_costs", "--cache", td, "--out", td, "--legacy-exit-stress"]), \
                    patch.object(p5, "prepare", return_value=ctx), \
                    patch.object(p5, "verdict", side_effect=AssertionError("no verdict")), contextlib.redirect_stdout(stdout):
                p5.main()
            self.assertEqual(out.read_text(encoding="utf-8"), "frozen")
            report = json.loads(stdout.getvalue().split(" ", 1)[1])
            self.assertEqual(set(report["scenarios"]), {"minus_30_pct", "minus_100_pct"})

    def test_phase4_diagnostic_does_not_write_or_enter_verdict_path(self):
        import contextlib
        from io import StringIO
        import json
        import os
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from unittest.mock import patch

        with TemporaryDirectory() as td:
            out = Path(td) / "phase4-test.json"
            out.write_text("frozen", encoding="utf-8")
            stdout = StringIO()
            env = {"SEC_USER_AGENT": "fixture@example.test", "ALPACA_API_KEY": "mock", "ALPACA_API_SECRET": "mock"}
            with (patch.dict(os.environ, env, clear=True),
                  patch("sys.argv", ["phase4_test", "--cache", td, "--out", td, "--legacy-exit-stress"]),
                  patch.object(p4, "download", return_value="submissions.zip"),
                  patch.object(p4.p3, "fetch_file", return_value="unused.zip"),
                  patch.object(p4.p3, "month_list", return_value=["2022-01"]),
                  patch.object(p4.p3, "load_prices", return_value=({}, 0)),
                  patch.object(p4.p3, "PRICE_START", p4.p3.PRICE_START),
                  patch.object(p4.p3, "PRICE_END", p4.p3.PRICE_END),
                  patch.object(p4.p3, "ADJUSTMENT", p4.p3.ADJUSTMENT),
                  patch.object(p4, "read_zip_member", return_value=""),
                  patch.object(p4, "parse_sic_definitions", return_value={}),
                  patch.object(p4, "read_companies", return_value=[]),
                  patch.object(p4, "alpaca_assets", return_value=[]),
                  patch.object(p4, "Pool"),
                  contextlib.redirect_stdout(stdout)):
                p4.main()
            self.assertEqual(out.read_text(encoding="utf-8"), "frozen")
            line = next(s for s in stdout.getvalue().splitlines() if s.startswith("PHASE4_STRESS_JSON "))
            report = json.loads(line.split(" ", 1)[1])
            self.assertNotIn("verdict", report)
            self.assertEqual(report["missing_exit_count"], 0)
            self.assertEqual(set(report["scenarios"]), {"minus_30_pct", "minus_100_pct"})
