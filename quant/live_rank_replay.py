"""Offline comparison of archived live selections, not a reconstruction or a trading system.

Calendar keys are New York exchange session dates, with timezone-aware regular open/close.
A basket must be captured after its decision close. The next regular open after the capture,
not an earlier open after the decision date, begins the period. Holding returns and SPY share
the same next-rebalance open. Unfilled slots are
cash at zero return; unknown prices are not. This never updates the versioned track record.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path
from bisect import bisect_right
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
from decimal import Decimal as D, localcontext
from typing import Callable, Mapping, Sequence

from .pit_returns import ListingWindow, PITReturns, PriceMark, Session, TerminalProceeds


@dataclass(frozen=True)
class Candidate:
    security_id: str
    dollar_volume: D | None


@dataclass(frozen=True)
class Basket:
    decision: date
    captured_at: datetime
    source: str
    holdings: tuple[Candidate, ...]


@dataclass(frozen=True)
class MarkedReturn:
    value: D | None
    terminal: bool = False


@dataclass(frozen=True)
class ReplayPeriod:
    decision: date
    entry: date
    exit: date
    entry_delay_sessions: int
    gross: D | None
    cost: D | None
    net: D | None
    benchmark: D | None
    missing: tuple[str, ...]


def _month(d: date) -> int:
    return d.year * 12 + d.month


def _aware(t: datetime) -> bool:
    return t.tzinfo is not None and t.utcoffset() is not None


def _cost(dv: D | None) -> D:
    if dv is not None and dv >= 100_000_000:
        return D("0.0015")
    if dv is not None and dv >= 20_000_000:
        return D("0.0025")
    if dv is not None and dv >= 5_000_000:
        return D("0.0040")
    return D("0.0070")


def _valid_return(mark: MarkedReturn | None) -> bool:
    return mark is not None and mark.value is not None and mark.value.is_finite() and mark.value >= -1


def replay(
    sessions: Mapping[date, tuple[datetime, datetime]],
    baskets: Sequence[Basket],
    benchmark_id: str,
    resolve: Callable[[tuple[str, ...], date, date], Mapping[str, MarkedReturn]],
    *,
    slots: int = 20,
    evaluated_at: datetime | None = None,
) -> list[ReplayPeriod]:
    """Use archived memberships as provided; no outcome-dependent sorting or substitutions.

    Weights use fixed 1/slots per name. A complete period determines carried weights for the
    next rebalance. An unknown stock outcome poisons that carry rather than biasing it toward
    the remaining survivors. A verified delisting payoff becomes cash. Costs use the absolute
    change in each modeled stock weight, including retained names that need resizing.
    """
    if slots < 1 or not benchmark_id:
        raise ValueError("invalid portfolio definition")
    days = sorted(sessions)
    for opened, closed in sessions.values():
        if not (_aware(opened) and _aware(closed) and opened < closed):
            raise ValueError("session timestamps must be timezone-aware and ordered")
    if evaluated_at is not None and not _aware(evaluated_at):
        raise ValueError("evaluation timestamp must include a time zone")
    opens = [sessions[day][0] for day in days]
    if any(sessions[a][1] >= sessions[b][0] for a, b in zip(days, days[1:])):
        raise ValueError("calendar sessions overlap or are out of order")
    scheduled = []
    previous_decision = None
    for basket in baskets:
        if basket.decision not in sessions:
            raise ValueError("decision is not an exchange session")
        pos = bisect_right(days, basket.decision)
        if pos == len(days) or _month(days[pos]) == _month(basket.decision):
            raise ValueError("decision must be at month-end with the next exchange session supplied")
        if _month(days[pos]) != _month(basket.decision) + 1:
            raise ValueError("calendar must cover consecutive months")
        if previous_decision and _month(basket.decision) != _month(previous_decision) + 1:
            raise ValueError("baskets must cover consecutive monthly periods in date order")
        previous_decision = basket.decision
        if not basket.source.strip() or not _aware(basket.captured_at) or not (
            sessions[basket.decision][1] <= basket.captured_at
        ):
            raise ValueError("capture must be sourced and occur after the decision close")
        at = bisect_right(opens, basket.captured_at)
        if at == len(days) or _month(days[at]) != _month(basket.decision) + 1:
            raise ValueError("capture requires a future session open within its intended month")
        holdings = {h.security_id: h.dollar_volume for h in basket.holdings}
        if (len(holdings) != len(basket.holdings) or len(holdings) > slots or benchmark_id in holdings
            or any(not sid.strip() or (dv is not None and (not dv.is_finite() or dv < 0))
                   for sid, dv in holdings.items())):
            raise ValueError("invalid or duplicate archived holding")
        scheduled.append((basket, days[at], at - pos, holdings))
    periods = []
    carry: dict[str, D] | None = {}
    liquidity = {}
    with localcontext() as ctx:
        ctx.prec = 34
        weight = D(1) / slots
        for i, ((basket, entry, delay, holdings), (_, exit, _, _)) in enumerate(zip(scheduled, scheduled[1:])):
            if evaluated_at is not None and sessions[exit][0] > evaluated_at:
                break
            marks = resolve((*holdings, benchmark_id), entry, exit)
            missing = tuple(sid for sid in (*holdings, benchmark_id) if not _valid_return(marks.get(sid)) or (sid == benchmark_id and marks[sid].terminal))
            gross = cost = net = benchmark = None
            if benchmark_id not in missing:
                benchmark = marks[benchmark_id].value
                if i == 0:
                    benchmark = (1 + benchmark) * (1 - D("0.0010")) - 1
            targets = dict.fromkeys(holdings, weight)
            if carry is not None:
                cost = sum((abs(targets.get(s, D(0)) - carry.get(s, D(0))) *
                            _cost(holdings.get(s, liquidity.get(s))) for s in targets.keys() | carry.keys()), D(0))
            if not any(s in missing for s in holdings):
                gross = sum((weight * marks[s].value for s in holdings), D(0))
                if cost is not None:
                    net = (1 + gross) * (1 - cost) - 1
                    carry = ({s: weight * (1 + marks[s].value) / (1 + gross)
                              for s in holdings if not marks[s].terminal and marks[s].value > -1}
                             if gross > -1 else None)
            else:
                carry = None
            periods.append(ReplayPeriod(basket.decision, entry, exit, delay, gross, cost, net, benchmark, missing))
            liquidity = holdings
    return periods


def _utc(value: str) -> datetime:
    at = datetime.fromisoformat(value)
    if not _aware(at):
        raise ValueError("archive timestamps must include a time zone")
    return at.astimezone(timezone.utc)


def _return_stats(periods: Sequence[ReplayPeriod]) -> dict:
    paired = [p for p in periods if p.net is not None and p.benchmark is not None]
    result = {"paired_months": len(paired), "total_months": len(periods),
              "mean_excess": None, "net_total": None, "benchmark_total": None}
    if not periods or len(paired) != len(periods):
        return result  # no misleading complete-looking aggregate over an incomplete time series
    with localcontext() as ctx:
        ctx.prec = 34
        nav, benchmark = D(1), D(1)
        for period in paired:
            nav *= 1 + period.net
            benchmark *= 1 + period.benchmark
        result.update(mean_excess=sum(p.net - p.benchmark for p in paired) / len(paired),
                      net_total=nav - 1, benchmark_total=benchmark - 1)
    return result


def replay_archive(raw: bytes) -> dict:
    """Versioned JSON entry point. Timestamps and identities must be verified upstream."""
    doc = json.loads(raw, parse_float=D)
    commit = doc["implementation_commit"]
    if (doc["schema_version"] != 1 or doc["mode"] not in ("archived", "synthetic")
        or not re.fullmatch(r"[0-9a-f]{40}", commit)
        or not doc["rule_id"].strip() or not doc["calendar_source"].strip()
        or not doc["price_basis"].strip()):
        raise ValueError("archive provenance is missing or invalid")
    d = date.fromisoformat
    basis = doc["price_basis"]
    evaluation = _utc(doc["evaluated_at"])
    calendar = [Session(d(r["session"]), _utc(r["open_at"]), _utc(r["close_at"])) for r in doc["sessions"]]
    windows = [ListingWindow(r["security_id"], d(r["first_session"]),
                             d(r["last_session"]) if r.get("last_session") else None) for r in doc["listings"]]
    marks = [PriceMark(r["security_id"], d(r["session"]), D(r["value"]), basis,
                       _utc(r["available_at"]), r["source"], r["kind"]) for r in doc["marks"]]
    terminal = [TerminalProceeds(r["security_id"], _utc(r["effective_at"]), D(r["value"]), basis,
                                 _utc(r["available_at"]), r["source"]) for r in doc.get("terminal_proceeds", [])]
    lookup = PITReturns(calendar, windows, marks, terminal)
    source_outcomes = {}

    def resolve(ids, entry, exit):
        result = lookup.evaluate(ids, entry_session=entry, horizon_session=exit,
                                 evaluated_at=evaluation, entry_mark="open", exit_mark="open")
        source_outcomes[entry] = {sid: {"status": mark.status, "reason": mark.reason,
                                      "entry_source": mark.entry.source if mark.entry else None,
                                      "exit_source": mark.exit.source if mark.exit else None}
                                  for sid, mark in result.outcomes.items()}
        return {sid: MarkedReturn(x.value, x.status == "terminal") for sid, x in result.outcomes.items()}

    baskets = [Basket(d(r["decision"]), _utc(r["captured_at"]), r["source"],
                      tuple(Candidate(h["security_id"], D(h["dollar_volume"]) if h.get("dollar_volume") is not None
                                      else None) for h in r["holdings"])) for r in doc["baskets"]]
    if any(x.captured_at > evaluation for x in baskets):
        raise ValueError("capture cannot be later than the evaluation time")
    periods = replay({s.day: (s.open_at, s.close_at) for s in calendar}, baskets, doc["benchmark_id"], resolve, evaluated_at=evaluation)
    return {"schema_version": 1, "method": "archived-live-selection/open-to-open-v1",
            "input_sha256": hashlib.sha256(raw).hexdigest(), "mode": doc["mode"],
            "rule_id": doc["rule_id"], "implementation_commit": commit,
            "price_basis": basis, "calendar_source": doc["calendar_source"], "benchmark_id": doc["benchmark_id"],
            "evaluated_at": evaluation, "status": "diagnostic_only",
            "unscored_captures": len(baskets) - len(periods), "summary": _return_stats(periods),
            "periods": [asdict(p) | {"capture_source": baskets[i].source, "captured_at": baskets[i].captured_at,
                                    "observations": source_outcomes[p.entry]} for i, p in enumerate(periods)]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    print(json.dumps(replay_archive(args.archive.read_bytes()), default=str, indent=2))


if __name__ == "__main__":
    main()
