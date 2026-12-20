from datetime import date, datetime, timezone
from decimal import Decimal as D
from unittest import TestCase

from quant.live_rank_replay import Basket, Candidate, MarkedReturn, replay


def day(s):
    return date.fromisoformat(s)


def ts(s):
    return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)


JAN, FEB, MAR = map(day, ("2027-01-04", "2027-02-01", "2027-03-01"))
D0, D1, D2 = map(day, ("2026-12-31", "2027-01-29", "2027-02-26"))
SESSIONS = {d: (ts(f"{d}T14:30"), ts(f"{d}T21:00")) for d in (D0, JAN, day("2027-01-05"), D1, FEB, D2, MAR)}


def basket(d, capt, *ids):
    return Basket(d, ts(capt), "archived live selection", tuple(Candidate(i, D("100000000")) for i in ids))


class LiveRankReplayTests(TestCase):
    def test_next_open_aligned_and_retained_drift_is_charged(self):
        first = basket(D0, "2026-12-31T21:01", "A")
        second = basket(D1, "2027-01-29T21:01", "A")
        calls = []

        def outcomes(ids, entry, exit):
            calls.append((ids, entry, exit))
            return {sid: MarkedReturn(D("0.20") if sid == "A" else D("0.10")) for sid in ids}

        rows = replay(SESSIONS, (first, second, basket(D2, "2027-02-26T21:01")), "SPY", outcomes, slots=2)
        self.assertEqual([(row.entry, row.exit) for row in rows], [(JAN, FEB), (FEB, MAR)])
        self.assertEqual(calls[0][0], ("A", "SPY"))
        self.assertEqual(rows[0].gross, D("0.10"))
        self.assertEqual(rows[0].cost, D("0.00075"))
        self.assertAlmostEqual(rows[1].cost, D("0.00006818181818"), places=13)
        self.assertEqual(rows[1].benchmark, D("0.10"))  # benchmark fee is not applied again

    def test_late_capture_uses_first_open_after_publication_not_a_backdated_open(self):
        late = basket(D0, "2027-01-04T14:30", "A")
        nxt = basket(D1, "2027-01-29T21:01", "A")
        [period] = replay(SESSIONS, (late, nxt), "SPY", lambda *_: {})
        self.assertEqual(period.entry, day("2027-01-05"))
        self.assertEqual(period.entry_delay_sessions, 1)
        with self.assertRaisesRegex(ValueError, "capture"):
            replay(SESSIONS, (basket(D0, "2026-12-31T20:59", "A"),), "SPY", lambda *_: {})
        not_month_end = basket(JAN, "2027-01-04T21:01", "A")
        with self.assertRaisesRegex(ValueError, "month-end"):
            replay(SESSIONS, (not_month_end,), "SPY", lambda *_: {})

    def test_missing_outcome_is_not_flat_and_contaminates_future_cost_basis(self):
        first = basket(D0, "2026-12-31T21:01", "A")
        second = basket(D1, "2027-01-29T21:01", "B")

        def outcomes(ids, entry, exit):
            return {sid: MarkedReturn(None if sid == "A" else D("0.10")) for sid in ids}

        a, b = replay(SESSIONS, (first, second, basket(D2, "2027-02-26T21:01")), "SPY", outcomes)
        self.assertIsNone(a.net)
        self.assertEqual(a.missing, ("A",))
        self.assertIsNone(b.net)
        self.assertIsNone(b.cost)

    def test_verified_terminal_return_is_counted_and_leaves_cash_not_a_sale(self):
        first = basket(D0, "2026-12-31T21:01", "A")
        second = basket(D1, "2027-01-29T21:01", "B")

        def outcomes(ids, entry, exit):
            return {sid: MarkedReturn(D("-0.60"), terminal=True) if sid == "A"
                    else MarkedReturn(D("0")) for sid in ids}

        a, b = replay(SESSIONS, (first, second, basket(D2, "2027-02-26T21:01")), "SPY", outcomes, slots=2)
        self.assertEqual(a.gross, D("-0.30"))
        self.assertEqual(b.cost, D("0.00075"))

    def test_no_month_can_be_silently_skipped(self):
        first = basket(D0, "2026-12-31T21:01", "A")
        gap = {d: pair for d, pair in SESSIONS.items() if d.month != 1}
        with self.assertRaisesRegex(ValueError, "consecutive"):
            replay(gap, (first,), "SPY", lambda *_: {})

    def test_terminal_benchmark_does_not_look_like_a_complete_comparison(self):
        first = basket(D0, "2026-12-31T21:01", "A")
        second = basket(D1, "2027-01-29T21:01", "A")
        [period] = replay(SESSIONS, (first, second), "SPY",
                          lambda *_: {"A": MarkedReturn(D("0")),
                                      "SPY": MarkedReturn(D("-1"), terminal=True)})
        self.assertIsNone(period.benchmark)
        self.assertEqual(period.missing, ("SPY",))


class LiveArchiveTests(TestCase):
    def test_archive_uses_open_marks_and_keeps_verified_delist(self):
        import json
        from quant.live_rank_replay import replay_archive

        basis = "USD/split-adjusted/to:2027-02-01"
        entries = [
            {"security_id": sid, "session": str(session), "value": price, "kind": "open",
             "available_at": f"{session}T14:31:00Z", "source": "synthetic open"}
            for sid, session, price in (("A", JAN, "10"), ("SPY", JAN, "100"), ("SPY", FEB, "105"))
        ]
        archive = {
            "schema_version": 1, "mode": "synthetic", "implementation_commit": "a" * 40,
            "rule_id": "ranked-test-v1", "calendar_source": "synthetic sessions", "price_basis": basis,
            "evaluated_at": "2027-02-01T21:30:00Z", "benchmark_id": "SPY",
            "sessions": [{"session": str(session), "open_at": o.isoformat(), "close_at": c.isoformat()}
                         for session, (o,c) in SESSIONS.items()],
            "listings": [{"security_id": "A", "first_session": str(D0), "last_session": str(D1)},
                         {"security_id": "SPY", "first_session": str(D0)}],
            "marks": entries,
            "terminal_proceeds": [{"security_id": "A", "value": "4", "effective_at": "2027-01-29T21:01:00Z",
                                   "available_at": "2027-01-29T21:02:00Z", "source": "synthetic final proceeds"}],
            "baskets": [{"decision": str(D0), "captured_at": "2026-12-31T21:01:00Z",
                         "source": "captured selection fixture", "holdings": [{"security_id": "A",
                                                                             "dollar_volume": "100000000"}]},
                         {"decision": str(D1), "captured_at": "2027-01-29T21:01:00Z",
                          "source": "next captured selection", "holdings": []}],
        }
        result = replay_archive(json.dumps(archive).encode())
        [first] = result["periods"]
        self.assertEqual(result["status"], "diagnostic_only")
        self.assertEqual(result["benchmark_id"], "SPY")
        self.assertEqual(first["observations"]["A"]["status"], "terminal")
        self.assertEqual(first["gross"], D("-0.03"))
        self.assertEqual(first["benchmark"], D("0.04895"))
        self.assertEqual(result["summary"]["paired_months"], 1)
        self.assertEqual(result["unscored_captures"], 1)
        self.assertEqual(len(result["input_sha256"]), 64)

        archive["terminal_proceeds"] = []
        result = replay_archive(json.dumps(archive).encode())
        self.assertEqual(result["periods"][0]["missing"], ("A",))
        self.assertIsNone(result["summary"]["net_total"])
