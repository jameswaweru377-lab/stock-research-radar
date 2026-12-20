"""Offline Ranked repair report. No provider calls, reranking, or result publication."""

import argparse
from bisect import bisect_right
from collections import Counter
from dataclasses import asdict
from datetime import date, datetime, timezone
from decimal import Decimal as D, localcontext
import hashlib
import json
from pathlib import Path
import re

from .ewom import spearman, t_stat
from .live_rank_replay import Basket, Candidate, MarkedReturn, replay
from .pit_returns import ListingWindow, PITReturns, PriceMark, ReturnOutcome, Session, TerminalProceeds
from .ranked_security import IdentityIndex, IdentityResult, Security, SymbolWindow
from .ranked_repair_compare import compare


METHOD = "ranked/security-indexed-archived-open-to-open-v2"
COST_MODEL = "ranked-weight-change-spy-once-v1"
UNKNOWN_PREFIX = "@unresolved:"


def _time(value):
    at = datetime.fromisoformat(value)
    if at.utcoffset() is None:
        raise ValueError("timestamps require an offset")
    return at.astimezone(timezone.utc)


def _date(value):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError("dates require YYYY-MM-DD")
    return date.fromisoformat(value)


def _end(row, key):
    return _date(row[key]) if row.get(key) else None


def _number(value):
    if isinstance(value, bool):
        raise ValueError("boolean is not a price, return, or score")
    out = D(str(value))
    if not out.is_finite():
        raise ValueError("nonfinite number")
    return out


def _coverage(records):
    records = list(records)
    unknown = [r for r in records if r.value is None]
    return {"requested": len(records), "resolved": len(records) - len(unknown),
            "terminal_verified": sum(r.status == "terminal" for r in records), "unknown": len(unknown),
            "coverage_pct": D(100) * (len(records) - len(unknown)) / len(records) if records else None,
            "by_reason": dict(sorted(Counter(r.reason for r in unknown).items()))}


def _observation(outcome):
    def mark(m):
        return asdict(m) if m is not None else None
    return {"status": outcome.status, "value": outcome.value, "reason": outcome.reason,
            "entry_mark": mark(outcome.entry), "exit_mark": mark(outcome.exit)}


def _summary(periods):
    rows = [(p.net, p.benchmark) for p in periods if p.net is not None and p.benchmark is not None]
    out = dict(periods=len(periods), paired_periods=len(rows), mean_excess=None, net_total=None,
               benchmark_total=None, newey_west_t=None, max_drawdown=None)
    if not rows or len(rows) != len(periods):
        return out
    with localcontext() as ctx:
        ctx.prec = 34
        nav, benchmark, peak, worst = D(1), D(1), D(1), D(0)
        for net, market in rows:
            nav *= 1 + net
            benchmark *= 1 + market
            peak = max(peak, nav)
            worst = min(worst, nav / peak - 1)
        excess = [net - market for net, market in rows]
        sd = t_stat([float(x) for x in excess]) if len(excess) >= 3 else None
        return out | dict(mean_excess=sum(excess) / len(excess), net_total=nav - 1,
                          benchmark_total=benchmark - 1, newey_west_t=sd, max_drawdown=worst)


def repair(raw: bytes, *, legacy_report: bytes | None = None, legacy_crosswalk: bytes | None = None) -> dict:
    doc = json.loads(raw, parse_float=D)
    basis = doc["price_basis"]
    if (type(doc["schema_version"]) is not int or doc["schema_version"] != 2
        or doc["mode"] not in ("archived", "synthetic")
        or not re.fullmatch(r"[0-9a-f]{40}", doc["implementation_commit"])
        or not doc["rule_id"].strip() or not doc["calendar_source"].strip()
        or not basis.startswith("USD:") or len(basis.split(":")) < 3 or not all(basis.split(":"))):
        raise ValueError("invalid archive or price basis; require USD, adjustment policy and anchor")
    evaluation = _time(doc["evaluated_at"])
    slots = doc.get("slots", 20)
    if type(slots) is not int or slots < 1 or slots > 20:
        raise ValueError("slots must be an integer from 1 to 20")
    calendar = [Session(_date(r["session"]), _time(r["open_at"]), _time(r["close_at"])) for r in doc["sessions"]]
    if not calendar or any(a.day >= b.day for a, b in zip(calendar, calendar[1:])):
        raise ValueError("duplicate or out-of-order calendar sessions")
    calendar_days = {s.day for s in calendar}
    market = {s.day: (s.open_at, s.close_at) for s in calendar}
    securities = [Security(r["security_id"], r["cik"], r["share_class"],
                  ListingWindow(r["security_id"], _date(r["first_session"]), _end(r, "last_session")), r["source"])
                  for r in doc["securities"]]
    index = IdentityIndex(securities, [SymbolWindow(r["security_id"], r["ticker"], r["exchange"],
        _date(r["valid_from"]), _end(r, "valid_to"), _time(r["known_at"]), r["source"], r["confidence"])
        for r in doc["symbol_history"]])
    benchmark = doc["benchmark_id"]
    if benchmark not in index.securities:
        raise ValueError("benchmark must be in security registry")

    def identify(row, session, as_of):
        direct = row.get("security_id")
        ticker, exchange = row.get("ticker"), row.get("exchange")
        if direct is not None:
            if ticker is not None or exchange is not None or direct.startswith(UNKNOWN_PREFIX):
                raise ValueError("use security_id or ticker + exchange, not both")
            security = index.securities.get(direct)
            return IdentityResult(direct, None, (security.source,)) if security else IdentityResult(None, "missing_security_id")
        if ticker is None or exchange is None:
            raise ValueError("ticker references require an exchange MIC")
        return index.resolve(ticker, exchange, session, as_of)

    marks, rejected, last_mark = [], [], {}
    for row in doc["marks"]:
        session, available = _date(row["session"]), _time(row["available_at"])
        if session not in calendar_days:
            raise ValueError("mark must use a supplied regular exchange session")
        kind = row["kind"]
        if kind not in ("open", "close") or not row["basis"].strip():
            raise ValueError("marks require an open/close kind and a price basis")
        ref = (row.get("security_id"), row.get("ticker"), row.get("exchange"), kind)
        if ref in last_mark and session <= last_mark[ref]:
            raise ValueError("duplicate or out-of-order marks in a price stream")
        last_mark[ref] = session
        owner = identify(row, session, evaluation)
        if owner.security_id is None:
            rejected.append({"session":session, "ticker":row.get("ticker"), "security_id":row.get("security_id"),
                             "exchange":row.get("exchange"), "reason":owner.reason, "source":row["source"]})
            continue
        mark = PriceMark(owner.security_id, session, _number(row["value"]), row["basis"], available, row["source"], kind)
        window = index.securities[owner.security_id].listing
        if session < window.first_session or (window.last_session is not None and session > window.last_session):
            rejected.append({"session":session, "security_id":owner.security_id, "reason":"mark_outside_listing", "source":mark.source})
            continue
        marks.append(mark)
    terminal = []
    for r in doc.get("terminal_proceeds", []):
        sid = r["security_id"]
        if sid not in index.securities:
            raise ValueError("terminal proceeds require a registered security")
        terminal.append(TerminalProceeds(sid, _time(r["effective_at"]), _number(r["value"]), r["basis"],
                                         _time(r["available_at"]), r["source"]))
    engine = PITReturns(calendar, [s.listing for s in securities], marks, terminal)
    baskets, mapping, ranked_panels = [], {}, {}
    for row in doc["baskets"]:
        decision, captured = _date(row["decision"]), _time(row["captured_at"])
        if captured > evaluation:
            raise ValueError("capture cannot be later than evaluation")
        if len(row["holdings"]) > slots:
            raise ValueError("too many holdings")
        def resolve_candidates(candidates, group):
            result, originals, used = [], set(), set()
            for pos, h in enumerate(candidates):
                original = h.get("security_id"), h.get("ticker"), h.get("exchange")
                if original in originals:
                    raise ValueError("duplicate selected security reference")
                originals.add(original)
                identity = identify(h, decision, captured)
                sid = identity.security_id or f"{UNKNOWN_PREFIX}{decision}:{group}:{pos}"
                if sid in used or sid == benchmark:
                    raise ValueError("duplicate or benchmark member after mapping")
                used.add(sid)
                mapping[(decision, sid)] = asdict(identity) | {"reference": original}
                result.append((sid, h))
            return result
        holds = resolve_candidates(row["holdings"], "basket")
        baskets.append(Basket(decision, captured, row["source"], tuple(
            Candidate(sid, _number(h["dollar_volume"]) if h.get("dollar_volume") is not None else None) for sid,h in holds)))
        if "ranked_universe" in row:
            ranked_panels[decision] = [(sid, _number(h["score"])) for sid,h in resolve_candidates(row["ranked_universe"], "universe")]

    def outcomes(ids, decision, entry, exit):
        actual = engine.evaluate((s for s in ids if not s.startswith(UNKNOWN_PREFIX)),
                                 entry_session=entry,horizon_session=exit,evaluated_at=evaluation,
                                 entry_mark="open",exit_mark="open").outcomes
        for sid in ids:
            if sid.startswith(UNKNOWN_PREFIX):
                actual[sid] = ReturnOutcome("unknown",None,mapping[(decision,sid)]["reason"])
            else:
                outcome = actual[sid]
                if any(m is not None and m.basis != basis for m in (outcome.entry,outcome.exit)):
                    actual[sid] = ReturnOutcome("unknown",None,"incompatible_price_basis",outcome.entry,outcome.exit)
        return actual

    def run(target_slots, stress=None):
        source = {}
        selected = [Basket(b.decision,b.captured_at,b.source,b.holdings[:target_slots]) for b in baskets]
        opens = [s.open_at for s in calendar]
        entry_to_decision = {calendar[at].day:b.decision for b in selected
                             if (at := bisect_right(opens,b.captured_at)) < len(calendar)}
        def read(ids, entry, exit):
            decision = entry_to_decision[entry]
            actual = outcomes(ids,decision,entry,exit)
            source[entry] = actual
            return {sid:MarkedReturn(stress if stress is not None and sid != benchmark and r.value is None else r.value,
                        r.status == "terminal" or (stress is not None and sid != benchmark
                        and r.value is None and r.reason == "verified_terminal_unavailable"))
                    for sid,r in actual.items()}
        periods = replay(market, selected, benchmark, read, slots=target_slots,evaluated_at=evaluation)
        rendered, all_holdings, affected = [], [], Counter()
        for period in periods:
            values = source[period.entry]
            holdings = {k:v for k,v in values.items() if k != benchmark}
            all_holdings.extend(holdings.values())
            affected.update(s for s,v in holdings.items() if v.value is None)
            data = asdict(period) | {"coverage":_coverage(holdings.values()),
                "observations":{s:_observation(v) | {"identity":mapping.get((period.decision,s))} for s,v in holdings.items()},
                "benchmark_observation":_observation(values[benchmark])}
            if stress is not None:
                data["assumed_security_slots"] = [s for s,v in holdings.items() if v.value is None]
            rendered.append(data)
        return {"slots":target_slots,"coverage":_coverage(all_holdings),"summary":_summary(periods),"periods":rendered,
                "most_affected_references":[{"reference":s,"unknown_periods":n} for s,n in sorted(affected.items(),
                                             key=lambda item:(-item[1],item[0]))[:20]],
                "most_affected_months":[{"decision":p["decision"],"unknown":p["coverage"]["unknown"]}
                                        for p in sorted(rendered,key=lambda p:(-p["coverage"]["unknown"],p["decision"]))[:20]
                                        if p["coverage"]["unknown"]],
                "unscored_captures":len(selected)-len(periods)}

    strict = {"top10":run(min(10,slots)),"top20":run(slots)}
    ic_rows = []
    for period in strict["top20"]["periods"]:
        scored = ranked_panels.get(period["decision"])
        if not scored:
            ic_rows.append({"decision":period["decision"],"ic":None,"reason":"ranked_universe_not_supplied"})
            continue
        marks_at = outcomes((s for s,_ in scored),period["decision"],period["entry"],period["exit"])
        known = _coverage(marks_at.values())
        ic = None
        if len(scored) >= 3 and not known["unknown"]:
            ic = spearman([v for _,v in scored],[marks_at[s].value for s,_ in scored])
        ic_rows.append({"decision":period["decision"],"ic":ic,"coverage":known,
                        "reason":None if ic is not None else "unknown_or_insufficient_ranked_outcomes"})
    ic_values = [r["ic"] for r in ic_rows if r["ic"] is not None]
    full_ic = bool(ic_rows) and len(ic_rows) == len(ic_values)
    strict["ic"] = {"periods":ic_rows,"mean":sum(ic_values)/len(ic_values) if full_ic else None,
                    "newey_west_t":t_stat(ic_values) if full_ic and len(ic_values)>=3 else None}
    stress = {name:{"assumption":value,"top10":run(min(10,slots),value),"top20":run(slots,value)}
              for name,value in (("unresolved_minus_30",D("-.30")),("unresolved_minus_100",D("-1")))}
    identity_groups = index.recycled_symbols(evaluation)
    implementation = hashlib.sha256()
    for name in ("ranked_repair.py", "ranked_repair_compare.py", "ranked_security.py", "pit_returns.py", "live_rank_replay.py", "ewom.py"):
        implementation.update(name.encode() + b"\0" + Path(__file__).with_name(name).read_bytes())
    result = {"schema_version":2,"method":METHOD,"mode":doc["mode"],"rule_id":doc["rule_id"],
            "input_sha256":hashlib.sha256(raw).hexdigest(),"implementation_commit":doc["implementation_commit"],
            "repair_source_sha256":implementation.hexdigest(),"cost_model":COST_MODEL,
            "calendar_source":doc["calendar_source"],"evaluated_at":evaluation,"price_basis":basis,
            "benchmark_id":benchmark,"status":"diagnostic_only","verdict":"not_evaluated",
            "mapping_diagnostics":{"recycled_tickers":[g for g in identity_groups if g["status"]=="verified_reuse"],
                                   "overlapping_symbol_claims":[g for g in identity_groups if g["status"]=="overlapping_claims"],
                                   "unmapped_quote_count":len(rejected),
                                   "rejected_quotes":rejected,
                                   "legacy_truncated_series":None,"legacy_zero_imputations":None},
            "strict":strict,"stress":stress}
    result["comparison"] = compare(result,legacy_report,legacy_crosswalk,_summary)
    return result


def write_report(archive: Path, out: Path | None, *,
                 legacy_report: Path | None = None, legacy_crosswalk: Path | None = None):
    if out is not None and out.name.lower() in ("ewom-latest.json", "latest.json"):
        raise ValueError("reserved legacy/live report name")
    result = repair(archive.read_bytes(),
                    legacy_report=legacy_report.read_bytes() if legacy_report else None,
                    legacy_crosswalk=legacy_crosswalk.read_bytes() if legacy_crosswalk else None)
    data = json.dumps(result, default=str, indent=2, allow_nan=False) + "\n"
    if out is None:
        print(data, end="")
    else:
        with out.open("x", encoding="utf-8") as handle:
            handle.write(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--legacy-report", type=Path)
    parser.add_argument("--legacy-crosswalk", type=Path)
    args = parser.parse_args()
    write_report(args.archive,args.out,legacy_report=args.legacy_report,legacy_crosswalk=args.legacy_crosswalk)


if __name__ == "__main__":
    main()
