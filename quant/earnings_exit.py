"""Sell a Ranked stock after bad results? (pre-registered in docs/EARNINGS_DROP_EXIT_PREREGISTRATION.md).

Pure functions: results events from SEC submissions (8-K Item 2.02), the reaction day and reaction, which
holdings would be sold, and the portfolio after costs with those sales.
"""
from bisect import bisect_left, bisect_right
from datetime import datetime, time

from . import costs
from .point_in_time import new_york_time


def results_events(parts):
    """parts: the company's SEC submissions JSON objects (main file's filings.recent and any extra files).
    Returns sorted unique [(filing_date, acceptance_time)] for 8-K / 8-K/A filings with Item 2.02."""
    out = set()
    for block in parts:
        forms = block.get("form") or []
        dates = block.get("filingDate") or []
        accepted = block.get("acceptanceDateTime") or []
        items = block.get("items") or []
        for i, form in enumerate(forms):
            if form not in ("8-K", "8-K/A") or i >= len(dates) or i >= len(items):
                continue
            if "2.02" not in str(items[i]).replace(" ", "").split(","):
                continue
            out.add((dates[i], accepted[i] if i < len(accepted) else ""))
    return sorted(out)


def submission_blocks(main_json, extra_jsons=()):
    """The filing tables of one company: filings.recent from the main file, plus each extra file as-is."""
    blocks = [((main_json or {}).get("filings") or {}).get("recent") or {}]
    blocks += [e for e in extra_jsons if e]
    return blocks


def _conservative_close(day):
    """NYSE-style fallback where daily bars supply dates but not session hours."""
    holiday_eve = (day.month == 7 and day.day in (1, 2, 3)) or (day.month == 12 and day.day == 24)
    after_thanksgiving = day.month == 11 and day.weekday() == 4 and 23 <= day.day <= 29
    return time(13) if holiday_eve or after_thanksgiving else time(16)


def reaction_day(days, filing_date, accepted, *, session_closes=None):
    """First modeled reaction close after an offset-bearing SEC acceptance.

    The EDGAR filing date is metadata, not a source of the accepted day.
    session_closes may provide verified New York wall-clock close times by date.
    If acceptance is missing, malformed or naive, no event is assigned.
    """
    if not isinstance(accepted, str) or "T" not in accepted:
        return None
    try:
        local = new_york_time(datetime.fromisoformat(accepted))
    except (ValueError, OverflowError):
        return None
    day = local.date().isoformat()
    i = bisect_left(days, day)
    if i < len(days) and days[i] == day:
        close = (session_closes or {}).get(day, _conservative_close(local.date()))
        if local.time() >= close:
            i += 1
    return days[i] if i < len(days) else None


def close_on_or_before(days, close, day):
    i = bisect_right(days, day) - 1
    return (days[i], close[days[i]]) if i >= 0 else (None, None)


def find_sales(months, month_end_day, holdings, daily, events, threshold=-0.10, lag=0):
    """Holdings sold after a bad results reaction.

    holdings[m]: symbols held from the close of month_end_day[m] to the close of the next month-end.
    daily[s] = (sorted days, {day: close}); events[s] = [(filing_date, accepted)].
    Returns {(m, s): {...}} and every results event seen while held (for the reaction-size table)."""
    sales, seen = {}, []
    for k, m in enumerate(months[:-1]):
        start, end = month_end_day[m], month_end_day[months[k + 1]]
        for s in holdings.get(m, []):
            if s not in daily:
                continue
            days, close = daily[s]
            _, c0 = close_on_or_before(days, close, start)
            end_day, c_end = close_on_or_before(days, close, end)
            if c0 is None or c_end is None or end_day <= start:
                continue
            for filing_date, accepted in events.get(s, []):
                if filing_date > end:
                    break
                rd = reaction_day(days, filing_date, accepted)
                if rd is None or not (start < rd <= end):
                    continue
                i = days.index(rd)
                if i == 0:
                    continue
                reaction = close[rd] / close[days[i - 1]] - 1
                after_reaction = c_end / close[rd] - 1
                seen.append({"month": m, "symbol": s, "day": rd, "reaction": reaction, "after": after_reaction})
                if (m, s) in sales or reaction > threshold:
                    continue
                j = i + lag
                if j >= len(days) or days[j] > end:
                    continue
                sale_day = days[j]
                sales[(m, s)] = {"month": m, "symbol": s, "reaction_day": rd, "sale_day": sale_day, "reaction": reaction,
                                 "to_sale": close[sale_day] / c0 - 1, "after_sale": c_end / close[sale_day] - 1}
    return sales, seen


def simulate_with_sales(months, data, sales, park=None, variant="buffer"):
    """costs.simulate with mid-month sales. A sold holding earns its return up to the sale, pays the sale cost,
    then earns `park` (None = cash 0%; else {(m, s): return from the sale day to month-end}) and is not held
    at the next rebalance (buying it back pays the cost again)."""
    held, out = [], []
    for m in months:
        d = data.get(m)
        if not d or len(d["order"]) < costs.TOP:
            continue
        alive = [s for s in held if s in d["ret"]]
        new = costs.choose(d["order"], alive, variant, m) if d["order"] else alive
        w = 1 / len(new)
        sells = [s for s in held if s not in new]
        buys = [s for s in new if s not in held]
        cost = sum(w * costs.one_way_cost(d["dv"].get(s)) for s in sells) + sum(w * costs.one_way_cost(d["dv"].get(s)) for s in buys)
        rets, sold = [], []
        for s in new:
            sale = sales.get((m, s))
            if sale:
                after = park.get((m, s), 0.0) if park else 0.0
                rets.append((1 + sale["to_sale"]) * (1 - costs.one_way_cost(d["dv"].get(s))) * (1 + after) - 1)
                sold.append(s)
            else:
                rets.append(d["ret"].get(s, 0.0))
        gross = sum(rets) / len(rets)
        out.append({"month": m, "gross": gross, "cost": cost, "net": (1 + gross) * (1 - cost) - 1, "swaps": len(buys),
                    "holdings": new, "sold": sold})
        held = [s for s in new if s not in sold]
    return out


def benefits(sales, data):
    """Per sale: -(return from the sale to month-end) - the sale cost. Positive = selling helped."""
    return [{**v, "benefit": -v["after_sale"] - costs.one_way_cost(data.get(v["month"], {}).get("dv", {}).get(v["symbol"]))}
            for v in sales.values()]


BUCKETS = ((-1.0, -0.15), (-0.15, -0.10), (-0.10, -0.05), (-0.05, 0.0), (0.0, 0.05), (0.05, 10.0))


def reaction_table(seen):
    """Mean return from the reaction-day close to month-end, by reaction size (all results events while held)."""
    table = []
    for lo, hi in BUCKETS:
        rows = [e["after"] for e in seen if lo < e["reaction"] <= hi]
        table.append({"reaction_from": lo, "reaction_to": hi, "events": len(rows),
                      "after_mean": sum(rows) / len(rows) if rows else None})
    return table
