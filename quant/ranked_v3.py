"""Ranked list v3: the same v2 score, listed as larger, spread-out companies.

Pre-registered in docs/RANKED_V3_PREREGISTRATION.md. Two rules on top of the v2 order (best score first):
only companies worth at least MIN_CAP at the month-end close are listed, and the top 20 holds at most
PER_INDUSTRY companies from one industry (a further one moves to just below the top 20, in score order).
"""
MIN_CAP = 2e9
PER_INDUSTRY = 3
TOP = 20


def v3_order(order, caps, industries, min_cap=MIN_CAP, per_industry=PER_INDUSTRY, top=TOP):
    """order: v2 symbols, best first; caps: {sym: market value}; industries: {sym: industry}."""
    big = [s for s in order if caps.get(s) is not None and caps[s] >= min_cap]
    head, rest, count = [], [], {}
    for s in big:
        ind = industries.get(s)
        if len(head) < top and (ind is None or count.get(ind, 0) < per_industry):
            head.append(s)
            count[ind] = count.get(ind, 0) + 1
        else:
            rest.append(s)
    return head + rest


def concentration(order, caps, industries, min_cap=MIN_CAP, top=TOP):
    """Most companies from one industry, and companies under min_cap, in the first `top` of an order."""
    head = order[:top]
    counts = {}
    for s in head:
        counts[industries.get(s)] = counts.get(industries.get(s), 0) + 1
    return {"most_from_one_industry": max(counts.values()) if counts else 0,
            "industries": len(counts), "small": sum(1 for s in head if (caps.get(s) or 0) < min_cap)}
