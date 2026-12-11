"""Trading-cost simulation shared by the cost tests (pre-registered in docs/TRADING_COSTS_TEST_PREREGISTRATION.md).

Pure functions: given, for each month-end, the ranked list (best first), each stock's dollar volume and the
next month's returns, simulate a 20-stock equal-weight portfolio held monthly, monthly with a buffer, or
quarterly, and charge costs on every stock bought or sold.
"""
TOP, BUFFER = 20, 40
BROKER_FX = 0.0010


def one_way_cost(dollar_volume):
    """Spread + impact by liquidity, plus broker/currency fees."""
    dv = dollar_volume or 0.0
    impact = 0.0005 if dv >= 100e6 else 0.0015 if dv >= 20e6 else 0.0030 if dv >= 5e6 else 0.0060
    return impact + BROKER_FX


def is_rebalance(month, variant):
    return variant != "quarterly" or month[5:7] in ("03", "06", "09", "12")


def choose(order, held, variant, month):
    """Next holdings. order: ranked symbols best first; held: current holdings."""
    if not held or variant == "monthly" or (variant == "quarterly" and is_rebalance(month, variant)):
        return order[:TOP]
    if variant == "quarterly":
        return held
    keep = [s for s in held if s in order[:BUFFER]]
    for s in order:
        if len(keep) >= TOP:
            break
        if s not in keep:
            keep.append(s)
    return keep


def simulate(months, data, variant):
    """data[m] = {"order": [...], "dv": {sym: dollar volume}, "ret": {sym: next-month return}}.
    Returns per-month rows with gross, cost, net and swaps."""
    held, out = [], []
    for m in months:
        d = data.get(m)
        if not d or len(d["order"]) < TOP:
            continue
        alive = [s for s in held if s in d["ret"]]  # a holding with no price this month was sold at its last close
        new = choose(d["order"], alive, variant, m) if d["order"] else alive
        if variant == "quarterly" and not is_rebalance(m, variant) and len(new) < TOP:
            for s in d["order"]:  # refill places left by stocks that stopped trading
                if len(new) >= TOP:
                    break
                if s not in new:
                    new.append(s)
        w = 1 / len(new)
        sells = [s for s in held if s not in new]
        buys = [s for s in new if s not in held]
        cost = sum(w * one_way_cost(d["dv"].get(s)) for s in sells) + sum(w * one_way_cost(d["dv"].get(s)) for s in buys)
        gross = sum(d["ret"].get(s, 0.0) for s in new) / len(new)
        out.append({"month": m, "gross": gross, "cost": cost, "net": (1 + gross) * (1 - cost) - 1, "swaps": len(buys), "holdings": new})
        held = new
    return out


def compound(xs):
    v = 1.0
    for x in xs:
        v *= 1 + x
    return v - 1


def max_drawdown(xs):
    v, peak, dd = 1.0, 1.0, 0.0
    for x in xs:
        v *= 1 + x
        peak = max(peak, v)
        dd = min(dd, v / peak - 1)
    return dd


def simulate_switch(months, data, market_up, spy, mode):
    """Buffer portfolio while the market is up; otherwise hold SPY ("spy") or cash ("cash"). Switches pay costs.
    market_up[m] -> bool or None (unknown counts as up); spy[m] -> SPY return for month m."""
    base = {r["month"]: r for r in simulate(months, data, "buffer")}
    out, state, held = [], "stocks", []
    for m in months:
        r = base.get(m)
        if not r or m not in spy:
            continue
        dv = data[m]["dv"]
        if mode == "always" or market_up.get(m) is not False:
            cost = r["cost"] if state == "stocks" else (0.001 if state == "spy" else 0.0) + sum(one_way_cost(dv.get(s)) for s in r["holdings"]) / len(r["holdings"])
            out.append({"month": m, "net": (1 + r["gross"]) * (1 - cost) - 1, "spy": spy[m], "on": True})
            state, held = "stocks", r["holdings"]
        else:
            cost = (sum(one_way_cost(dv.get(s)) for s in held) / len(held) + (0.001 if mode == "spy" else 0.0)) if state == "stocks" and held else 0.0
            gross = spy[m] if mode == "spy" else 0.0
            out.append({"month": m, "net": (1 + gross) * (1 - cost) - 1, "spy": spy[m], "on": False})
            state, held = mode, []
    return out
