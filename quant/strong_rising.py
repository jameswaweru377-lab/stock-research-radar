""""Strong and rising" list: rising on every timeframe, backed by a growing business.

Pre-registered in docs/STRONG_AND_RISING_PREREGISTRATION.md. Pure functions on month-end closes (oldest first,
adjusted) and point-in-time SEC figures. Also holds the monthly stand-in for Rising steadily used as a comparison.
"""
from math import log, sqrt

MIN_R1, MIN_R3, MIN_R6, MIN_R12 = 0.0, 0.0, 0.10, 0.25
MAX_FROM_HIGH = -0.15
MIN_REV_GROWTH = 0.10
MIN_PRICE, MIN_DOLLARS, MIN_CAP = 5.0, 5e6, 3e8
GROWTH_CAP = 10.0

# Rising steadily (live rules in src/lib/market/momentum-leaders.ts), read from month-end closes.
RS_MIN_DOLLARS, RS_MIN_R12_1, RS_MIN_R6, RS_MIN_R3 = 10e6, 0.40, 0.0, -0.05
RS_MAX_FROM_HIGH, RS_MIN_DRAWDOWN6, RS_MIN_UP_MONTHS = -0.20, -0.35, 7


def _mean(xs):
    return sum(xs) / len(xs)


def metrics(closes):
    """closes: at least 13 month-end closes, oldest first, the last at the month being checked."""
    if len(closes) < 13 or any(c is None or c <= 0 for c in closes[-13:]):
        return None
    c = closes
    return {"r1": c[-1] / c[-2] - 1, "r3": c[-1] / c[-4] - 1, "r6": c[-1] / c[-7] - 1, "r12": c[-1] / c[-13] - 1,
            "above_avg": c[-1] > _mean(c[-10:]), "from_high": c[-1] / max(c[-12:]) - 1}


def is_rising(m):
    return bool(m) and m["r1"] > MIN_R1 and m["r3"] > MIN_R3 and m["r6"] >= MIN_R6 and m["r12"] >= MIN_R12 \
        and m["above_avg"] and m["from_high"] >= MAX_FROM_HIGH


def ni_growth(ni, ni_prev):
    """Net income change on a year earlier, capped; None when either figure is missing."""
    if ni is None or ni_prev is None:
        return None
    if ni_prev <= 0:
        return GROWTH_CAP if ni > ni_prev else -GROWTH_CAP
    return max(-GROWTH_CAP, min(GROWTH_CAP, (ni - ni_prev) / ni_prev))


def is_growing(ni, ni_prev, rev_growth):
    return ni is not None and ni > 0 and ni_prev is not None and ni > ni_prev \
        and rev_growth is not None and rev_growth >= MIN_REV_GROWTH


def is_tradable(price, dollars, cap):
    return price is not None and price >= MIN_PRICE and (dollars or 0) >= MIN_DOLLARS and cap is not None and cap >= MIN_CAP


def _ranks(values):
    known = sorted((v, k) for k, v in values.items())
    n, out, i = len(known), {}, 0
    while i < n:
        j = i
        while j + 1 < n and known[j + 1][0] == known[i][0]:
            j += 1
        for k in range(i, j + 1):
            out[known[k][1]] = (i + j) / 2 / (n - 1) if n > 1 else 1.0
        i = j + 1
    return out


ORDER_PARTS = ("r3", "r6", "r12", "rev_growth", "ni_growth")


def order(rows):
    """rows: {sym: {r3, r6, r12, rev_growth, ni_growth}} of stocks that pass -> symbols, best first."""
    if not rows:
        return []
    ranks = {p: _ranks({s: v[p] for s, v in rows.items()}) for p in ORDER_PARTS}
    score = {s: _mean([ranks[p][s] for p in ORDER_PARTS]) for s in rows}
    return sorted(rows, key=lambda s: (-score[s], s))


def classify(closes, price, dollars, cap, ni, ni_prev, rev_growth):
    """'main', 'tiny' (passes the rising and growth rules but is under $5 or $300M) or None."""
    m = metrics(closes)
    if not is_rising(m) or not is_growing(ni, ni_prev, rev_growth):
        return None
    if is_tradable(price, dollars, cap):
        return "main"
    small = (price is not None and price < MIN_PRICE) or (cap is not None and cap < MIN_CAP)
    return "tiny" if small else None


# ---------------------------------------------------------------- Rising steadily, monthly stand-in
def rs_metrics(closes):
    """closes: at least 14 month-end closes, oldest first."""
    if len(closes) < 14 or any(c is None or c <= 0 for c in closes[-14:]):
        return None
    c = closes
    rets = [log(c[i] / c[i - 1]) for i in range(len(c) - 6, len(c))]
    mu = _mean(rets)
    vol = sqrt(_mean([(r - mu) ** 2 for r in rets])) * sqrt(12)
    peak, dd = 0.0, 0.0
    for x in c[-7:]:
        peak = max(peak, x)
        dd = min(dd, x / peak - 1)
    return {"r12_1": c[-2] / c[-14] - 1, "r6": c[-1] / c[-7] - 1, "r3": c[-1] / c[-4] - 1,
            "above_avg": c[-1] > _mean(c[-10:]), "from_high": c[-1] / max(c[-12:]) - 1, "drawdown6m": dd,
            "up_months": sum(c[i] > c[i - 1] for i in range(len(c) - 12, len(c))), "volatility": vol}


def rs_passes(m, price, dollars, ni):
    return bool(m) and price is not None and price >= MIN_PRICE and (dollars or 0) >= RS_MIN_DOLLARS \
        and not (ni is not None and ni <= 0) and m["r12_1"] >= RS_MIN_R12_1 and m["r6"] > RS_MIN_R6 \
        and m["r3"] > RS_MIN_R3 and m["above_avg"] and m["from_high"] >= RS_MAX_FROM_HIGH \
        and m["drawdown6m"] >= RS_MIN_DRAWDOWN6 and m["up_months"] >= RS_MIN_UP_MONTHS


def rs_order(rows):
    """rows: {sym: rs_metrics} of stocks that pass -> symbols, best first (live weights 35/25/25/15)."""
    if not rows:
        return []
    a = _ranks({s: m["r12_1"] / max(m["volatility"], 0.05) for s, m in rows.items()})
    b = _ranks({s: m["r6"] for s, m in rows.items()})
    c = _ranks({s: m["up_months"] for s, m in rows.items()})
    d = _ranks({s: m["from_high"] for s, m in rows.items()})
    score = {s: 0.35 * a[s] + 0.25 * b[s] + 0.25 * c[s] + 0.15 * d[s] for s in rows}
    return sorted(rows, key=lambda s: (-score[s], s))


def pad_with_spy(order_list, top=20):
    """Places left empty when fewer than `top` stocks pass are held in SPY (placeholder symbols)."""
    need = max(0, top - len(order_list))
    return list(order_list) + [f"SPY#{i}" for i in range(1, need + 1)]
