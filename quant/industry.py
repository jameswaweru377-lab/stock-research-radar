"""Phase 2: industry engine.

Maps SEC SIC codes to Fama-French 49 industries, turns raw features into within-industry ranks,
and builds an industry momentum signal from French's published monthly industry returns.

Everything is point-in-time: French's returns for a month are treated as known only after a
publication lag, and a company is only ranked against peers that have the feature.
"""
import csv
from datetime import date
import io
import re
import zipfile

MISSING_RETURN = -99.0  # French uses -99.99 / -999 for "no data"
PUBLICATION_LAG_MONTHS = 2  # French posts a month's returns weeks after month end; be conservative


def parse_sic_definitions(text):
    """Siccodes49.txt -> [(industry_number, abbrev, name, low, high)], later lines never overlap earlier ones."""
    rows, current = [], None
    for line in text.splitlines():
        rng = re.match(r"^\s*(\d{4})-(\d{4})\b", line)
        if rng and current:
            rows.append((*current, int(rng.group(1)), int(rng.group(2))))
            continue
        head = re.match(r"^\s*(\d{1,2})\s+([A-Za-z]\w*)\s+(.+?)\s*$", line)
        if head and not rng:
            current = (int(head.group(1)), head.group(2), head.group(3))
    return rows


def industry_of(sic, table):
    """Industry (number, abbrev, name) for a SIC code, or None. First matching range wins, as French specifies."""
    try:
        code = int(sic)
    except (TypeError, ValueError):
        return None
    for number, abbrev, name, low, high in table:
        if low <= code <= high:
            return number, abbrev, name
    return None


def parse_monthly_returns(text):
    """French's monthly CSV -> (industry names, {yyyymm: [returns in percent or None]}). Stops at the annual block."""
    names, data, header = [], {}, False
    for row in csv.reader(io.StringIO(text)):
        if not row:
            if header and data:
                break
            continue
        first = row[0].strip()
        if not header:
            if first == "" and len(row) > 2 and any(c.strip() for c in row[1:]):
                names, header = [c.strip() for c in row[1:]], True
            continue
        if re.fullmatch(r"\d{6}", first):
            values = []
            for cell in row[1:1 + len(names)]:
                try:
                    v = float(cell)
                except ValueError:
                    v = None
                values.append(None if v is None or v <= MISSING_RETURN else v)
            data[int(first)] = values
        elif data:
            break
    return names, data


def read_zip_member(path, suffixes):
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            if name.lower().endswith(suffixes):
                return archive.read(name).decode("latin-1")
    raise FileNotFoundError(f"no {suffixes} file in {path}")


def months_known(asof):
    """Last month whose industry returns could have been published by `asof`, as yyyymm."""
    index = asof.year * 12 + asof.month - 1 - PUBLICATION_LAG_MONTHS
    return (index // 12) * 100 + index % 12 + 1


def momentum_12_1(names, data, asof):
    """Industry 12-1 month momentum (skip the latest month) from returns known at `asof`.

    Returns {industry name: compounded return} for industries with all 11 months present; others None.
    """
    last = months_known(asof)
    y, m = divmod(last, 100)
    months = []
    for back in range(1, 12):  # months t-1 .. t-11 relative to the last known month t
        idx = y * 12 + m - 1 - back
        months.append((idx // 12) * 100 + idx % 12 + 1)
    out = {}
    for column, name in enumerate(names):
        growth = 1.0
        for month in months:
            row = data.get(month)
            value = row[column] if row else None
            if value is None:
                growth = None
                break
            growth *= 1 + value / 100
        out[name] = None if growth is None else growth - 1
    return out


def industry_rank(values, industries, min_peers=5):
    """Within-industry percentile rank (0..1) of each value; None when it or too few peers are known.

    `values`: {ticker: float|None}; `industries`: {ticker: industry key|None}.
    """
    groups = {}
    for ticker, value in values.items():
        key = industries.get(ticker)
        if value is not None and key is not None:
            groups.setdefault(key, []).append((value, ticker))
    ranks = {ticker: None for ticker in values}
    for members in groups.values():
        if len(members) < min_peers:
            continue
        members.sort()
        n = len(members)
        i = 0
        while i < n:  # ties share their average rank
            j = i
            while j + 1 < n and members[j + 1][0] == members[i][0]:
                j += 1
            average = (i + j) / 2 / (n - 1)
            for k in range(i, j + 1):
                ranks[members[k][1]] = average
            i = j + 1
    return ranks
