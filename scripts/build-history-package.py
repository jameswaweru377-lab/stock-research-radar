"""Check a downloaded Stooq daily CSV and split it into gzip chunks + index.json (R2 history/v1).

Usage: python scripts/build-history-package.py picked-stocks.csv OUT_DIR --downloaded 2026-12-18
The index records the download date, the CSV's SHA-256, the price adjustment and every stock removed, with why.
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from quant.history_package import build_package  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument('src')
parser.add_argument('out')
parser.add_argument('--downloaded', required=True, help='Date the Stooq CSV was downloaded, YYYY-MM-DD')
parser.add_argument('--stale-days', type=int, default=8, help='Drop stocks with no bar this many days before the download')
args = parser.parse_args()
index = build_package(args.src, args.out, args.downloaded, args.stale_days)
p = index['provenance']
print('sha256           :', p['sourceSha256'])
print('invalid rows     :', p['invalidRowsDropped'])
for reason, items in p['removed'].items():
    print(f'removed {reason:<18}:', json.dumps(items))
print('symbols kept     :', len(index['symbols']))
