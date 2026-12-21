"""Checks and provenance for the 15-year Stooq price store kept in R2 (history/v1/index.json + chunk-NN.json.gz).

The input is a downloaded Stooq daily CSV with columns ticker,date,open,high,low,close (more are ignored).
Stooq prices are split- and dividend-adjusted, so returns from this store include dividends, unlike the live
site's split-adjusted returns. The index records where the file came from, when, its SHA-256 and what was removed.
"""
import csv
import gzip
import hashlib
import json
import math
import os
from datetime import date, datetime, timedelta, timezone

SOURCE = "Stooq U.S. daily (personal use only)"
ADJUSTMENT = "split- and dividend-adjusted by Stooq; returns include dividends, unlike the live site's split-adjusted returns"
PER_CHUNK = 50
# Leveraged / inverse funds (decay by design). Names from public fund lists.
LEVERAGED = {
    'AGQ', 'DUST', 'FAS', 'GLL', 'NUGT', 'PSQ', 'QID', 'QLD', 'RWM', 'SCO', 'SDOW', 'SDS', 'SH', 'SOXL', 'SOXS',
    'SPXL', 'SPXS', 'SPXU', 'SQQQ', 'SSO', 'TECL', 'TMF', 'TNA', 'TQQQ', 'TZA', 'UCO', 'UDOW', 'UGL', 'UPRO', 'ZSL', 'DOG'}
# Checked by hand in the 2026-12-18 file: unadjusted splits or glitches.
CONFIRMED_BAD = {'ENSG', 'GVA', 'SUI', 'GSAT', 'ORKA'}
# Checked by hand: real one-day moves, kept even if the jump rule flags them.
CONFIRMED_REAL = {'MDGL', 'OVV'}
# A close more than 4x or under a quarter of the day before is almost always a split the file has not applied.
JUMP_UP, JUMP_DOWN = 4.0, 0.25


def file_sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


def _price(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) and number > 0 else None


def valid_bar(o, h, l, c):
    """Positive finite prices with low <= open, close <= high."""
    return None not in (o, h, l, c) and l <= min(o, c) and h >= max(o, c)


def read_bars(path):
    """Returns (bars by ticker sorted by date, invalid row count by ticker, tickers with conflicting duplicate dates)."""
    bars, invalid, conflicts = {}, {}, set()
    seen = {}
    with open(path, newline='', encoding='utf-8') as f:
        for row in csv.DictReader(f):
            ticker = (row.get('ticker') or '').strip().upper()
            day = (row.get('date') or '').strip()
            try:
                date.fromisoformat(day)
            except ValueError:
                day = ''
            o, h, l, c = (_price(row.get(k)) for k in ('open', 'high', 'low', 'close'))
            if not ticker:
                continue
            if not day or not valid_bar(o, h, l, c):
                invalid[ticker] = invalid.get(ticker, 0) + 1
                continue
            key = (ticker, day)
            if key in seen:
                if seen[key] != (o, h, l, c):
                    conflicts.add(ticker)
                continue
            seen[key] = (o, h, l, c)
            bars.setdefault(ticker, []).append([day, o, h, l, c])
    for rows in bars.values():
        rows.sort(key=lambda r: r[0])
    return bars, invalid, conflicts


def jump_dates(rows):
    """Dates whose close is more than 4x, or under a quarter of, the previous close."""
    out = []
    for previous, current in zip(rows, rows[1:]):
        ratio = current[4] / previous[4]
        if ratio > JUMP_UP or ratio < JUMP_DOWN:
            out.append(current[0])
    return out


def select(bars, conflicts, stale_before):
    """Splits tickers into kept and removed, with the reason for each removal."""
    removed = {'leveraged': [], 'confirmedBad': [], 'jumps': {}, 'conflictingDuplicates': [], 'stale': []}
    kept = {}
    for ticker in sorted(bars):
        rows = bars[ticker]
        if ticker in LEVERAGED:
            removed['leveraged'].append(ticker)
        elif ticker in CONFIRMED_BAD:
            removed['confirmedBad'].append(ticker)
        elif ticker in conflicts:
            removed['conflictingDuplicates'].append(ticker)
        elif rows[-1][0] < stale_before:
            removed['stale'].append(ticker)
        elif ticker not in CONFIRMED_REAL and jump_dates(rows):
            removed['jumps'][ticker] = jump_dates(rows)
        else:
            kept[ticker] = rows
    return kept, removed


def build_package(src, out, downloaded, stale_days=8, now=None):
    """Writes chunk-NN.json.gz files and index.json to `out`. Returns the index."""
    day = date.fromisoformat(downloaded)
    now = now or datetime.now(timezone.utc)
    bars, invalid, conflicts = read_bars(src)
    kept, removed = select(bars, conflicts, (day - timedelta(days=stale_days)).isoformat())
    if not kept:
        raise ValueError('No symbols left after checks')
    os.makedirs(out, exist_ok=True)
    symbols, index = sorted(kept), {}
    chunk_source = SOURCE + ', downloaded ' + downloaded
    for n in range(math.ceil(len(symbols) / PER_CHUNK)):
        part, name = symbols[n * PER_CHUNK:(n + 1) * PER_CHUNK], f'chunk-{n + 1:02d}.json.gz'
        chunk = {s: kept[s] for s in part}
        for s, rows in chunk.items():
            index[s] = {'chunk': name, 'first': rows[0][0], 'last': rows[-1][0], 'rows': len(rows)}
        with gzip.open(os.path.join(out, name), 'wt', compresslevel=9) as f:
            json.dump({'source': chunk_source, 'bars': chunk}, f, separators=(',', ':'))
    result = {'version': 1, 'symbols': index, 'provenance': {
        'source': SOURCE, 'downloaded': downloaded, 'sourceFile': os.path.basename(src), 'sourceSha256': file_sha256(src),
        'builtAt': now.isoformat().replace('+00:00', 'Z'), 'adjustment': ADJUSTMENT,
        'invalidRowsDropped': sum(invalid.values()), 'removed': removed}}
    with open(os.path.join(out, 'index.json'), 'w') as f:
        json.dump(result, f, separators=(',', ':'))
    return result
