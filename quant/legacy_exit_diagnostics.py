"""Ticker-keyed legacy exposure and conditional exit stress, not a repaired backtest."""

from collections import Counter, defaultdict
from datetime import date, timedelta

STRESSES = {"minus_30_pct": -0.30, "minus_100_pct": -1.0}
SCOPE = "guarded_legacy_symbol_panel_not_repaired_or_realized"


def price_caps(linked, all_rows):
    """Return safe caps and the historical caps blocked for active symbols.

    Use the pre-filter link rows: an active issuer can be outside a study's
    universe, but the provider's symbol can still refer to that active issue.
    Retain the old last-row-wins policy for inactive-only symbols.
    """
    active = {r["symbol"] for r in all_rows if r["status"] == "active" and r["symbol"]}
    old = {r["symbol"]: (date.fromisoformat(r["last_report"]) + timedelta(days=365)).isoformat()
           for r in linked if r["status"] == "inactive" and r["last_report"]}
    return ({s: end for s, end in old.items() if s not in active},
            {s: end for s, end in old.items() if s in active})


def exposure(candidates, blocked_caps, adjusted, raw, missing_exits):
    ciks = defaultdict(set)
    for row in candidates:
        ciks[row["symbol"]].add(row["cik"])
    misses = Counter(s for symbols in missing_exits.values() for s in symbols)
    collisions = sorted((s for s in ciks if len(ciks[s]) > 1),
                        key=lambda s: (-misses[s], -len(ciks[s]), s))
    truncated = sorted(s for s, end in blocked_caps.items()
                       if any(bar[0] > end for panel in (adjusted, raw) for bar in panel.get(s, {}).values()))
    return {"ticker_collisions": len(collisions),
            "top_collisions": [{"ticker": s, "ciks": sorted(ciks[s]), "missing_exit_count": misses[s]}
                               for s in collisions[:20]],
            "truncated_active_symbols": len(truncated),
            "truncated_active_tickers": truncated,
            "blocked_active_caps": len(blocked_caps),
            "missing_exit_count": sum(misses.values()),
            "missing_exits_by_month": {m: len(symbols) for m, symbols in missing_exits.items() if symbols}}


def stress_rows(eligible, gated, missing, loss):
    return ({s: loss if s in missing else v for s, v in eligible.items()},
            {s: {**row, "ret": loss} if s in missing else row for s, row in gated.items()})


def stress_cost_rows(rows, missing_exits, loss):
    """Shock prior 0% omissions, freezing holdings, costs and month selection."""
    out = []
    for row in rows:
        stressed = sum(s in missing_exits.get(row["month"], ()) for s in row["holdings"])
        gross = row["gross"] + loss * stressed / len(row["holdings"])
        out.append({**row, "gross": gross, "net": (1 + gross) * (1 - row["cost"]) - 1})
    return out
