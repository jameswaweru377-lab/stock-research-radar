"""Ranked trend guard: the v3 list, with stocks in a falling trend moved below the rest.

Pre-registered in docs/RANKED_TREND_GUARD_PREREGISTRATION.md. A stock passes when its month-end close is at or
above its 10-month average and its 3-month return is at least SPY's. Passing stocks keep their score order and
come first; the v3 rules (ranked_v3.v3_order) are then applied unchanged.

Live since Dec 2026 with mode="average" only (the 10-month-average half; see the Result and the adoption note in
the pre-registration). The full guard did not pass and is kept for comparison.
"""
from . import ranked_v3 as v3
from .phase4_test import prev_month

AVG_MONTHS = 10
TREND_MONTHS = 3


def _close(px, m):
    row = px.get(m)
    return row[1] if row and row[1] and row[1] > 0 else None


def above_average(px, m, months=AVG_MONTHS):
    closes = [_close(px, prev_month(m, k) if k else m) for k in range(months)]
    if any(c is None for c in closes):
        return False
    return closes[0] >= sum(closes) / months


def trend_return(px, m, months=TREND_MONTHS):
    now, then = _close(px, m), _close(px, prev_month(m, months))
    return None if now is None or then is None else now / then - 1


def beats_market(px, spy_px, m, months=TREND_MONTHS):
    mine, market = trend_return(px, m, months), trend_return(spy_px, m, months)
    return mine is not None and market is not None and mine >= market


def passes(px, spy_px, m, mode="both"):
    if mode == "average":
        return above_average(px, m)
    if mode == "market":
        return beats_market(px, spy_px, m)
    return above_average(px, m) and beats_market(px, spy_px, m)


def guard_order(order, ok):
    """order: symbols best first; ok: {sym: bool}. Passing stocks first, each group in its original order."""
    return [s for s in order if ok.get(s)] + [s for s in order if not ok.get(s)]


def live_ratio(px, m, months=AVG_MONTHS - 1):
    """Average of the last `months` month-end closes (m and the ones before) over the close at m.

    For the live warning on the website: a later price p is under the 10-month average that includes it when
    p / close(m) < this ratio (p < the mean of the other nine). None when there is too little history."""
    closes = [_close(px, prev_month(m, k) if k else m) for k in range(months)]
    if any(c is None for c in closes):
        return None
    return sum(closes) / months / closes[0]


def below_average(order, adj, m):
    """Symbols whose month-end close is under their 10-month average (or too new to tell)."""
    return {s for s in order if not above_average(adj.get(s, {}), m)}


def guarded_order(order, caps, industries, adj, m, mode="both"):
    spy_px = adj.get("SPY", {})
    ok = {s: passes(adj.get(s, {}), spy_px, m, mode) for s in order}
    return v3.v3_order(guard_order(order, ok), caps, industries)
