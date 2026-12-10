from datetime import date, datetime, timezone
import unittest

from quant.point_in_time import FEATURES, Panel, new_york_date, fact_rows, filings_from_submissions, usable_from

CIK = "0000000001"


def accn(n):
    return f"0000000001-{n // 100:02d}-{n:06d}"


def submissions(entries):
    return {"cik": 1, "filings": {"recent": {
        "accessionNumber": [accn(n) for n, _, _ in entries],
        "form": [f for _, f, _ in entries],
        "acceptanceDateTime": [t for _, _, t in entries],
    }}}


def usd(accession, form, end, val, start=None):
    item = {"accn": accession, "form": form, "end": end, "val": val}
    if start:
        item["start"] = start
    return item


def build(extra_facts=(), extra_filings=()):
    filings_in = [
        (1, "10-K", "2022-02-10T21:30:00.000Z"),   # FY2021
        (2, "10-Q", "2022-05-05T20:00:00.000Z"),   # Q1 2022
        (3, "10-K", "2023-02-09T14:00:00.000Z"),   # FY2022
        *extra_filings,
    ]
    filings = filings_from_submissions(CIK, submissions(filings_in))
    facts = {
        "Assets": [usd(accn(1), "10-K", "2021-12-31", 1000), usd(accn(2), "10-Q", "2022-03-31", 1100),
                   usd(accn(3), "10-K", "2022-12-31", 1200)],
        "Liabilities": [usd(accn(3), "10-K", "2022-12-31", 600)],
        "OperatingIncomeLoss": [
            usd(accn(1), "10-K", "2021-12-31", 100, "2021-01-01"),
            usd(accn(2), "10-Q", "2022-03-31", 40, "2022-01-01"),
            usd(accn(2), "10-Q", "2022-03-31", 20, "2021-01-01"),  # wrong year start: must be ignored
            usd(accn(3), "10-K", "2022-12-31", 150, "2022-01-01"),
        ],
        "GrossProfit": [usd(accn(1), "10-K", "2021-12-31", 300, "2021-01-01")],
        "NetIncomeLoss": [usd(accn(1), "10-K", "2021-12-31", 80, "2021-01-01")],
        "NetCashProvidedByUsedInOperatingActivities": [usd(accn(1), "10-K", "2021-12-31", 110, "2021-01-01")],
    }
    for concept, items in extra_facts:
        facts.setdefault(concept, []).extend(items)
    payload = {"cik": 1, "facts": {"us-gaap": {c: {"units": {"USD": v}} for c, v in facts.items()}}}
    return Panel(fact_rows(CIK, payload, filings))


class PointInTimeTests(unittest.TestCase):
    def test_after_hours_and_friday_filings_wait_for_next_weekday(self):
        late_thursday = datetime(2022, 2, 10, 21, 30, tzinfo=timezone.utc)  # 16:30 New York
        friday = datetime(2022, 2, 11, 15, 0, tzinfo=timezone.utc)
        self.assertEqual(usable_from(late_thursday), date(2022, 2, 11))
        self.assertEqual(usable_from(friday), date(2022, 2, 14))  # Monday

    def test_nothing_is_visible_before_its_filing(self):
        panel = build()
        self.assertTrue(all(v is None for k, v in panel.features(date(2022, 2, 10)).items() if k in FEATURES))
        on_day = panel.features(date(2022, 2, 11))
        self.assertAlmostEqual(on_day["operating_profitability"], 0.1)
        self.assertAlmostEqual(on_day["gross_profitability"], 0.3)
        self.assertAlmostEqual(on_day["accruals"], (80 - 110) / 1000)

    def test_ttm_rolls_forward_with_year_to_date_only_when_prior_year_matches(self):
        panel = build()
        # No prior-year Q1 fact with the right dates, so TTM stays at the annual figure.
        self.assertAlmostEqual(panel.features(date(2022, 6, 1))["operating_profitability"], 100 / 1100)
        prior = [("OperatingIncomeLoss", [usd(accn(2), "10-Q", "2021-03-31", 30, "2021-01-01")])]
        rolled = build(prior).features(date(2022, 6, 1))
        self.assertAlmostEqual(rolled["operating_profitability"], (100 + 40 - 30) / 1100)

    def test_future_filings_never_change_earlier_rows(self):
        base = build().features(date(2022, 6, 1))
        extra = [(4, "10-K/A", "2023-06-01T12:00:00.000Z")]
        restated = [("OperatingIncomeLoss", [usd(accn(4), "10-K/A", "2021-12-31", 999, "2021-01-01")])]
        changed = build(restated, extra)
        self.assertEqual(changed.features(date(2022, 6, 1)), base)
        self.assertAlmostEqual(changed.features(date(2023, 6, 5))["operating_profitability"], 150 / 1200)

    def test_restatement_replaces_value_only_from_amendment_date(self):
        extra = [(4, "10-K/A", "2022-08-01T12:00:00.000Z")]
        restated = [("OperatingIncomeLoss", [usd(accn(4), "10-K/A", "2021-12-31", 90, "2021-01-01")])]
        panel = build(restated, extra)
        self.assertAlmostEqual(panel.features(date(2022, 7, 29))["operating_profitability"], 100 / 1100)
        self.assertAlmostEqual(panel.features(date(2022, 8, 2))["operating_profitability"], 90 / 1100)

    def test_asset_growth_and_leverage_use_year_apart_balances(self):
        out = build().features(date(2023, 3, 1))
        self.assertAlmostEqual(out["asset_growth"], 1200 / 1000 - 1)
        self.assertAlmostEqual(out["leverage"], 0.5)

    def test_missing_inputs_stay_none(self):
        out = Panel([]).features(date(2023, 3, 1))
        self.assertTrue(all(out[name] is None for name in FEATURES))

    def test_rejects_unmatched_accession_and_wrong_issuer(self):
        filings = filings_from_submissions(CIK, submissions([(1, "10-K", "2022-02-10T21:30:00.000Z")]))
        payload = {"cik": 1, "facts": {"us-gaap": {"Assets": {"units": {"USD": [
            usd(accn(9), "10-K", "2021-12-31", 5), usd(accn(1), "10-Q", "2021-12-31", 6),
            usd(accn(1), "10-K", "2021-12-31", True)]}}}}}
        self.assertEqual(list(fact_rows(CIK, payload, filings)), [])
        with self.assertRaisesRegex(ValueError, "identity"):
            list(fact_rows("0000000002", payload, filings))

    def test_interest_fallback_tag_and_inputs_report_sources(self):
        extra = [("InterestExpenseNonoperating", [usd(accn(3), "10-K", "2022-12-31", 30, "2022-01-01")])]
        out = build(extra).features(date(2023, 3, 1))
        self.assertAlmostEqual(out["interest_burden"], 30 / 150)
        inputs = build(extra).inputs(date(2023, 3, 1))
        self.assertEqual(inputs["Assets"]["accession"], accn(3))
        self.assertEqual(inputs["InterestExpenseNonoperating"]["period"], "2022-01-01 to 2022-12-31")

    def test_submission_partitions_can_come_from_a_callable(self):
        payload = submissions([(1, "10-K", "2022-02-10T21:30:00.000Z")])
        payload["filings"]["files"] = [{"name": f"CIK{CIK}-submissions-001.json"}]
        older = submissions([(2, "10-Q", "2015-05-05T20:00:00.000Z")])["filings"]["recent"]
        got = filings_from_submissions(CIK, payload, lambda name: older)
        self.assertEqual(sorted(got), [accn(1), accn(2)])

    def test_new_york_date_follows_daylight_saving_without_a_timezone_database(self):
        # 03:30 UTC is 23:30 the previous evening in summer (UTC-4) and 22:30 in winter (UTC-5).
        self.assertEqual(new_york_date(datetime(2022, 7, 15, 3, 30, tzinfo=timezone.utc)), date(2022, 7, 14))
        self.assertEqual(new_york_date(datetime(2022, 1, 15, 3, 30, tzinfo=timezone.utc)), date(2022, 1, 14))
        # 2022 daylight time began 13 March at 07:00 UTC and ended 6 November at 06:00 UTC.
        self.assertEqual(new_york_date(datetime(2022, 3, 13, 6, 59, tzinfo=timezone.utc)), date(2022, 3, 13))
        self.assertEqual(new_york_date(datetime(2022, 3, 13, 7, 0, tzinfo=timezone.utc)), date(2022, 3, 13))
        self.assertEqual(new_york_date(datetime(2022, 11, 6, 4, 30, tzinfo=timezone.utc)), date(2022, 11, 6))
        self.assertEqual(new_york_date(datetime(2022, 11, 6, 5, 30, tzinfo=timezone.utc)), date(2022, 11, 6))

    def test_stale_tag_is_ignored_and_newer_fallback_tag_wins(self):
        # Net income last reported under the old tag in 2011; a newer ProfitLoss tag is current.
        extra = [
            ("NetIncomeLoss", [usd(accn(1), "10-K", "2011-12-31", 5, "2011-01-01")]),
            ("ProfitLoss", [usd(accn(3), "10-K", "2022-12-31", 120, "2022-01-01")]),
            ("NetCashProvidedByUsedInOperatingActivities", [usd(accn(3), "10-K", "2022-12-31", 140, "2022-01-01")]),
        ]
        base = build()
        out = build(extra).features(date(2023, 3, 1))
        self.assertAlmostEqual(out["accruals"], (120 - 140) / 1200)
        # Only a stale value exists: no number, not a wrong one.
        stale = Panel(fact_rows(CIK, {"cik": 1, "facts": {"us-gaap": {
            "Assets": {"units": {"USD": [usd(accn(3), "10-K", "2022-12-31", 1200)]}},
            "OperatingIncomeLoss": {"units": {"USD": [usd(accn(1), "10-K", "2011-12-31", 100, "2011-01-01")]}},
        }}}, filings_from_submissions(CIK, submissions([(1, "10-K", "2012-02-10T21:30:00.000Z"),
                                                         (3, "10-K", "2023-02-09T14:00:00.000Z")]))))
        self.assertIsNone(stale.features(date(2023, 3, 1))["operating_profitability"])
        self.assertIsNotNone(base.features(date(2023, 3, 1)))

    def test_leverage_is_derived_when_total_liabilities_is_not_reported(self):
        extra = [("LiabilitiesAndStockholdersEquity", [usd(accn(3), "10-K", "2022-12-31", 1200)]),
                 ("StockholdersEquity", [usd(accn(3), "10-K", "2022-12-31", 500)])]
        panel = build(extra)
        panel.rows = [r for r in panel.rows if r["concept"] != "Liabilities"]
        panel = Panel(panel.rows)
        self.assertAlmostEqual(panel.features(date(2023, 3, 1))["leverage"], 700 / 1200)


if __name__ == "__main__":
    unittest.main()
