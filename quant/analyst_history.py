"""Deterministic analyst outcomes and point-in-time shadow features."""
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from math import sqrt


@dataclass(frozen=True)
class Session:
    day: date
    completed_at: datetime
    close: Decimal | None
    benchmark_close: Decimal | None
    # Number of shares on this session's basis per original forecast-date share.
    share_factor: Decimal


@dataclass(frozen=True)
class Forecast:
    event_key: str
    symbol: str
    available_at: datetime
    observed_at: datetime
    published_day: date
    target: Decimal | None
    currency: str | None
    horizon_days: int | None
    status: str


def evaluate(forecast, sessions, as_of):
    """Match exactly the first market session in each window, using split-only factors."""
    if (forecast.status != "verified" or forecast.observed_at > as_of
            or forecast.available_at > forecast.observed_at):
        return {}
    ordered = sorted((row for row in sessions if row.completed_at <= as_of), key=lambda row: row.day)
    reference = next((row for row in reversed(ordered)
                      if row.completed_at < forecast.available_at), None)
    if reference and (forecast.published_day - reference.day).days > 7:
        reference = None
    windows = {str(days): days for days in (30, 90, 180, 365)}
    if forecast.horizon_days and 1 <= forecast.horizon_days <= 1827:
        windows["stated"] = forecast.horizon_days
    results = {}
    for label, days in windows.items():
        due = forecast.published_day + timedelta(days=days)
        session = next((row for row in ordered if due <= row.day <= due + timedelta(days=7)), None)
        if session is None or not positive(session.close, session.share_factor):
            results[label] = {"missing": "no_completed_usable_session"}
            continue
        actual = session.close * session.share_factor
        result = {"session": session.day, "actual_on_forecast_share_basis": actual}
        if reference and positive(reference.close, reference.share_factor):
            baseline = reference.close * reference.share_factor
            realized = actual / baseline - 1
            result["return"] = realized
            if positive(reference.benchmark_close, session.benchmark_close):
                result["excess_return"] = realized - (session.benchmark_close / reference.benchmark_close - 1)
        if label in ("365", "stated") and forecast.currency == "USD" and positive(forecast.target):
            error = (actual - forecast.target) / forecast.target
            result.update(signed_error=error, absolute_error=abs(error), hit=abs(error) <= Decimal("0.10"))
            if "return" in result and forecast.target != baseline and actual != baseline:
                result["direction_hit"] = (forecast.target > baseline) == (actual > baseline)
        results[label] = result
    return results


def positive(*values):
    return all(value is not None and value.is_finite() and value > 0 for value in values)


def accuracy(outcomes, metric="hit"):
    observations = [row[metric] for row in outcomes if metric in row]
    sample = len(observations)
    summary = {"eligible": len(outcomes), "evaluated": sample, "rate": None, "interval": None}
    if sample >= 5:
        rate = sum(observations) / sample
        z = 1.959963984540054
        denominator = 1 + z**2 / sample
        center = (rate + z**2 / (2 * sample)) / denominator
        spread = z * sqrt((rate * (1 - rate) + z**2 / (4 * sample)) / sample) / denominator
        summary.update(rate=rate, interval=(max(0, center - spread), min(1, center + spread)))
    return summary


def shadow_evidence(forecasts, as_of):
    """Return per-symbol verified evidence counts without changing any ranking score."""
    by_symbol = {}
    conflicted = {row.event_key for row in forecasts
                  if row.status == "conflict" and row.available_at <= row.observed_at <= as_of}
    for row in forecasts:
        if (row.status == "verified" and row.available_at <= row.observed_at <= as_of
                and row.event_key not in conflicted):
            by_symbol.setdefault(row.symbol, set()).add(row.event_key)
    return {symbol: len(keys) for symbol, keys in sorted(by_symbol.items())}
