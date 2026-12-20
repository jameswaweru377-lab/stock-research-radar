"""Research-only forward price returns. No provider, ticker joins, or price imputation.

Inputs are normalized USD/share on a common split-adjusted basis per position.
The optional terminal value is verified proceeds per share on that same basis
(not a stale quote, unverified liquidation estimate, or assumed zero). Ordinary
dividends, costs and reinvestment are outside this price-return calculation.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, DecimalException
from typing import Iterable, Literal

MarkKind = Literal["open", "close"]


def _aware(value: datetime) -> None:
    if value.utcoffset() is None:
        raise ValueError("timestamps must be timezone-aware")


def _text(value: str) -> None:
    if not value.strip():
        raise ValueError("security ID, source and basis must be nonempty")


@dataclass(frozen=True)
class Session:
    """One verified regular trading session, including any early close."""

    day: date
    open_at: datetime
    close_at: datetime

    def __post_init__(self) -> None:
        _aware(self.open_at)
        _aware(self.close_at)
        if self.close_at <= self.open_at:
            raise ValueError("a session must close after it opens")


@dataclass(frozen=True)
class ListingWindow:
    """Inclusive regular-session bounds for a permanent security ID.

    A recycled ticker (and a materially different share class) must have a
    different ID; do not use ticker or issuer CIK as the security identifier.
    None means no verified end; missing prices alone do not prove delisting.
    These realized listing bounds describe outcomes, not selection eligibility.
    """

    security_id: str
    first_session: date
    last_session: date | None = None

    def __post_init__(self) -> None:
        _text(self.security_id)
        if self.last_session is not None and self.last_session < self.first_session:
            raise ValueError("listing ends before it begins")


@dataclass(frozen=True)
class PriceMark:
    """A verified execution/valuation print for this regular-session boundary.

    Adapters may not relabel last-known intraday trades, earlier dates, or
    forward-filled/partial monthly bars as a session open or close.
    """

    security_id: str
    session: date
    value: Decimal | float
    basis: str
    available_at: datetime
    source: str
    kind: MarkKind = "close"

    def __post_init__(self) -> None:
        _text(self.security_id)
        _text(self.basis)
        _text(self.source)
        _aware(self.available_at)
        if self.kind not in ("open", "close"):
            raise ValueError("invalid price mark kind")
        value = Decimal(str(self.value))
        if not value.is_finite() or value <= 0:
            raise ValueError("price mark must be finite and positive")


@dataclass(frozen=True)
class TerminalProceeds:
    """Verified terminal economic value, using comparable USD/share units.

    effective_at = when the entitlement became effective, not the news date or
    later payment date. available_at = when this verified evidence was first
    available to the replay, not an assumed effective-date publication time.
    The upstream adapter must verify the value (e.g. cash distribution, value
    of stock consideration at exit, or actual cancellation with no recovery).
    Do not supply estimates or incomplete distributions.
    """

    security_id: str
    effective_at: datetime
    value: Decimal | float
    basis: str
    available_at: datetime
    source: str

    def __post_init__(self) -> None:
        _text(self.security_id)
        _text(self.basis)
        _text(self.source)
        _aware(self.effective_at)
        _aware(self.available_at)
        value = Decimal(str(self.value))
        if not value.is_finite() or value < 0:
            raise ValueError("verified terminal proceeds must be finite and nonnegative")


@dataclass(frozen=True)
class ReturnOutcome:
    status: Literal["open", "close", "terminal", "unknown"]
    value: Decimal | None
    reason: str | None = None
    entry: PriceMark | None = None
    exit: PriceMark | TerminalProceeds | None = None


@dataclass(frozen=True)
class ReturnCoverage:
    outcomes: dict[str, ReturnOutcome]

    @property
    def requested(self) -> int:
        return len(self.outcomes)

    @property
    def known(self) -> int:
        return sum(row.value is not None for row in self.outcomes.values())

    @property
    def coverage(self) -> float | None:
        return self.known / self.requested if self.requested else None


def _indexed(items, key):
    out = {}
    for item in items:
        index = key(item)
        if index in out:
            raise ValueError(f"duplicate input: {index!r}")
        out[index] = item
    return out


class PITReturns:
    """Evaluate selected IDs without re-ranking, replacing, or dropping them.

    Pass a complete, authoritative exchange-session calendar over replay dates.
    Inputs must already be resolved to single verified records; duplicate keys
    are rejected rather than relying on iteration order. A basis identifier
    must encode the price currency and adjustment policy/anchor, not merely
    "adjusted"; upstream normalizes splits and terminal proceeds to match.
    """

    def __init__(
        self,
        calendar: Iterable[Session],
        listings: Iterable[ListingWindow],
        marks: Iterable[PriceMark],
        terminal_proceeds: Iterable[TerminalProceeds] = (),
    ) -> None:
        self._calendar = _indexed(calendar, lambda row: row.day)
        sessions = sorted(self._calendar.values(), key=lambda row: row.day)
        if any(a.close_at >= b.open_at for a, b in zip(sessions, sessions[1:])):
            raise ValueError("calendar sessions overlap or are out of order")
        self._listings = _indexed(listings, lambda row: row.security_id)
        self._marks = _indexed(marks, lambda row: (row.security_id, row.session, row.kind))
        self._terminal = _indexed(terminal_proceeds, lambda row: row.security_id)

    def evaluate(
        self,
        security_ids: Iterable[str],
        *,
        entry_session: date,
        horizon_session: date,
        evaluated_at: datetime,
        entry_mark: MarkKind = "close",
        exit_mark: MarkKind = "close",
    ) -> ReturnCoverage:
        _aware(evaluated_at)
        if entry_mark not in ("open", "close") or exit_mark not in ("open", "close"):
            raise ValueError("invalid entry or exit mark kind")
        start, end = self._calendar.get(entry_session), self._calendar.get(horizon_session)
        if start is None or end is None:
            raise ValueError("entry and horizon must be supplied exchange sessions")
        entered_at = start.open_at if entry_mark == "open" else start.close_at
        exited_at = end.open_at if exit_mark == "open" else end.close_at
        if entered_at >= exited_at or exited_at > evaluated_at:
            raise ValueError("require entry < exit <= evaluation timestamp")
        outcomes = {}
        for security_id in security_ids:
            _text(security_id)
            if security_id in outcomes:
                raise ValueError(f"duplicate requested security ID: {security_id!r}")
            outcomes[security_id] = self._outcome(
                security_id, start, end, evaluated_at, entry_mark, exit_mark, entered_at, exited_at
            )
        return ReturnCoverage(outcomes)

    def _outcome(
        self, security_id: str, start: Session, end: Session, evaluated_at: datetime,
        entry_mark: MarkKind, exit_mark: MarkKind, entered_at: datetime, exited_at: datetime,
    ) -> ReturnOutcome:
        listing = self._listings.get(security_id)
        if listing is None:
            return ReturnOutcome("unknown", None, "missing_listing")
        last = listing.last_session
        if start.day < listing.first_session or (last is not None and start.day > last):
            return ReturnOutcome("unknown", None, "entry_outside_listing")
        entry = self._marks.get((security_id, start.day, entry_mark))
        if entry is None or not entered_at <= entry.available_at <= evaluated_at:
            return ReturnOutcome("unknown", None, "entry_mark_unavailable")
        if last is not None and last <= end.day:
            settlement = self._terminal.get(security_id)
            last_session = self._calendar.get(last)
            if last_session is None:
                return ReturnOutcome("unknown", None, "listing_end_not_in_calendar", entry)
            if settlement is not None and (
                entered_at < settlement.effective_at <= exited_at
                and last_session.open_at <= settlement.effective_at
            ):
                if settlement.available_at > evaluated_at:
                    return ReturnOutcome("unknown", None, "verified_terminal_unavailable", entry)
                return self._measure("terminal", entry, settlement)
            if last < end.day:
                return ReturnOutcome("unknown", None, "verified_terminal_unavailable", entry)
        mark = self._marks.get((security_id, end.day, exit_mark))
        if mark is None or not exited_at <= mark.available_at <= evaluated_at:
            return ReturnOutcome("unknown", None, f"horizon_{exit_mark}_unavailable", entry)
        return self._measure(exit_mark, entry, mark)

    @staticmethod
    def _measure(
        status: Literal["open", "close", "terminal"], entry: PriceMark, exit_mark: PriceMark | TerminalProceeds,
    ) -> ReturnOutcome:
        if entry.basis != exit_mark.basis:
            return ReturnOutcome("unknown", None, "incompatible_price_basis", entry, exit_mark)
        try:
            value = Decimal(str(exit_mark.value)) / Decimal(str(entry.value)) - 1
        except DecimalException:
            return ReturnOutcome("unknown", None, "invalid_return", entry, exit_mark)
        if not value.is_finite():
            return ReturnOutcome("unknown", None, "invalid_return", entry, exit_mark)
        return ReturnOutcome(status, value, entry=entry, exit=exit_mark)
