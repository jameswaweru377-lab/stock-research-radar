"""All prices in these tests are invented, never market data."""
import csv
import gzip
import json
import os
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone

from quant.history_package import ADJUSTMENT, build_package, jump_dates, read_bars, select, valid_bar


def write_csv(path, rows):
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['ticker', 'date', 'open', 'high', 'low', 'close', 'volume'])
        w.writerows(rows)


def series(ticker, closes, start=date(2026, 12, 1)):
    return [[ticker, (start + timedelta(days=i)).isoformat(), c, c * 1.01, c * 0.99, c, 1000] for i, c in enumerate(closes)]


class HistoryPackageTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.src = os.path.join(self.dir, 'prices.csv')

    def test_valid_bar(self):
        self.assertTrue(valid_bar(10, 11, 9, 10.5))
        for bad in [(10, 11, 9, 12), (8, 11, 9, 10), (10, 9, 11, 10), (None, 11, 9, 10)]:
            self.assertFalse(valid_bar(*bad))

    def test_read_drops_invalid_rows_and_flags_conflicting_duplicates(self):
        write_csv(self.src, series('AAA', [10, 11]) + [['AAA', '2026-12-03', 'x', 1, 1, 1, 0], ['AAA', 'bad', 1, 1, 1, 1, 0],
                  ['BBB', '2026-12-01', 5, 5, 5, 5, 0], ['BBB', '2026-12-01', 5, 5, 5, 5, 0], ['CCC', '2026-12-01', 5, 5, 5, 5, 0], ['CCC', '2026-12-01', 6, 6, 6, 6, 0]])
        bars, invalid, conflicts = read_bars(self.src)
        self.assertEqual(len(bars['AAA']), 2)
        self.assertEqual(invalid, {'AAA': 2})
        self.assertEqual(len(bars['BBB']), 1)
        self.assertEqual(conflicts, {'CCC'})

    def test_jump_rule(self):
        rows = [r[1:6] for r in series('X', [10, 10, 45, 45, 10])]
        self.assertEqual(jump_dates(rows), ['2026-12-03', '2026-12-05'])
        self.assertEqual(jump_dates([r[1:6] for r in series('X', [10, 30, 10])]), [])

    def test_select_reasons(self):
        bars = {t: [r[1:6] for r in series(t, closes)] for t, closes in
                {'GOOD': [10, 11], 'TQQQ': [10, 11], 'ENSG': [10, 11], 'JUMP': [10, 50], 'MDGL': [10, 50], 'DUPE': [10, 11]}.items()}
        bars['OLD'] = [r[1:6] for r in series('OLD', [10, 11], date(2026, 11, 1))]
        kept, removed = select(bars, {'DUPE'}, '2026-11-25')
        self.assertEqual(sorted(kept), ['GOOD', 'MDGL'])
        self.assertEqual(removed, {'leveraged': ['TQQQ'], 'confirmedBad': ['ENSG'], 'jumps': {'JUMP': ['2026-12-02']},
                                   'conflictingDuplicates': ['DUPE'], 'stale': ['OLD']})

    def test_build_records_provenance(self):
        write_csv(self.src, series('AAA', [10, 11, 12]) + series('JUMP', [10, 50, 50]))
        out = os.path.join(self.dir, 'out')
        index = build_package(self.src, out, '2026-12-05', now=datetime(2026, 12, 6, tzinfo=timezone.utc))
        p = index['provenance']
        self.assertEqual(p['downloaded'], '2026-12-05')
        self.assertEqual(len(p['sourceSha256']), 64)
        self.assertEqual(p['builtAt'], '2026-12-06T00:00:00Z')
        self.assertEqual(p['adjustment'], ADJUSTMENT)
        self.assertEqual(p['removed']['jumps'], {'JUMP': ['2026-12-02']})
        self.assertEqual(index['symbols']['AAA'], {'chunk': 'chunk-01.json.gz', 'first': '2026-12-01', 'last': '2026-12-03', 'rows': 3})
        with open(os.path.join(out, 'index.json')) as f:
            self.assertEqual(json.load(f), index)
        with gzip.open(os.path.join(out, 'chunk-01.json.gz'), 'rt') as f:
            chunk = json.load(f)
        self.assertIn('downloaded 2026-12-05', chunk['source'])
        self.assertEqual(chunk['bars']['AAA'][0], ['2026-12-01', 10.0, 10.1, 9.9, 10.0])

    def test_build_refuses_an_empty_result(self):
        write_csv(self.src, series('TQQQ', [10, 11]))
        with self.assertRaises(ValueError):
            build_package(self.src, os.path.join(self.dir, 'out'), '2026-12-05')


if __name__ == '__main__':
    unittest.main()
