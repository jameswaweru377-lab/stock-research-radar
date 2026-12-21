"""Put SEC share counts on the split basis of a given day, from dated split records.

Live correction (split-records-v1), not part of any frozen backtest: callers opt in by passing split records.
A count is dated by its own instant date. If a split took effect between that date and the day the count was
filed, the filer may or may not have restated it, so it is unavailable rather than guessed.
Limits: relies on Alpaca's records being complete, looks them up by today's ticker, and SEC company facts do
not say which share class a single count covers.
"""
from datetime import date
import time
from urllib.parse import urlencode

VERSION = "split-records-v1"
CONCEPT = "EntityCommonStockSharesOutstanding"
URL = "https://data.alpaca.markets/v1/corporate-actions?"


def fetch_splits(symbols, headers, start, end, *, get, pause=0.31):
    """{symbol: [(ex_date, new shares per old share)]} for every symbol asked. A bad response raises."""
    out = {s: [] for s in symbols}
    for i in range(0, len(symbols), 100):
        query = {"symbols": ",".join(symbols[i:i + 100]), "types": "forward_split,reverse_split",
                 "start": start, "end": end, "limit": 1000}
        while True:
            time.sleep(pause)
            data = get(URL + urlencode(query), headers)
            actions = data["corporate_actions"]
            for row in actions.get("forward_splits", []) + actions.get("reverse_splits", []):
                if row["symbol"] in out:
                    out[row["symbol"]].append((row["ex_date"], row["new_rate"] / row["old_rate"]))
            if not data.get("next_page_token"):
                break
            query["page_token"] = data["next_page_token"]
    return {s: sorted(set(v)) for s, v in out.items()}


def share_count(rows, known, on_or_before=None):
    """(value, dated, filed, ambiguous) of the newest known count, or None. `rows` are all facts seen so far."""
    found = [(k[2], r) for k, r in known.items() if k[0] == CONCEPT and (on_or_before is None or k[2] <= on_or_before)]
    if not found:
        return None
    end, row = max(found, key=lambda x: x[0])
    # Two different numbers for one date in one filing: probably two share classes.
    values = {r["value"] for r in rows if r["concept"] == CONCEPT and r["end"] == end and r["accession"] == row["accession"]}
    return float(row["value"]), end, row["usable_from"], len(values) > 1


def on_basis(count, events, day):
    """The count in the shares of `day`, or None when the basis cannot be verified. Splits after `day` are ignored."""
    if count is None or events is None:
        return None
    value, dated, filed, ambiguous = count
    events = [(date.fromisoformat(ex), factor) for ex, factor in events]
    if ambiguous or value <= 0 or any(dated < ex <= filed for ex, _ in events):
        return None
    for ex, factor in events:
        if dated < ex <= day:
            value *= factor
    return value


def corrected(values, events, day):
    """(shares for market value, share growth) on the basis of `day`."""
    new, old = values["share_counts"]
    now, before = on_basis(new, events, day), on_basis(old, events, day)
    growth = now / before - 1 if now and before and 300 <= (new[1] - old[1]).days <= 460 else None
    return now if values["shares"] else None, growth
