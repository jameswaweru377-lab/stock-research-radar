"""Steady tag: big companies that stay above their 10-month average and fall gently.

Pre-registered in docs/STEADY_TAG_PREREGISTRATION.md. Month-end closes only: adj[sym][month] = (day, close, dollars).
The tag describes a company; it never changes the Ranked order.
"""
from .phase4_test import prev_month
from .ranked_guard import above_average

MONTHS_ABOVE = 9
LOOKBACK = 12
MAX_FALL = 0.20
SIZE_LINES = (5e9, 10e9)


def _close(px, m):
    row = px.get(m)
    return row[1] if row and row[1] and row[1] > 0 else None


def months_above(px, m, lookback=LOOKBACK):
    return sum(1 for k in range(lookback) if above_average(px, prev_month(m, k) if k else m))


def largest_fall(px, m, lookback=LOOKBACK):
    """Largest fall from a high over the month-ends m-lookback .. m (a positive number), None if any is missing."""
    closes = [_close(px, prev_month(m, k) if k else m) for k in range(lookback, -1, -1)]
    if any(c is None for c in closes):
        return None
    high, worst = closes[0], 0.0
    for c in closes:
        high = max(high, c)
        worst = max(worst, 1 - c / high)
    return worst


def is_steady(px, m, cap, size_line):
    if cap is None or cap < size_line:
        return False
    fall = largest_fall(px, m)
    return fall is not None and fall < MAX_FALL and months_above(px, m) >= MONTHS_ABOVE


def worst_ahead(px, m, months=6):
    """Lowest of the next `months` month-end closes against the close at m, as a fall (<= 0); None if not all known."""
    now = _close(px, m)
    if now is None:
        return None
    later, nxt = [], m
    for _ in range(months):
        y, mo = map(int, nxt.split("-"))
        nxt = f"{y + (mo == 12):04d}-{mo % 12 + 1:02d}"
        c = _close(px, nxt)
        if c is None:
            return None
        later.append(c)
    return min(0.0, min(later) / now - 1)
