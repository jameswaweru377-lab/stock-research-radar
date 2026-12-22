"""Shared, pure pieces of the four scheduled tests pre-registered on 18 Dec 2026:
docs/INSIDER_CLUSTER_BUYS_PREREGISTRATION.md, docs/POST_EARNINGS_DRIFT_PREREGISTRATION.md,
docs/NEW_52_WEEK_HIGHS_PREREGISTRATION.md and docs/RANKED_CALM_VS_STRESSED_PREREGISTRATION.md.
quant/phase8_events.py downloads the data and calls these.
"""
from collections import deque
import csv
from datetime import date, timedelta
from io import TextIOWrapper
from math import log, sqrt
import re
from zipfile import ZipFile

from . import phase3_test as p3
from .costs import one_way_cost
from .ewom import mean

EVENT_PERIODS = {"development": ("2016-01-01", "2021-12-31"), "test": ("2022-01-01", "2025-12-31"), "forward": ("2026-01-01", "9999-12-31")}
MONTHS = {m: i for i, m in enumerate(("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"), 1)}


def period_of(day):
    return next((name for name, (a, b) in EVENT_PERIODS.items() if a <= day <= b), None)


# ---------------------------------------------------------------- prices
def panel_series(bars, days):
    """Daily bars (ascending) -> closes and 20-day average dollar volume on the `days` calendar; None where missing."""
    pos = {d: i for i, d in enumerate(days)}
    close, dv, window = [None] * len(days), [None] * len(days), []
    for b in bars:
        window.append(b["c"] * b["v"])
        if len(window) > 20:
            window.pop(0)
        i = pos.get(b["t"][:10])
        if i is not None:
            close[i], dv[i] = b["c"], (sum(window) / len(window) if len(window) >= 15 else 0.0)
    return close, dv


def forward_return(close, i, n):
    """Close on day i to close n trading days later. None if day i has no close or the window has not finished.
    A stock that stops trading inside the window keeps its last close (as the other tests treat delistings)."""
    if i < 0 or i + n >= len(close) or not close[i]:
        return None
    for k in range(i + n, i, -1):
        if close[k]:
            return close[k] / close[i] - 1
    return 0.0


def universe_forward(closes, members, i, n):
    """Average n-day forward return from day i over the symbols with members(symbol, i) true."""
    xs = [r for s, c in closes.items() if members(s, i) and (r := forward_return(c, i, n)) is not None]
    return mean(xs) if xs else None


def realised_vol(close, end, n=20):
    """Annualised volatility of the n daily log returns ending at index `end`."""
    xs = [c for c in close[max(0, end - 3 * n):end + 1] if c][-(n + 1):]
    if len(xs) < n + 1:
        return None
    r = [log(b / a) for a, b in zip(xs, xs[1:])]
    m = mean(r)
    return sqrt(sum((x - m) ** 2 for x in r) / (len(r) - 1)) * sqrt(252)


# ---------------------------------------------------------------- signals
def high_signals(close, lookback=252, quiet=60, min_closes=200):
    """Indices of closes above every close of the previous `lookback` trading days (at least `min_closes` of
    them), when no such high happened in the `quiet` trading days before."""
    out, dq, valid, last = [], deque(), 0, None
    for i in range(len(close)):
        j = i - 1  # newest day entering the look-back window
        if j >= 0 and close[j]:
            while dq and close[dq[-1]] <= close[j]:
                dq.pop()
            dq.append(j)
            valid += 1
        k = i - lookback - 1  # day leaving the window
        if k >= 0 and close[k]:
            valid -= 1
        while dq and dq[0] < i - lookback:
            dq.popleft()
        if i < lookback or not close[i] or valid < min_closes or not dq:
            continue
        if close[i] > close[dq[0]]:
            if last is None or i - last > quiet:
                out.append(i)
            last = i
    return out


def insider_signals(purchases, window=30, need=3, cooldown=90):
    """purchases: [(filing_date, trans_date, owner)] of one company (dates are date objects).
    Signal on a filing date when `need` different insiders have an already-filed purchase dated in the
    `window` days up to that date; at most one signal per `cooldown` days."""
    out, last = [], None
    for f in sorted({p[0] for p in purchases}):
        owners = {o for fd, td, o in purchases if fd <= f and f - timedelta(days=window) <= td <= f}
        if len(owners) >= need and (last is None or (f - last).days >= cooldown):
            out.append(f)
            last = f
    return out


def _date(text):
    m = re.fullmatch(r"(\d{2})-([A-Z]{3})-(\d{4})", (text or "").strip().upper())
    return date(int(m[3]), MONTHS[m[2]], int(m[1])) if m and m[2] in MONTHS else None


def _tsv(archive, name):
    with archive.open(name) as stream:
        yield from csv.DictReader(TextIOWrapper(stream, encoding="utf-8-sig", errors="replace", newline=""), delimiter="\t", quoting=csv.QUOTE_NONE)


def insider_purchases(zip_path):
    """One SEC insider-transactions quarter -> {issuer CIK (int): [(filing_date, trans_date, owner CIK)]}:
    open-market purchases (code P, acquired) on original Form 4s by officers or directors."""
    csv.field_size_limit(1 << 24)
    out = {}
    with ZipFile(zip_path) as archive:
        filings = {r["ACCESSION_NUMBER"]: (int(r["ISSUERCIK"]), _date(r["FILING_DATE"])) for r in _tsv(archive, "SUBMISSION.tsv")
                   if r.get("DOCUMENT_TYPE") == "4" and (r.get("ISSUERCIK") or "").isdigit() and _date(r["FILING_DATE"])}
        owners = {}
        for r in _tsv(archive, "REPORTINGOWNER.tsv"):
            rel = (r.get("RPTOWNER_RELATIONSHIP") or "").upper()
            if r["ACCESSION_NUMBER"] in filings and ("DIRECTOR" in rel or "OFFICER" in rel):
                owners.setdefault(r["ACCESSION_NUMBER"], set()).add(r["RPTOWNERCIK"])
        for r in _tsv(archive, "NONDERIV_TRANS.tsv"):
            acc = r["ACCESSION_NUMBER"]
            td = _date(r.get("TRANS_DATE"))
            if acc not in owners or r.get("TRANS_CODE") != "P" or r.get("TRANS_ACQUIRED_DISP_CD") != "A" or not td:
                continue
            cik, fd = filings[acc]
            out.setdefault(cik, set()).update((fd, td, o) for o in owners[acc])
    return {k: sorted(v) for k, v in out.items()}


# ---------------------------------------------------------------- results
def excess(stock_ret, bench_ret, dollar_volume):
    """Stock minus benchmark over the same days, after a round trip of trading costs."""
    return stock_ret - bench_ret - 2 * one_way_cost(dollar_volume)


PROSPECTIVE_START = "2027-01-01"  # first full month after the December 2026 rules were frozen


def event_summary(events):
    """events: [{"day", "excess"}]. Per period: event count, mean per event, and the mean and t of the monthly
    averages (Newey-West), because events in the same weeks overlap and are not independent."""
    out = {}
    for name in (*EVENT_PERIODS, "all", "prospective"):  # preserve the original retrospective periods
        xs = [e for e in events if ((e["day"] >= PROSPECTIVE_START) if name == "prospective"
                                    else name == "all" or period_of(e["day"]) == name)]
        by_month = {}
        for e in xs:
            by_month.setdefault(e["day"][:7], []).append(e["excess"])
        monthly = [mean(v) for _, v in sorted(by_month.items())]
        out[name] = {"events": len(xs), "mean_per_event": mean([e["excess"] for e in xs]) if xs else None,
                     "months": len(monthly), "monthly": p3.stat(monthly)}
    return out


def event_verdict(summary, min_forward_events=30, min_forward_months=24):
    """Pass bar as pre-registered (test: monthly mean > 0 with t >= 2; forward: mean > 0) and the card status
    (docs/CONTINUOUS_RESEARCH.md: supported additionally needs genuinely prospective t >= 2 and enough new evidence)."""
    test, fwd = summary["test"]["monthly"], summary["forward"]["monthly"]
    tm, tt, fm, ft = test["mean"], test["t"], fwd["mean"], fwd["t"]
    test_ok = tm is not None and tm > 0 and tt is not None and tt >= 2
    fwd_ok = fm is not None and fm > 0
    prospective = summary.get("prospective") or {}
    pm = prospective.get("monthly", {})
    enough = prospective.get("events", 0) >= min_forward_events and prospective.get("months", 0) >= min_forward_months
    prospective_ok = (pm.get("mean") or 0) > 0 and (pm.get("t") or 0) >= 2
    if tm is not None and tm < 0 and tt is not None and tt <= -2 and fm is not None and fm < 0:
        status = "fell-back"
    elif not test_ok:
        status = "none"
    elif fwd_ok and ft is not None and ft >= 2 and prospective_ok and enough:
        status = "supported"
    else:
        status = "weak"
    return {"pass_bar": bool(test_ok and fwd_ok), "status": status, "forward_evidence_enough": enough}


def calm_report(months, top_minus_avg, vol, periods, dev_period="development"):
    """Ranked top 10% minus the average stock, split into calm and stressed months by SPY's 20-day volatility
    against its median over the development months (fixed from development data only)."""
    a, b = periods[dev_period]
    dev = sorted(v for m, v in vol.items() if a <= m <= b and v is not None)
    if not dev:
        raise ValueError("No development-period volatility")
    median = dev[len(dev) // 2] if len(dev) % 2 else (dev[len(dev) // 2 - 1] + dev[len(dev) // 2]) / 2
    groups = {}
    # Month keys are signal month-ends; use the first full prospective signal month,
    # not the old period named "forward". Only completed next-month returns enter gap.
    for name, (first, last) in {**periods, "prospective": (PROSPECTIVE_START[:7], periods["forward"][1])}.items():
        for group in ("calm", "stressed"):
            xs = [top_minus_avg[m] for m in months if first <= m <= last and m in top_minus_avg and vol.get(m) is not None
                  and (vol[m] > median) == (group == "stressed")]
            groups.setdefault(name, {})[group] = p3.stat(xs)
    positive = lambda p, g: (groups[p][g]["mean"] or 0) > 0 and groups[p][g]["n"] > 0
    holds_in = [g for g in ("calm", "stressed") if positive("test", g) and positive("forward", g)]
    test_both = positive("test", "calm") and positive("test", "stressed")
    fwd_both = positive("forward", "calm") and positive("forward", "stressed")
    sure = all(positive("prospective", g) and (groups["prospective"][g]["t"] or 0) >= 2
               and groups["prospective"][g]["n"] >= 24 for g in ("calm", "stressed"))
    status = "supported" if test_both and fwd_both and sure else "weak" if test_both else "none"
    return {"median_vol": median, "groups": groups, "holds_in": holds_in, "pass_bar": bool(test_both and fwd_both), "status": status}
