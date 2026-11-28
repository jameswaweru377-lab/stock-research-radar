from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest

from .nightly import build_review, publish_review, ReviewError


def calendar():
    # Synthetic unit-test calendar only; never bundled as actual exchange evidence.
    return {"schema_version": 1, "exchange": "NYSE", "timezone": "America/New_York",
            "source": "TEST fixture only", "retrieved_at": "2026-01-01T00:00:00Z",
            "coverage_start": "2026-11-25", "coverage_end": "2026-11-30",
            "days": [
                {"date": "2026-11-25", "status": "open", "open": "09:30", "close": "16:00"},
                {"date": "2026-11-26", "status": "closed", "reason": "Test holiday"},
                {"date": "2026-11-27", "status": "open", "open": "09:30", "close": "13:00"},
                {"date": "2026-11-28", "status": "closed", "reason": "Test weekend"},
                {"date": "2026-11-29", "status": "closed", "reason": "Test weekend"},
                {"date": "2026-11-30", "status": "open", "open": "09:30", "close": "16:00"},
            ]}


def evidence():
    return {"schema_version": 1, "session": "2026-11-27",
            "benchmark": {"source": "TEST benchmark fixture", "symbol": "TEST",
                          "currency": "USD", "adjustment_method": "split_adjusted_close",
                          "retrieved_at": "2026-11-27T19:00:00Z",
                          "previous_close": {"value": "100", "as_of": "2026-11-25T21:00:00Z"},
                          "session_close": {"value": "101", "as_of": "2026-11-27T18:00:00Z"}},
            "paper": {"source": "TEST manual paper fixture", "kind": "hypothetical",
                      "retrieved_at": "2026-11-27T19:00:00Z",
                      "opening_equity_cents": 100000, "opening_as_of": "2026-11-25T21:00:00Z",
                      "closing_equity_cents": 102000, "closing_as_of": "2026-11-27T18:00:00Z",
                      "cash_flows_cents": 0, "fees_included": True,
                      "fills": [{"symbol": "TEST", "side": "buy", "quantity": 2, "price_cents": 1000,
                                 "fee_cents": 10, "at": "2026-11-27T15:00:00Z"}]}}


def review(cal=None, ev=None, *, session="2026-11-27", at="2026-11-27T20:00:00Z", authorized=True):
    return build_review(calendar=cal, evidence=ev, strategy=None, session=session,
                        reviewed_at=at, authorized=authorized)


class NightlyReviewTests(unittest.TestCase):
    def test_requires_attestation(self):
        with self.assertRaises(ReviewError):
            review(calendar(), evidence(), authorized=False)

    def test_explicit_holiday_and_before_early_close(self):
        skipped = review(calendar(), session="2026-11-26", at="2026-11-26T23:00:00Z")
        self.assertEqual(skipped["state"], "skipped")
        self.assertEqual(skipped["calendar"]["closed_reason"], "Test holiday")
        pending = review(calendar(), at="2026-11-27T17:59:00Z")
        self.assertEqual(pending["state"], "not_due")
        self.assertEqual(pending["calendar"]["close_at"], "2026-11-27T18:00:00Z")
        self.assertEqual(pending["benchmark"]["status"], "not_checked")

    def test_daylight_saving_is_zoneinfo_not_fixed_offset(self):
        cal = calendar()
        cal.update(coverage_start="2026-07-01", coverage_end="2026-07-01",
                   days=[{"date": "2026-07-01", "status": "open", "open": "09:30", "close": "16:00"}])
        result = review(cal, session="2026-07-01", at="2026-07-01T21:00:00Z")
        self.assertEqual(result["calendar"]["close_at"], "2026-07-01T20:00:00Z")

    def test_missing_calendar_day_or_outside_coverage_does_not_guess(self):
        cal = calendar()
        cal["days"].pop(1)
        self.assertEqual(review(cal)["state"], "failed")
        self.assertEqual(review(calendar(), session="2026-12-01", at="2026-12-01T23:00:00Z")["state"], "failed")

    def test_missing_evidence_not_zero_and_late_report_visible(self):
        current = review(calendar())
        self.assertEqual(current["state"], "partial")
        self.assertIsNone(current["comparison"])
        self.assertEqual(current["paper"]["status"], "missing")
        late = review(calendar(), at="2026-11-28T05:30:00Z")
        self.assertEqual(late["state"], "missed")
        self.assertEqual(late["timing"], "late")

    def test_compares_only_exact_session_closes_and_hypothetical_fills(self):
        report = review(calendar(), evidence())
        self.assertEqual(report["calendar"]["previous_session"], "2026-11-25")
        self.assertEqual(report["benchmark"]["status"], "supplied_unverified")
        self.assertEqual(report["paper"]["status"], "supplied_unverified")
        self.assertEqual(report["paper"]["fill_count"], 1)
        self.assertEqual(report["paper"]["fees_cents"], 10)
        self.assertEqual(report["comparison"]["benchmark_return_percent"], "1.000000")
        self.assertEqual(report["comparison"]["paper_return_percent"], "2.000000")
        self.assertEqual(report["comparison"]["difference_percentage_points"], "1.000000")

    def test_different_dates_cash_flows_future_data_and_unverified_fills_do_not_compare(self):
        for field, value in (
            ("opening_as_of", "2026-11-26T21:00:00Z"),
            ("cash_flows_cents", 1000),
            ("fees_included", False),
            ("retrieved_at", "2026-11-28T20:00:00Z"),
            ("fills", [{"symbol": "TEST", "side": "buy", "quantity": 1, "price_cents": 1000, "fee_cents": 10, "at": "2026-11-27T18:01:00Z"}]),
        ):
            ev = evidence()
            ev["paper"][field] = value
            report = review(calendar(), ev)
            self.assertIsNone(report["comparison"])
            self.assertEqual(report["paper"]["status"], "invalid")
        ev = evidence()
        ev["benchmark"]["session_close"]["as_of"] = "2026-11-27T21:00:00Z"
        self.assertIsNone(review(calendar(), ev)["comparison"])

    def test_complete_requires_a_dated_unqualified_walk_forward_review(self):
        strategy = {
            "schema_version": 1, "report_type": "historical_walk_forward", "live_execution": False,
            "status": "historical_import_unverified", "research_qualified": False,
            "asset": "TEST", "benchmark": "SAMPLE",
            "provenance": {"source": "TEST authorized fixture", "retrieved_at": "2026-11-27T19:00:00Z",
                           "status": "historical_import_unverified", "user_attested_authorized": True,
                           "as_of": "2026-11-27", "currency": "USD", "adjustment_method": "split_adjusted_ohlcv"},
            "folds": [{}], "rejection_reasons": ["Test rejection"], "mechanical_pass": False,
        }
        def build(raw):
            return build_review(calendar=calendar(), evidence=evidence(), strategy=raw, session="2026-11-27",
                                reviewed_at="2026-11-27T20:00:00Z", authorized=True)
        report = build(strategy)
        self.assertEqual(report["state"], "complete")
        self.assertFalse(report["strategy"]["research_qualified"])
        self.assertFalse(report["automatic_strategy_changes"])
        self.assertEqual(build({**strategy, "status": "synthetic"})["state"], "failed")
        strategy["provenance"]["as_of"] = "2026-11-30"
        self.assertEqual(build(strategy)["strategy"]["status"], "invalid")

    def test_idempotent_publication_never_overwrites_existing_review(self):
        one = review(calendar(), evidence())
        same = review(calendar(), evidence(), at="2026-11-27T21:00:00Z")
        self.assertEqual(one["report_id"], same["report_id"])
        changed = deepcopy(evidence())
        changed["paper"]["closing_equity_cents"] = 101000
        two = review(calendar(), changed)
        self.assertNotEqual(one["report_id"], two["report_id"])
        with TemporaryDirectory() as temp:
            first_path, first_created = publish_review(one, Path(temp))
            second_path, second_created = publish_review(same, Path(temp))
            self.assertTrue(first_created)
            self.assertFalse(second_created)
            self.assertEqual(first_path, second_path)
            self.assertEqual(json.loads(first_path.read_text())["reviewed_at"], one["reviewed_at"])
            self.assertNotEqual(publish_review(two, Path(temp))[0], first_path)
