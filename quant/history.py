"""Opt-in local historical data import; no network access or data-license assertions."""
from collections import defaultdict
import csv
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
import hashlib
from pathlib import Path
from io import StringIO
import re

D = Decimal
HEADER = ("symbol","date","open","high","low","close","volume")
MEMBERSHIP_HEADER = ("symbol","eligible_from","eligible_through","known_at","source")


class HistoryError(ValueError):
    """Incomplete, unauthorized or invalid input."""


@dataclass(frozen=True)
class HistoricalBar:
    symbol: str
    date: date
    open: D
    high: D
    low: D
    close: D
    volume: int


@dataclass(frozen=True)
class Provenance:
    status: str
    source: str
    retrieved_at: str
    adjustment_method: str
    currency: str
    sha256: str
    first_session: date
    as_of: date
    session_count: int
    user_attested_authorized: bool


@dataclass(frozen=True)
class Membership:
    symbol: str
    eligible_from: date
    eligible_through: date
    known_at: date
    source: str


@dataclass(frozen=True)
class UniverseEvidence:
    status: str
    covered_sessions: int
    total_sessions: int
    complete_universe_verified: bool
    evidence_sha256: str | None
    sources: tuple[str, ...]


@dataclass(frozen=True)
class HistoryData:
    asset: str
    benchmark: str
    asset_bars: tuple[HistoricalBar, ...]
    benchmark_bars: tuple[HistoricalBar, ...]
    provenance: Provenance
    universe: UniverseEvidence


MAX_INPUT_BYTES=25*1024*1024
MAX_ROWS=200_000


def _text(file):
    try:
        if isinstance(file,StringIO):
            raw=file.getvalue()
        else:
            path=Path(file)
            if path.stat().st_size>MAX_INPUT_BYTES:
                raise HistoryError("CSV exceeds 25 MiB")
            raw=path.read_text(encoding="utf-8")
        normalized=raw.replace("\r\n","\n").replace("\r","\n")
        if len(normalized.encode("utf-8"))>MAX_INPUT_BYTES:
            raise HistoryError("CSV exceeds 25 MiB")
        return normalized
    except (OSError,TypeError,UnicodeError) as e:
        raise HistoryError("CSV must be accessible UTF-8 text") from e


def _digest(file):
    return hashlib.sha256(_text(file).encode("utf-8")).hexdigest()


def _identifier(symbol):
    return isinstance(symbol,str) and bool(re.fullmatch(r"[A-Z0-9^][A-Z0-9_.^\-]{0,24}",symbol))


def _source(source):
    return isinstance(source,str) and bool(source.strip()) and len(source)<=2048 and not any(ord(c)<32 for c in source)


def _strict_date(value):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}",value):
        raise HistoryError("Dates must be YYYY-MM-DD")
    return date.fromisoformat(value)


def _read_rows(file, header):
    with StringIO(_text(file),newline="") as stream:
        reader=csv.DictReader(stream,strict=True)
        if len(reader.fieldnames or ())!=len(header) or set(reader.fieldnames or ())!=set(header):
            raise HistoryError(f"CSV header must contain exactly {','.join(header)}")
        for count,row in enumerate(reader,1):
            if count>MAX_ROWS:
                raise HistoryError("CSV exceeds 200,000 rows")
            if None in row or any(value is None or value=="" for value in row.values()):
                raise HistoryError(f"Line {reader.line_num}: missing or extra field")
            yield reader.line_num,row


def read_membership(file) -> tuple[Membership,...]:
    items=[]
    by_symbol=defaultdict(list)
    try:
        for line,row in _read_rows(file,MEMBERSHIP_HEADER):
            item=Membership(row["symbol"],_strict_date(row["eligible_from"]),
                            _strict_date(row["eligible_through"]),_strict_date(row["known_at"]),
                            row["source"])
            if not _identifier(item.symbol) or not _source(item.source):
                raise HistoryError(f"Membership line {line}: invalid identifier or source")
            if not item.known_at<=item.eligible_from<=item.eligible_through:
                raise HistoryError(f"Membership line {line}: invalid or retrospectively dated interval")
            by_symbol[item.symbol].append(item)
            items.append(item)
    except (OSError,ValueError,csv.Error) as e:
        raise HistoryError(f"Invalid membership CSV: {e}") from e
    if not items:
        raise HistoryError("Empty membership CSV")
    for intervals in by_symbol.values():
        ordered=sorted(intervals,key=lambda i:i.eligible_from)
        if any(a.eligible_through>=b.eligible_from for a,b in zip(ordered,ordered[1:])):
            raise HistoryError("Overlapping membership intervals")
    return tuple(items)


def import_history(file, *, asset, benchmark, source, retrieved_at, adjustment_method,
                   kind="historical", authorized=False, membership_file=None) -> HistoryData:
    """Import one asset and benchmark from a user-authorized daily USD CSV.

    The caller attests rights/accuracy; the parser cannot establish either.
    Only split-adjusted full OHLCV price-return data is accepted for historical
    imports. Caller-designated synthetic periods remain synthetic.
    """
    if authorized is not True:
        raise HistoryError("Explicit user authorization to use the CSV is required")
    if not _identifier(asset) or not _identifier(benchmark) or asset==benchmark:
        raise HistoryError("Distinct valid asset and benchmark identifiers required")
    allowed={"historical":"split_adjusted_ohlcv", "synthetic":"synthetic_no_corporate_actions"}
    if kind not in allowed or adjustment_method!=allowed[kind]:
        raise HistoryError("Unsupported or inconsistent data and adjustment kind")
    if not _source(source):
        raise HistoryError("Nonempty source provenance required")
    try:
        retrieval=datetime.fromisoformat(retrieved_at.replace("Z","+00:00"))
        if retrieval.utcoffset() is None:
            raise ValueError("Timezone offset required")
    except (AttributeError,TypeError,ValueError) as e:
        raise HistoryError("ISO retrieval datetime with timezone required") from e
    # Snapshot once so provenance hashes exactly the text that was parsed.
    file=StringIO(_text(file))
    series={asset:[],benchmark:[]}
    try:
        for line,row in _read_rows(file,HEADER):
            symbol=row["symbol"]
            if symbol not in series:
                raise HistoryError(f"Line {line}: unexpected symbol; only selected asset and benchmark allowed")
            day=_strict_date(row["date"])
            price_text=tuple(row[k] for k in ("open","high","low","close"))
            if not all(re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,12})?",value) for value in price_text):
                raise HistoryError(f"Line {line}: plain decimal OHLC prices with at most 8 integral and 12 fractional digits required")
            prices=tuple(D(value) for value in price_text)
            opening,high,low,closing=prices
            if not all(p.is_finite() and p>0 for p in prices):
                raise HistoryError(f"Line {line}: nonpositive or nonfinite price")
            if not low<=min(opening,closing)<=max(opening,closing)<=high:
                raise HistoryError(f"Line {line}: inconsistent OHLC range")
            if not re.fullmatch(r"[1-9][0-9]{0,13}",row["volume"]):
                raise HistoryError(f"Line {line}: positive integer volume required")
            if day.weekday()>=5:
                raise HistoryError(f"Line {line}: weekend is not a US daily equity session")
            if series[symbol] and day<=series[symbol][-1].date:
                raise HistoryError(f"Line {line}: duplicate or out-of-order date")
            series[symbol].append(HistoricalBar(symbol,day,*prices,int(row["volume"])))
    except (OSError,ValueError,InvalidOperation,csv.Error) as e:
        raise HistoryError(f"Invalid historical OHLCV CSV: {e}") from e
    if not all(series.values()):
        raise HistoryError("Both asset and benchmark must have rows")
    dates=tuple(bar.date for bar in series[asset])
    if tuple(bar.date for bar in series[benchmark])!=dates:
        raise HistoryError("Each asset session must match a benchmark session; no missing data imputation")
    if retrieval.date()<dates[-1]:
        raise HistoryError("Retrieval timestamp predates final bar")
    # Relative alignment is not an exchange-calendar completeness certificate.
    if any((b-a).days>7 for a,b in zip(dates,dates[1:])):
        raise HistoryError("Asset/benchmark have an unverified gap longer than seven calendar days")
    if kind=="historical" and any(s.startswith(("SYN_","DEMO_")) for s in (asset,benchmark)):
        raise HistoryError("Synthetic symbol namespace cannot be labeled historical")
    if membership_file is not None:
        membership_file=StringIO(_text(membership_file))
        membership=read_membership(membership_file)
        intervals=[item for item in membership if item.symbol==asset]
        covered=sum(any(m.eligible_from<=day<=m.eligible_through for m in intervals) for day in dates)
        status="supplied_unverified" if covered==len(dates) else "partial_unverified"
        universe=UniverseEvidence(status,covered,len(dates),False,_digest(membership_file),
                                  tuple(sorted({i.source for i in membership})))
    else:
        universe=UniverseEvidence("absent",0,len(dates),False,None,())
    provenance=Provenance("synthetic" if kind=="synthetic" else "historical_import_unverified",
                          source,retrieval.isoformat(),adjustment_method,"USD",
                          _digest(file),dates[0],dates[-1],len(dates),True)
    return HistoryData(asset,benchmark,tuple(series[asset]),tuple(series[benchmark]),provenance,universe)


def import_history_text(csv_text: str, *, membership_text: str | None=None, **kwargs) -> HistoryData:
    """In-memory variant for an explicitly uploaded CSV; never opens paths."""
    if not isinstance(csv_text,str) or (membership_text is not None and not isinstance(membership_text,str)):
        raise HistoryError("CSV inputs must be text")
    return import_history(StringIO(csv_text),
                          membership_file=StringIO(membership_text) if membership_text is not None else None,
                          **kwargs)
