"""Offline, calendar-aware nightly review. Never submits or modifies orders."""
import argparse
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, InvalidOperation
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import tempfile
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")
UTC = timezone.utc
MAX_BYTES = 10 * 1024 * 1024
MAX_CALENDAR_DAYS = 3700
MAX_FILLS = 2000
MAX_CENTS = 100_000_000_000


class ReviewError(ValueError):
    pass


def _date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ReviewError("Expected YYYY-MM-DD session date.")
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise ReviewError("Invalid session date.") from exc


def _instant(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})", value):
        raise ReviewError("Timestamp requires an explicit ISO timezone.")
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(UTC)
    except ValueError as exc:
        raise ReviewError("Invalid timestamp.") from exc


def _iso(value):
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 500 or any(ord(ch) < 32 for ch in value):
        raise ReviewError("A bounded source or explanatory text is required.")
    return value.strip()


def _clock(day, value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{2}:\d{2}", value):
        raise ReviewError("Session times require HH:MM New York local time.")
    try:
        naive = datetime.combine(day, time.fromisoformat(value))
        local = naive.replace(tzinfo=NY, fold=0)
        if local.utcoffset() != naive.replace(tzinfo=NY, fold=1).utcoffset() or local.astimezone(UTC).astimezone(NY).replace(tzinfo=None) != naive:
            raise ReviewError("Ambiguous or nonexistent New York local session time.")
        return local.astimezone(UTC)
    except ValueError as exc:
        raise ReviewError("Invalid session time.") from exc


def _integer(value, minimum=0, maximum=MAX_CENTS):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ReviewError("Invalid integer simulation amount.")
    return value


def _price(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{1,8}(?:\.\d{1,12})?", value):
        raise ReviewError("Close must be a bounded positive decimal string.")
    try:
        price = Decimal(value)
        if not price.is_finite() or price <= 0:
            raise ReviewError("Close must be positive and finite.")
        return price
    except InvalidOperation as exc:
        raise ReviewError("Invalid close.") from exc


def _symbol(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Z][A-Z0-9]{0,6}(?:[.-][A-Z0-9]{1,2})?", value):
        raise ReviewError("Invalid ticker symbol.")
    return value


def _hash(value):
    try:
        data = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    except (ValueError, TypeError, RecursionError):
        return None
    return sha256(data).hexdigest()


def _source(value, cutoff):
    if not isinstance(value, dict):
        raise ReviewError("Expected a source object.")
    label = _text(value.get("source"))
    retrieved = _instant(value.get("retrieved_at"))
    if retrieved > cutoff:
        raise ReviewError("Source retrieval occurs after the review timestamp.")
    return label, retrieved


def _empty(status, reason):
    return {"status": status, "reason": reason, "source": None, "retrieved_at": None, "sha256": None}


def _calendar(raw, target, cutoff):
    if raw is None:
        return _empty("missing", "No authorized NYSE calendar supplied."), None, None
    try:
        if not isinstance(raw, dict) or raw.get("schema_version") != 1 or raw.get("exchange") != "NYSE" or raw.get("timezone") != "America/New_York":
            raise ReviewError("Expected NYSE calendar schema version 1 in America/New_York.")
        source, retrieved = _source(raw, cutoff)
        start, end = _date(raw.get("coverage_start")), _date(raw.get("coverage_end"))
        total = (end - start).days + 1
        days = raw.get("days")
        if not 1 <= total <= MAX_CALENDAR_DAYS or not isinstance(days, list) or len(days) != total:
            raise ReviewError("Every date in the declared calendar range needs an explicit record.")
        if not start <= target <= end:
            raise ReviewError("Target date is outside supplied calendar coverage.")
        sessions = {}
        for index, item in enumerate(days):
            expected = start + timedelta(days=index)
            if not isinstance(item, dict) or _date(item.get("date")) != expected:
                raise ReviewError("Calendar dates must be contiguous, ordered and unique.")
            if item.get("status") == "open":
                opening, closing = _clock(expected, item.get("open")), _clock(expected, item.get("close"))
                if opening >= closing:
                    raise ReviewError("Session close must follow opening time.")
                sessions[expected] = (opening, closing, None)
            elif item.get("status") == "closed":
                sessions[expected] = (None, None, _text(item.get("reason")))
            else:
                raise ReviewError("Each calendar record must explicitly be open or closed.")
        opening, closing, reason = sessions[target]
        prior = max((day for day, item in sessions.items() if day < target and item[1] is not None), default=None)
        previous_close = sessions[prior][1] if prior else None
        result = {
            "status": "supplied_unverified", "reason": "Calendar supplied by user; exchange source not independently authenticated.",
            "source": source, "retrieved_at": _iso(retrieved), "sha256": _hash(raw),
            "coverage_start": start.isoformat(), "coverage_end": end.isoformat(), "session_status": "open" if closing else "closed",
            "open_at": _iso(opening) if opening else None, "close_at": _iso(closing) if closing else None,
            "closed_reason": reason, "previous_session": prior.isoformat() if prior else None,
            "previous_close_at": _iso(previous_close) if previous_close else None,
        }
        return result, (opening, closing), previous_close
    except (ReviewError, OverflowError) as exc:
        return _empty("invalid", str(exc)), None, None


def _benchmark(raw, cutoff, previous, closing):
    if raw is None:
        return _empty("missing", "No authorized benchmark evidence supplied.")
    if previous is None:
        return _empty("invalid", "Calendar lacks a previous open session for close-to-close comparison.")
    try:
        source, retrieved = _source(raw, cutoff)
        if raw.get("currency") != "USD" or raw.get("adjustment_method") != "split_adjusted_close":
            raise ReviewError("Benchmark must be USD split-adjusted close prices; dividends excluded.")
        symbol = _symbol(raw.get("symbol"))
        start, end = raw.get("previous_close"), raw.get("session_close")
        if not isinstance(start, dict) or not isinstance(end, dict):
            raise ReviewError("Previous and current close evidence is required.")
        if _instant(start.get("as_of")) != previous or _instant(end.get("as_of")) != closing or retrieved < closing:
            raise ReviewError("Benchmark observations must match both supplied session close timestamps.")
        first, last = _price(start.get("value")), _price(end.get("value"))
        return {"status": "supplied_unverified", "reason": "User-attested price observations; no independent source verification.",
                "source": source, "retrieved_at": _iso(retrieved), "sha256": _hash(raw),
                "symbol": symbol, "currency": "USD", "adjustment_method": "split_adjusted_close",
                "previous_close": format(first, "f"), "previous_as_of": _iso(previous),
                "session_close": format(last, "f"), "session_as_of": _iso(closing)}
    except (ReviewError, OverflowError) as exc:
        return _empty("invalid", str(exc))


def _paper(raw, cutoff, previous, opening, closing):
    if raw is None:
        return _empty("missing", "No hypothetical paper ledger evidence supplied; fill count is unknown.")
    if previous is None:
        return _empty("invalid", "Calendar lacks a previous open session for close-to-close comparison.")
    try:
        source, retrieved = _source(raw, cutoff)
        if raw.get("kind") != "hypothetical" or raw.get("fees_included") is not True or type(raw.get("cash_flows_cents")) is not int or raw.get("cash_flows_cents") != 0:
            raise ReviewError("Comparison requires hypothetical net-of-fees equity and zero external cash flows.")
        if _instant(raw.get("opening_as_of")) != previous or _instant(raw.get("closing_as_of")) != closing or retrieved < closing:
            raise ReviewError("Paper equity timestamps must match the previous and current supplied closes.")
        first = _integer(raw.get("opening_equity_cents"), 1)
        last = _integer(raw.get("closing_equity_cents"))
        fills = raw.get("fills")
        if not isinstance(fills, list) or len(fills) > MAX_FILLS:
            raise ReviewError("Supply a bounded list of hypothetical fills, including an explicit empty list if none.")
        normalized = []
        fees = gross = 0
        for fill in fills:
            if not isinstance(fill, dict) or fill.get("side") not in ("buy", "sell"):
                raise ReviewError("Invalid hypothetical fill side.")
            stamp = _instant(fill.get("at"))
            if not opening <= stamp <= closing:
                raise ReviewError("Paper fill timestamp lies outside supplied regular session.")
            qty = _integer(fill.get("quantity"), 1, 1_000_000)
            price = _integer(fill.get("price_cents"), 1, 10_000_000)
            fee = _integer(fill.get("fee_cents"), 0, qty * price)
            if qty * price > MAX_CENTS:
                raise ReviewError("Paper fill notional exceeds simulation bounds.")
            fees += fee
            gross += qty * price
            if fees > MAX_CENTS or gross > MAX_CENTS:
                raise ReviewError("Aggregate paper fills exceed simulation bounds.")
            normalized.append({"symbol": _symbol(fill.get("symbol")), "side": fill["side"], "quantity": qty,
                               "price_cents": price, "fee_cents": fee, "at": _iso(stamp)})
        return {"status": "supplied_unverified", "reason": "Hypothetical user-supplied ledger snapshot; completeness not independently verified.",
                "source": source, "retrieved_at": _iso(retrieved), "sha256": _hash(raw),
                "opening_equity_cents": first, "opening_as_of": _iso(previous), "closing_equity_cents": last,
                "closing_as_of": _iso(closing), "cash_flows_cents": 0, "fees_included": True,
                "fill_count": len(normalized), "gross_cents": gross, "fees_cents": fees, "fills": normalized}
    except (ReviewError, OverflowError) as exc:
        return _empty("invalid", str(exc))


def _strategy(raw, target, cutoff, closing):
    if raw is None:
        return _empty("missing", "No rerun of the approved historical strategy supplied.")
    try:
        if not isinstance(raw, dict) or raw.get("schema_version") != 1 or raw.get("report_type") != "historical_walk_forward" or raw.get("live_execution") is not False:
            raise ReviewError("Expected the research-only historical walk-forward report format.")
        if raw.get("status") != "historical_import_unverified" or raw.get("research_qualified") is not False:
            raise ReviewError("Synthetic or promoted strategy outputs cannot evidence an actual-night review.")
        provenance = raw.get("provenance")
        source, retrieved = _source(provenance, cutoff)
        if (provenance.get("status") != "historical_import_unverified" or provenance.get("user_attested_authorized") is not True
                or provenance.get("as_of") != target.isoformat() or retrieved < closing):
            raise ReviewError("Strategy input provenance must match the completed target session and authorization.")
        if provenance.get("currency") != "USD" or provenance.get("adjustment_method") != "split_adjusted_ohlcv":
            raise ReviewError("Strategy evidence requires the matching USD adjustment declaration.")
        folds, reasons = raw.get("folds"), raw.get("rejection_reasons")
        if not isinstance(folds, list) or not 1 <= len(folds) <= 10000 or not isinstance(reasons, list) or len(reasons) > 50 or type(raw.get("mechanical_pass")) is not bool:
            raise ReviewError("Strategy report is incomplete.")
        return {"status": "supplied_unverified", "reason": "Imported walk-forward diagnostic; no strategy change or research qualification.",
                "source": source, "retrieved_at": _iso(retrieved), "sha256": _hash(raw),
                "as_of": target.isoformat(), "asset": _symbol(raw.get("asset")), "benchmark": _symbol(raw.get("benchmark")),
                "fold_count": len(folds), "mechanical_pass": raw["mechanical_pass"], "research_qualified": False,
                "rejection_reasons": [_text(item) for item in reasons]}
    except (ReviewError, OverflowError) as exc:
        return _empty("invalid", str(exc))


def _compare(benchmark, paper):
    if benchmark["status"] != "supplied_unverified" or paper["status"] != "supplied_unverified":
        return None
    reference = (Decimal(benchmark["session_close"]) / Decimal(benchmark["previous_close"]) - 1) * 100
    simulation = (Decimal(paper["closing_equity_cents"]) / Decimal(paper["opening_equity_cents"]) - 1) * 100
    return {"benchmark_return_percent": format(reference, ".6f"), "paper_return_percent": format(simulation, ".6f"),
            "difference_percentage_points": format(simulation - reference, ".6f"),
            "basis": "Matched previous-completed-close to session-close equity; hypothetical paper net of stated fees and no cash flows; benchmark split-adjusted price only, no dividends."}


def build_review(*, calendar, evidence=None, strategy=None, session, reviewed_at, authorized):
    if authorized is not True:
        raise ReviewError("Explicit authorization attestation is required before data use.")
    target, cutoff = _date(session), _instant(reviewed_at)
    calendar_report, hours, previous = _calendar(calendar, target, cutoff)
    result = {
        "schema_version": 1, "report_type": "nightly_review", "user_attested_authorized": True,
        "live_execution": False, "automatic_strategy_changes": False,
        "session": target.isoformat(), "exchange": "NYSE", "timezone": "America/New_York",
        "reviewed_at": _iso(cutoff), "state": "failed", "timing": "unknown",
        "calendar": calendar_report, "benchmark": _empty("not_checked", "Session not eligible for review."),
        "paper": _empty("not_checked", "Session not eligible for review."), "strategy": _empty("not_checked", "Session not eligible for review."),
        "comparison": None,
    }
    if hours is not None:
        opening, closing = hours
        if closing is None:
            result.update(state="skipped", timing="not_applicable")
        elif cutoff < closing:
            result.update(state="not_due", timing="not_due")
        else:
            timing = "late" if cutoff.astimezone(NY).date() > target else "on_time"
            if evidence is not None and (not isinstance(evidence, dict) or evidence.get("schema_version") != 1 or evidence.get("session") != target.isoformat()):
                benchmark_report = paper_report = _empty("invalid", "Evidence envelope does not match requested session/schema.")
            else:
                benchmark_report = _benchmark(evidence.get("benchmark") if evidence else None, cutoff, previous, closing)
                paper_report = _paper(evidence.get("paper") if evidence else None, cutoff, previous, opening, closing)
            strategy_report = _strategy(strategy, target, cutoff, closing)
            states = {benchmark_report["status"], paper_report["status"], strategy_report["status"]}
            state = "failed" if "invalid" in states else "complete" if states == {"supplied_unverified"} else "missed" if timing == "late" else "partial"
            result.update(state=state, timing=timing, benchmark=benchmark_report, paper=paper_report,
                          strategy=strategy_report, comparison=_compare(benchmark_report, paper_report))
    result["inputs"] = {"calendar_sha256": _hash(calendar), "evidence_sha256": _hash(evidence), "strategy_sha256": _hash(strategy)}
    identity = {key: value for key, value in result.items() if key != "reviewed_at"}
    result["report_id"] = _hash(identity)
    return result


def publish_review(report, directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    report_id = report.get("report_id")
    session = str(_date(report.get("session")))
    identity = {key: value for key, value in report.items() if key not in ("reviewed_at", "report_id")}
    if not isinstance(report_id, str) or not re.fullmatch(r"[a-f0-9]{64}", report_id) or report_id != _hash(identity):
        raise ReviewError("Invalid report identity.")
    path = directory / f"nightly-{session}-{report_id}.json"
    descriptor, temp = tempfile.mkstemp(prefix=".nightly-", dir=directory)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent=2, ensure_ascii=False, allow_nan=False)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        try:
            os.link(temp, path)
        except FileExistsError:
            try:
                existing = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(existing, dict) or existing.get("report_id") != report_id or {key: value for key, value in existing.items() if key != "reviewed_at"} != {key: value for key, value in report.items() if key != "reviewed_at"}:
                    raise ReviewError("Existing immutable report does not match its identity.")
            except (OSError, ValueError, RecursionError) as exc:
                raise ReviewError("Existing immutable report is unreadable or inconsistent.") from exc
            return path, False
        return path, True
    finally:
        os.unlink(temp)


def _load(path):
    if path is None:
        return None
    try:
        with open(path, "rb") as handle:
            raw = handle.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            return {"input_error": "Local input exceeds 10 MiB."}
        def reject_constant(_value):
            raise ValueError("Nonfinite JSON number")
        return json.loads(raw.decode("utf-8"), parse_constant=reject_constant)
    except (OSError, UnicodeError, ValueError, RecursionError):
        return {"input_error": "Local input could not be read as valid UTF-8 JSON."}


def main():
    parser = argparse.ArgumentParser(description="Offline post-session review; no network, real orders or strategy changes")
    parser.add_argument("--calendar", help="Explicit, authorized NYSE calendar JSON")
    parser.add_argument("--evidence", help="Optional session benchmark and hypothetical paper evidence JSON")
    parser.add_argument("--strategy-report", help="Optional approved walk-forward CLI output JSON")
    parser.add_argument("--session", required=True, help="Explicit NYSE local calendar date, YYYY-MM-DD")
    parser.add_argument("--reviewed-at", required=True, help="Actual review time as ISO instant including timezone")
    parser.add_argument("--authorized", action="store_true", help="Attest that every supplied input is lawfully authorized")
    parser.add_argument("--output-dir", required=True, help="Private local output directory; immutable report files are not overwritten")
    args = parser.parse_args()
    if not args.authorized:
        parser.error("Explicit authorization attestation is required before any file is read.")
    try:
        result = build_review(calendar=_load(args.calendar), evidence=_load(args.evidence), strategy=_load(args.strategy_report),
                              session=args.session, reviewed_at=args.reviewed_at, authorized=True)
        path, created = publish_review(result, args.output_dir)
        print(json.dumps({"session": result["session"], "state": result["state"], "timing": result["timing"], "report_id": result["report_id"], "created": created, "path": str(path)}))
        return 2 if result["state"] in ("failed", "missed") else 0
    except (ReviewError, OSError, OverflowError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    raise SystemExit(main())
