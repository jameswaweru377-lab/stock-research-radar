"""Strict CSV schema and provenance for the synthetic demonstration."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
import csv
import re

class DataError(ValueError):
    """Invalid or incomplete research input."""


@dataclass(frozen=True)
class Bar:
    symbol: str
    sector: str
    date: date
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    volume: int
    currency: str
    source: str
    retrieved_at: datetime
    adjustment_method: str
    status: str


SCHEMA = ("symbol", "sector", "date", "open", "high", "low", "close", "volume",
          "currency", "source", "retrieved_at", "adjustment_method", "status")


def positive(value):
    return isinstance(value, Decimal) and value.is_finite() and value > 0


def validate_bar(bar: Bar) -> None:
    if not isinstance(bar, Bar):
        raise DataError("Expected Bar")
    if (not re.fullmatch(r"DEMO_[A-Z0-9_]+", bar.symbol)
            or not bar.sector.strip() or bar.currency != "USD"
            or bar.source != "synthetic_demo_fixture_v1"
            or bar.adjustment_method != "synthetic_no_corporate_actions"
            or bar.status != "demo"):
        raise DataError("Unsupported bar provenance: synthetic demonstration only")
    if (not isinstance(bar.date, date) or isinstance(bar.date, datetime)
            or not isinstance(bar.retrieved_at, datetime)
            or bar.retrieved_at.utcoffset() is None
            or bar.retrieved_at.date() < bar.date):
        raise DataError("Invalid trading/retrieval dates")
    if not all(positive(v) for v in (bar.open, bar.high, bar.low, bar.close)):
        raise DataError("OHLC prices must be finite and positive")
    if not bar.low <= min(bar.open, bar.close) <= max(bar.open, bar.close) <= bar.high:
        raise DataError("Inconsistent OHLC prices")
    if type(bar.volume) is not int or bar.volume <= 0:
        raise DataError("Volume must be a positive integer")


def validate_series(bars) -> None:
    if not bars:
        raise DataError("Empty series")
    for i, bar in enumerate(bars):
        validate_bar(bar)
        if (bar.symbol, bar.sector) != (bars[0].symbol, bars[0].sector):
            raise DataError("Mixed symbols/sectors in series")
        if i and bar.date <= bars[i-1].date:
            raise DataError("Duplicate or nonascending trading date")


def validate_dataset(data, benchmark="DEMO_MARKET") -> None:
    if benchmark not in data or len(data) < 2:
        raise DataError("Benchmark and at least one asset required")
    benchmark_dates = tuple(bar.date for bar in data[benchmark])
    for symbol, bars in data.items():
        validate_series(bars)
        if bars[0].symbol != symbol:
            raise DataError("Series key must match symbol")
        if tuple(bar.date for bar in bars) != benchmark_dates:
            raise DataError("Unaligned or missing dates relative to benchmark")


def load_bars(path: Path | str) -> dict[str, tuple[Bar, ...]]:
    """No network access, no provider claims. Reject any incomplete symbol series."""
    bars = defaultdict(list)
    with Path(path).open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        if tuple(reader.fieldnames or []) != SCHEMA:
            raise DataError("Unexpected CSV schema")
        for row in reader:
            try:
                if None in row or any(v is None for v in row.values()):
                    raise DataError("Malformed CSV row")
                bar = Bar(row["symbol"], row["sector"], date.fromisoformat(row["date"]),
                          Decimal(row["open"]), Decimal(row["high"]), Decimal(row["low"]),
                          Decimal(row["close"]), int(row["volume"]), row["currency"],
                          row["source"], datetime.fromisoformat(row["retrieved_at"].replace("Z", "+00:00")),
                          row["adjustment_method"], row["status"])
                validate_bar(bar)
                bars[bar.symbol].append(bar)
            except (ValueError, TypeError, InvalidOperation) as exc:
                raise DataError(f"CSV line {reader.line_num}: {exc}") from exc
    data = {symbol: tuple(series) for symbol, series in bars.items()}
    validate_dataset(data)
    return data
