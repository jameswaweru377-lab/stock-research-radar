"""All observations used by these tests are invented, never market data."""
import csv
from datetime import date, timedelta
from pathlib import Path
import tempfile
import unittest

from quant.history import HistoryError, import_history, import_history_text, read_membership

HEADER = ("symbol","date","open","high","low","close","volume")


def fixture_rows(n=120):
    dates=[]
    day=date(2023,1,2)
    while len(dates)<n:
        if day.weekday()<5:
            dates.append(day)
        day+=timedelta(days=1)
    rows=[]
    for ticker,start in (("SYN_ASSET",100),("SYN_BENCH",80)):
        price=start
        for i,day in enumerate(dates):
            change=0.007 if (i//30)%2==0 else -0.005
            opening=price
            price=round(opening*(1+change),4)
            rows.append([ticker,day.isoformat(),str(opening),str(round(max(opening,price)*1.002,5)),
                        str(round(min(opening,price)*.998,5)),str(price),"2000000"])
    return rows


def write_fixture(path, rows):
    with path.open("w",newline="") as file:
        writer=csv.writer(file)
        writer.writerow(HEADER)
        writer.writerows(rows)


def load_fixture(path, **kwargs):
    defaults=dict(asset="SYN_ASSET",benchmark="SYN_BENCH",
                  source="invented testing fixture",retrieved_at="2025-01-01T00:00:00Z",
                  adjustment_method="synthetic_no_corporate_actions",kind="synthetic",
                  authorized=True)
    defaults.update(kwargs)
    return import_history(path,**defaults)


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=Path(self.temp.name)/"bars.csv"
        self.rows=fixture_rows()
        write_fixture(self.path,self.rows)

    def tearDown(self):
        self.temp.cleanup()

    def test_synthetic_input_remains_explicit_and_has_digest(self):
        data=load_fixture(self.path)
        self.assertEqual(data.provenance.status,"synthetic")
        self.assertEqual(data.provenance.source,"invented testing fixture")
        self.assertEqual(len(data.asset_bars),120)
        self.assertEqual(len(data.provenance.sha256),64)
        self.assertEqual(data.universe.status,"absent")

    def test_memory_text_import_matches_file(self):
        data=import_history_text(self.path.read_text(),asset="SYN_ASSET",benchmark="SYN_BENCH",
                                 source="invented testing fixture",retrieved_at="2025-01-01T00:00:00Z",
                                 adjustment_method="synthetic_no_corporate_actions",
                                 kind="synthetic",authorized=True)
        self.assertEqual(data,load_fixture(self.path))

    def test_abnormally_large_decimal_exponent_rejected(self):
        self.rows[0][2]="1e999999"
        write_fixture(self.path,self.rows)
        with self.assertRaises(HistoryError):
            load_fixture(self.path)

    def test_supported_header_fields_can_be_reordered(self):
        expected=load_fixture(self.path)
        with self.path.open("w",newline="") as f:
            writer=csv.writer(f)
            writer.writerow([*HEADER[1:],HEADER[0]])
            writer.writerows([*r[1:],r[0]] for r in self.rows)
        reordered=load_fixture(self.path)
        self.assertEqual(reordered.asset_bars,expected.asset_bars)
        self.assertEqual(reordered.benchmark_bars,expected.benchmark_bars)
        self.assertNotEqual(reordered.provenance.sha256,expected.provenance.sha256)

    def test_authorization_is_explicit(self):
        with self.assertRaises(HistoryError):
            load_fixture(self.path,authorized=False)

    def test_required_provenance(self):
        with self.assertRaises(HistoryError):
            load_fixture(self.path,source="")

    def test_no_mislabeled_synthetic_method_as_historical(self):
        with self.assertRaises(HistoryError):
            load_fixture(self.path,kind="historical")

    def test_retrieval_must_not_predate_last_bar(self):
        with self.assertRaises(HistoryError):
            load_fixture(self.path,retrieved_at="2022-01-01T00:00:00Z")

    def test_retrieval_timestamp_requires_offset(self):
        with self.assertRaises(HistoryError):
            load_fixture(self.path,retrieved_at="2025-01-01T00:00:00")

    def test_reject_missing_bar(self):
        write_fixture(self.path,self.rows[:-1])
        with self.assertRaises(HistoryError):
            load_fixture(self.path)

    def test_reject_duplicate(self):
        write_fixture(self.path,self.rows+[self.rows[0]])
        with self.assertRaises(HistoryError):
            load_fixture(self.path)

    def test_reject_nonfinite_price(self):
        self.rows[0][2]="NaN"
        write_fixture(self.path,self.rows)
        with self.assertRaises(HistoryError):
            load_fixture(self.path)

    def test_reject_out_of_order_dates(self):
        self.rows[0],self.rows[1]=self.rows[1],self.rows[0]
        write_fixture(self.path,self.rows)
        with self.assertRaises(HistoryError):
            load_fixture(self.path)

    def test_membership_evidence_is_not_completeness_proof(self):
        p=Path(self.temp.name)/"membership.csv"
        p.write_text("symbol,eligible_from,eligible_through,known_at,source\n"
                     "SYN_ASSET,2023-01-01,2023-12-31,2022-12-31,invented test fixture\n")
        data=load_fixture(self.path,membership_file=p)
        self.assertEqual(data.universe.status,"supplied_unverified")
        self.assertEqual(data.universe.covered_sessions,120)
        self.assertFalse(data.universe.complete_universe_verified)

    def test_partial_membership_coverage_remains_unverified(self):
        p=Path(self.temp.name)/"membership.csv"
        p.write_text("symbol,eligible_from,eligible_through,known_at,source\n"
                     "SYN_ASSET,2023-01-02,2023-01-06,2022-12-31,invented test fixture\n")
        data=load_fixture(self.path,membership_file=p)
        self.assertEqual(data.universe.status,"partial_unverified")
        self.assertEqual(data.universe.covered_sessions,5)
        self.assertFalse(data.universe.complete_universe_verified)

    def test_membership_after_effective_date_rejected(self):
        p=Path(self.temp.name)/"membership.csv"
        p.write_text("symbol,eligible_from,eligible_through,known_at,source\n"
                     "SYN_ASSET,2023-01-01,2023-12-31,2023-02-01,invented test fixture\n")
        with self.assertRaises(HistoryError):
            load_fixture(self.path,membership_file=p)
