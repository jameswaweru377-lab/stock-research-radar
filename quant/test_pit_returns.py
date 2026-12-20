import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from quant.pit_returns import ListingWindow, PITReturns, PriceMark, Session, TerminalProceeds

D1, D2, D3 = (date(2025, 11, day) for day in (25, 26, 28))
BEFORE = date(2024, 4, 5)
BASIS = "USD/split-adjusted@2025-11-28"


def at(day, hour, minute=0):
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=timezone.utc)


CALENDAR = (
    Session(D1, at(D1, 14, 30), at(D1, 21)),
    Session(D2, at(D2, 14, 30), at(D2, 21)),
    Session(D3, at(D3, 14, 30), at(D3, 18)),
)


def mark(security_id, day, value, *, basis=BASIS, kind="close", available_at=None):
    session = next(row for row in CALENDAR if row.day == day)
    stamp = session.open_at if kind == "open" else session.close_at
    return PriceMark(security_id, day, value, basis, available_at or stamp, "synthetic exchange record", kind)


def terminal(security_id, value, *, basis=BASIS, available_at=None, effective_at=None):
    stamp = effective_at or at(D3, 12)
    return TerminalProceeds(security_id, stamp, value, basis, available_at or stamp, "synthetic final settlement")


class PointInTimeReturnsTest(unittest.TestCase):
    def test_missing_partial_reused_ticker_terminal_and_total_loss(self):
        # ABC-old and ABC-new have traded as ABC, but there is no ticker join.
        ids = ["ABC-old", "halted", "cash-merger", "cancelled", "unchanged"]
        engine = PITReturns(
            CALENDAR,
            [ListingWindow(s, BEFORE, D2) for s in ("ABC-old", "cash-merger", "cancelled")]
            + [ListingWindow("ABC-new", D3), ListingWindow("halted", BEFORE), ListingWindow("unchanged", BEFORE)],
            [mark(s, D1, 10) for s in ids]
            + [mark("ABC-old", D2, 8), mark("ABC-new", D3, 25), mark("halted", D2, 8), mark("unchanged", D3, 10)],
            [terminal("cash-merger", 6), terminal("cancelled", 0)],
        )
        report = engine.evaluate(ids, entry_session=D1, horizon_session=D3, evaluated_at=at(D3, 18))
        self.assertEqual(
            {s: (row.status, row.value) for s, row in report.outcomes.items()},
            {
                "ABC-old": ("unknown", None),
                "halted": ("unknown", None),
                "cash-merger": ("terminal", Decimal("-.4")),
                "cancelled": ("terminal", Decimal("-1")),
                "unchanged": ("close", Decimal("0")),
            },
        )
        self.assertEqual((report.requested, report.known, report.coverage), (5, 3, 0.6))
        self.assertEqual(report.outcomes["ABC-old"].reason, "verified_terminal_unavailable")
        self.assertEqual(report.outcomes["halted"].reason, "horizon_close_unavailable")
        self.assertEqual(report.outcomes["cash-merger"].exit.source, "synthetic final settlement")

    def test_does_not_use_post_horizon_value_or_late_evidence(self):
        ids = ["late-evidence", "not-yet-effective"]
        engine = PITReturns(
            CALENDAR,
            [ListingWindow(s, BEFORE, D2) for s in ids],
            [mark(s, D1, 4) for s in ids],
            [
                terminal("late-evidence", 6, available_at=at(D3, 20)),
                terminal("not-yet-effective", 5, effective_at=at(D3, 19)),
            ],
        )
        def evaluate(cutoff):
            return engine.evaluate(ids, entry_session=D1, horizon_session=D3, evaluated_at=cutoff).outcomes
        self.assertTrue(all(row.value is None for row in evaluate(at(D3, 18)).values()))
        later = evaluate(at(D3, 21))
        self.assertEqual(later["late-evidence"].value, Decimal(".5"))
        self.assertIsNone(later["not-yet-effective"].value)

    def test_common_split_basis_required_for_close_and_proceeds(self):
        ids = ["split", "bad-close", "bad-settlement"]
        engine = PITReturns(
            CALENDAR,
            [ListingWindow(s, BEFORE, D2 if s == "bad-settlement" else None) for s in ids],
            [mark(s, D1, 5) for s in ids]
            + [mark("split", D3, 6), mark("bad-close", D3, 6, basis="USD/raw")],
            [terminal("bad-settlement", 7, basis="USD/raw")],
        )
        report = engine.evaluate(ids, entry_session=D1, horizon_session=D3, evaluated_at=at(D3, 18))
        self.assertEqual(report.outcomes["split"].value, Decimal(".2"))
        for security_id in ("bad-close", "bad-settlement"):
            self.assertEqual(report.outcomes[security_id].reason, "incompatible_price_basis")
            self.assertIsNone(report.outcomes[security_id].value)

    def test_open_to_open_and_matching_effective_cutoff(self):
        ids = ["open-gap", "settled-before-open", "settled-during-session"]
        engine = PITReturns(
            CALENDAR,
            [ListingWindow("open-gap", BEFORE), ListingWindow("settled-before-open", BEFORE, D2),
             ListingWindow("settled-during-session", BEFORE, D3)],
            [mark(s, D2, 12, kind="open") for s in ids]
            + [mark("open-gap", D1, 10), mark("open-gap", D3, 15, kind="open"), mark("open-gap", D3, 18),
               mark("settled-during-session", D3, 10, kind="open")],
            [terminal("settled-before-open", 9),
             terminal("settled-during-session", 6, effective_at=at(D3, 16))],
        )
        report = engine.evaluate(ids, entry_session=D2, horizon_session=D3, evaluated_at=at(D3, 20),
                                 entry_mark="open", exit_mark="open")
        self.assertEqual(report.outcomes["open-gap"].value, Decimal(".25"))
        self.assertEqual(report.outcomes["settled-before-open"].status, "terminal")
        self.assertEqual(report.outcomes["settled-before-open"].value, Decimal("-.25"))
        self.assertEqual(report.outcomes["settled-during-session"].status, "open")
        self.assertLess(report.outcomes["settled-during-session"].value, 0)
        closed = engine.evaluate(["settled-during-session"], entry_session=D2, horizon_session=D3,
                                 evaluated_at=at(D3, 18), entry_mark="open")
        self.assertEqual(closed.outcomes["settled-during-session"].value, Decimal("-.5"))

    def test_invalid_inputs_and_late_marks(self):
        engine = PITReturns(
            CALENDAR,
            [ListingWindow("x", BEFORE)],
            [mark("x", D1, 10), mark("x", D3, 12, available_at=at(D3, 20))],
        )
        def evaluate(ids, **kwargs):
            return engine.evaluate(ids, entry_session=D1, horizon_session=kwargs.pop("horizon_session", D3),
                                   evaluated_at=kwargs.pop("evaluated_at", at(D3, 18)), **kwargs)
        self.assertIsNone(evaluate(["x"]).outcomes["x"].value)
        self.assertIsNone(evaluate([]).coverage)
        self.assertEqual(evaluate(["missing"]).outcomes["missing"].reason, "missing_listing")
        with self.assertRaisesRegex(ValueError, "duplicate requested"):
            evaluate(["x", "x"])
        with self.assertRaisesRegex(ValueError, "supplied exchange sessions"):
            evaluate(["x"], horizon_session=D2 + timedelta(days=1))
        with self.assertRaisesRegex(ValueError, "timezone-aware"):
            evaluate(["x"], evaluated_at=at(D3, 18).replace(tzinfo=None))
        with self.assertRaisesRegex(ValueError, "entry < exit"):
            evaluate(["x"], evaluated_at=at(D3, 17))
        with self.assertRaisesRegex(ValueError, "duplicate input"):
            PITReturns(CALENDAR, [ListingWindow("x", BEFORE)] * 2, [])
        with self.assertRaisesRegex(ValueError, "nonnegative"):
            terminal("x", -1)
        with self.assertRaisesRegex(ValueError, "positive"):
            mark("x", D3, float("nan"))
