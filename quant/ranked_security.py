"""Verified, as-of symbol history for the offline Ranked replay repair."""
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
import re

from .pit_returns import ListingWindow

_SYMBOL = re.compile(r"[A-Z0-9][A-Z0-9.-]{0,24}")
_EXCHANGE = re.compile(r"[A-Z0-9]{4}")
_SECURITY = re.compile(r"[A-Za-z0-9][A-Za-z0-9:_.-]{0,95}")


def _source(s):
    if not isinstance(s, str) or not s.strip() or len(s) > 2048 or any(ord(c) < 32 for c in s):
        raise ValueError("source must be nonempty text")


def _symbol_key(ticker, exchange):
    if not _SYMBOL.fullmatch(ticker) or not _EXCHANGE.fullmatch(exchange):
        raise ValueError("expected canonical ticker and exchange MIC")
    return ticker, exchange


@dataclass(frozen=True)
class Security:
    """Registry ID is immutable. Corrections to dates, names or symbols do not rekey it."""

    security_id: str
    cik: str
    share_class: str
    listing: ListingWindow
    source: str

    def __post_init__(self):
        _source(self.source)
        if not _SECURITY.fullmatch(self.security_id) or self.listing.security_id != self.security_id:
            raise ValueError("registry ID must match the listing ID")
        if not re.fullmatch(r"[0-9]{1,10}", self.cik) or not int(self.cik):
            raise ValueError("invalid issuer CIK")
        # Normalize a supplied class label; never infer a class from a ticker or issuer name.
        share_class = re.sub(r"[-_\s]+", "-", self.share_class.strip().lower())
        if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", share_class) or share_class in ("unknown", "unspecified"):
            raise ValueError("share class must be supplied and verified")
        object.__setattr__(self, "cik", self.cik.zfill(10))
        object.__setattr__(self, "share_class", share_class)


@dataclass(frozen=True)
class SymbolWindow:
    security_id: str
    ticker: str
    exchange: str
    valid_from: date
    valid_to: date | None
    known_at: datetime
    source: str
    confidence: str

    def __post_init__(self):
        _symbol_key(self.ticker, self.exchange)
        _source(self.source)
        if self.known_at.utcoffset() is None or (self.valid_to is not None and self.valid_to < self.valid_from):
            raise ValueError("invalid symbol interval or availability timestamp")
        if self.confidence not in ("verified", "unverified"):
            raise ValueError("unsupported mapping confidence")


@dataclass(frozen=True)
class IdentityResult:
    security_id: str | None
    reason: str | None
    sources: tuple[str, ...] = ()


class IdentityIndex:
    def __init__(self, securities, aliases):
        self.securities = {}
        self._aliases = defaultdict(list)
        for item in securities:
            if item.security_id in self.securities:
                raise ValueError("duplicate security ID")
            self.securities[item.security_id] = item
        seen = set()
        for alias in aliases:
            security = self.securities.get(alias.security_id)
            if security is None or alias in seen:
                raise ValueError("duplicate or unregistered symbol history")
            seen.add(alias)
            listing = security.listing
            if alias.valid_from < listing.first_session or (listing.last_session is not None and
                   (alias.valid_to is None or alias.valid_to > listing.last_session)):
                raise ValueError("symbol window lies outside verified listing")
            self._aliases[(alias.ticker, alias.exchange)].append(alias)

    def resolve(self, ticker: str, exchange: str, session: date, as_of: datetime) -> IdentityResult:
        if as_of.utcoffset() is None:
            raise ValueError("lookup requires timezone")
        claims = [a for a in self._aliases.get(_symbol_key(ticker, exchange), ()) if a.known_at <= as_of
                  and a.valid_from <= session and (a.valid_to is None or session <= a.valid_to)]
        ids = {a.security_id for a in claims}
        sources = tuple(sorted({a.source for a in claims}))
        if len(ids) > 1:
            return IdentityResult(None, "ambiguous_security_mapping", sources)
        if not any(a.confidence == "verified" for a in claims):
            return IdentityResult(None, "unverified_security_mapping", sources)
        return IdentityResult(next(iter(ids)), None, sources)

    def recycled_symbols(self, as_of: datetime | None = None) -> list[dict]:
        result = []
        for (ticker, exchange), claims in sorted(self._aliases.items()):
            known = [a for a in claims if a.confidence == "verified"
                     and (as_of is None or a.known_at <= as_of)]
            ids = sorted({a.security_id for a in known})
            if len(ids) > 1:
                overlap = any(a.security_id != b.security_id
                              and a.valid_from <= (b.valid_to or date.max)
                              and b.valid_from <= (a.valid_to or date.max)
                              for i,a in enumerate(known) for b in known[i+1:])
                result.append({"ticker":ticker,"exchange":exchange,"security_ids":ids,
                               "status":"overlapping_claims" if overlap else "verified_reuse",
                               "ciks":sorted({self.securities[s].cik for s in ids})})
        return result
