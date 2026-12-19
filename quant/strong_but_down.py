"""Monthly stand-in for the site's "Strong but down" list (docs/STRONG_BUT_DOWN_PREREGISTRATION.md). Pure functions."""
MIN_CAP = 10e9
MIN_DROP, MAX_DROP = 0.15, 0.60


def is_strong(ranked, cap, ni, rev_growth):
    return bool(ranked) and cap is not None and cap >= MIN_CAP and ni is not None and ni > 0 \
        and rev_growth is not None and rev_growth >= 0


def dip(closes):
    """closes: the last 12 month-end closes, oldest first, None where missing. Returns (from_high, below_avg) or None."""
    have = [c for c in closes[-12:] if c]
    if len(closes) < 12 or len(have) < 10 or not closes[-1]:
        return None
    last, avg10 = closes[-1], [c for c in closes[-10:] if c]
    return last / max(have) - 1, last < sum(avg10) / len(avg10)


def is_down(closes):
    d = dip(closes)
    return d is not None and -MAX_DROP <= d[0] <= -MIN_DROP and d[1]


def order(rows):
    """rows: {sym: (rank_position, from_high)} -> symbols, best Ranked first, deeper fall breaks ties."""
    return sorted(rows, key=lambda s: (rows[s][0], rows[s][1], s))
