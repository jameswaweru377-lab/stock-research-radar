"""Evaluate an explicitly authorized export of verified forecasts without network calls."""
import argparse
from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
import json
from pathlib import Path
import re
from zoneinfo import ZoneInfo

from .analyst_history import Forecast, Session, accuracy, evaluate

MAX_BYTES = 32 * 1024 * 1024
NEW_YORK = ZoneInfo("America/New_York")


def instant(value):
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo is None:
        raise ValueError("Timestamp must include a time zone")
    return stamp


def decimal(value):
    if value is None:
        return None
    number = Decimal(str(value))
    if not number.is_finite() or number <= 0:
        raise ValueError("Prices and split factors must be finite and positive")
    return number


def report(data, as_of):
    cutoff = instant(data["holdout_start"])
    if cutoff >= as_of:
        raise ValueError("Holdout start must precede the evaluation cutoff")
    groups = defaultdict(list)
    for record in data["forecasts"]:
        key = record["event_key"]
        if not re.fullmatch(r"[0-9a-f]{64}", key):
            raise ValueError("Expected a canonical forecast event hash")
        if not re.fullmatch(r"[A-Z][A-Z0-9.-]{0,14}", record["symbol"]):
            raise ValueError("Invalid security symbol")
        available = instant(record["available_at"])
        observed = instant(record["observed_at"])
        if available > observed:
            raise ValueError("Publication cannot follow observation")
        if observed <= as_of:
            groups[key].append((available, observed, record))

    cohorts = {"development": defaultdict(list), "holdout": defaultdict(list)}
    skipped = 0
    evaluated_events = 0
    pending = 0
    for key, records in groups.items():
        is_holdout = min(available for available, _, _ in records) >= cutoff
        evaluation_cutoff = as_of if is_holdout else cutoff
        records = [entry for entry in records if entry[1] <= evaluation_cutoff]
        verified = [entry for entry in records if entry[2]["status"] == "verified"]
        if len(verified) != 1 or any(record["status"] == "conflict" for _, _, record in records):
            skipped += 1
            continue
        available, observed, row = verified[0]
        published_day = date.fromisoformat(row["published_day"])
        if published_day != available.astimezone(NEW_YORK).date():
            raise ValueError("Publication date must match the US market date")
        forecast = Forecast(key, row["symbol"], available, observed, published_day,
                            decimal(row.get("target")), row.get("currency"), row.get("horizon_days"), "verified")
        sessions = []
        days = set()
        for raw in row["sessions"]:
            day = date.fromisoformat(raw["day"])
            if day in days:
                raise ValueError("Repeated trading session")
            days.add(day)
            split = decimal(raw["share_factor"])
            if split is None:
                raise ValueError("Missing split basis")
            completed = instant(raw["completed_at"])
            if completed.astimezone(NEW_YORK).date() != day:
                raise ValueError("Close timestamp must match the US market session date")
            sessions.append(Session(day, completed, decimal(raw.get("close")),
                                    decimal(raw.get("benchmark_close")), split))
        evaluated_events += 1
        outcomes = evaluate(forecast, sessions, evaluation_cutoff)
        cohort = cohorts["holdout" if is_holdout else "development"]
        for window, outcome in outcomes.items():
            days_to_due = forecast.horizon_days if window == "stated" else int(window)
            if "missing" in outcome and forecast.published_day + timedelta(days=days_to_due+7) >= evaluation_cutoff.astimezone(NEW_YORK).date():
                pending += 1
                continue
            cohort[window].append(outcome)

    def summarize(rows):
        summary = {"target_accuracy": accuracy(rows), "direction_accuracy": accuracy(rows, "direction_hit")}
        for metric in ("signed_error", "absolute_error", "return", "excess_return"):
            values = [row[metric] for row in rows if metric in row]
            summary[metric] = {"count": len(values), "mean": str(sum(values) / len(values)) if values else None}
        return summary

    return {
        "as_of": as_of.isoformat(), "holdout_start": cutoff.isoformat(), "evaluated_events": evaluated_events,
        "excluded_events": skipped, "pending_windows": pending,
        "cohorts": {name: {window: summarize(rows) for window, rows in sorted(windows.items())}
                    for name, windows in cohorts.items()},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--as-of", required=True)
    args = parser.parse_args()
    with args.export.open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        parser.error("Input exceeds the 32 MiB report limit")
    print(json.dumps(report(json.loads(raw, parse_float=Decimal), instant(args.as_of)), indent=2))


if __name__ == "__main__":
    main()
