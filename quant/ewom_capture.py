"""Create-only EWOM capture sidecar; never changes the display payload."""

import argparse
import calendar
from datetime import date, datetime, time, timedelta
import hashlib
import json
from math import isfinite
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

SCHEMA_VERSION = 1
# Version 2: same rules, share counts and raw prices on one split basis (split_basis.py). Version 1 captures stand.
RULE_ID = "ewom-v2-ranked-v3-industry-cap-sma10"
RULE_VERSION = 2
CALENDAR_SOURCE = ("https://ir.theice.com/press/news-details/2025/"
                   "NYSE-Group-Announces-2026-2027-and-2028-Holiday-and-Early-Closings-Calendar/default.aspx")
# NYSE Arca calendar for SPY. Extend with a reviewed exchange calendar, not guessed future dates.
HOLIDAYS = {
    2026: "01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25",
    2027: "01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24",
    2028: "01-17 02-21 04-14 05-29 06-19 07-04 09-04 11-23 12-25",
}
EARLY = {"2026-11-27", "2026-12-24", "2027-11-26", "2028-07-03", "2028-11-24"}
SHA = re.compile(r"[0-9a-f]{40}")
RUN = re.compile(r"[1-9][0-9]{0,18}")
MIC = re.compile(r"[A-Z0-9]{4}")
CIK = re.compile(r"[0-9]{1,10}")
IDENTITY_FIELDS = ("cik", "shareClassEvidence", "exchangeMic")


def verified_commit(expected):
    checkout = subprocess.run(["git", "rev-parse", "--verify", "HEAD^{commit}"],
                                check=True, capture_output=True, text=True).stdout.strip()
    if not SHA.fullmatch(checkout) or (expected is not None and expected != checkout):
        raise ValueError("capture requires the full verified checkout commit")
    subprocess.run(["git", "diff", "--quiet", "HEAD", "--", "quant", ".github/workflows/ewom-monthly.yml"],
                   check=True)
    return checkout


def decision_close(asof, spy_months):
    day = date.fromisoformat(asof)
    if day.year not in HOLIDAYS:
        raise ValueError("decision outside the pinned NYSE calendar")
    last = day.replace(day=calendar.monthrange(day.year, day.month)[1])
    while last.weekday() >= 5 or last.isoformat()[5:] in HOLIDAYS[day.year].split():
        last -= timedelta(days=1)
    bar = spy_months.get(asof[:7])
    if day != last or not bar or str(bar[0]) != asof:
        raise ValueError("decision requires a SPY bar on the NYSE month-end session")
    return datetime.combine(day, time(13 if asof in EARLY else 16), ZoneInfo("America/New_York"))


def _cik(value):
    value = str(value or "")
    return value.zfill(10) if CIK.fullmatch(value) and int(value) else None


def _identity(evidence, asof, cutoff, scoring_cik):
    empty = dict.fromkeys(IDENTITY_FIELDS)
    if not isinstance(evidence, dict):
        return {**empty, "identityReasons": dict.fromkeys(IDENTITY_FIELDS, "no_dated_verified_evidence")}
    issue, mic, source = (evidence.get(key) for key in ("shareClass", "exchangeMic", "source"))
    cik = _cik(evidence.get("cik"))
    try:
        known = datetime.fromisoformat(evidence.get("knownAt", ""))
        valid_time = known.utcoffset() is not None and known <= cutoff
    except (TypeError, ValueError):
        valid_time = False
    sec_path = (rf"https://www\.sec\.gov/Archives/edgar/data/{int(cik)}/[0-9]{{18}}/[A-Za-z0-9_.-]+"
                if cik else r"(?!)")
    if not (evidence.get("status") == "verified" and evidence.get("decisionSession") == asof
            and cik is not None and cik == scoring_cik and valid_time
            and isinstance(source, str) and re.fullmatch(sec_path, source)):
        return {**empty, "identityReasons": dict.fromkeys(IDENTITY_FIELDS, "dated_evidence_not_verified_for_scoring_issuer")}
    share = ({"title": issue.strip(), "source": source, "knownAt": known.isoformat(), "decisionSession": asof}
             if isinstance(issue, str) and issue.strip() else None)
    mic = mic if isinstance(mic, str) and MIC.fullmatch(mic) else None
    return {"cik": cik, "shareClassEvidence": share, "exchangeMic": mic,
            "identityReasons": {key: "not_verified_in_dated_evidence"
                                for key, value in (("shareClassEvidence", share), ("exchangeMic", mic)) if value is None},
            "identitySource": source, "identityKnownAt": known.isoformat()}


def make_capture(report, scores, score_inputs, marks, *, implementation_commit, run_id, run_attempt,
                 captured_at, price_end, identity_evidence=None, raw_marks=None):
    if not (SHA.fullmatch(implementation_commit) and RUN.fullmatch(run_id) and RUN.fullmatch(run_attempt)):
        raise ValueError("capture requires full commit, run ID and run attempt")
    asof = report["asof"]
    if report["month"] != asof[:7]:
        raise ValueError("decision session is not in the scored month")
    close = decision_close(asof, marks.get("SPY", {}))
    if captured_at.utcoffset() is None or captured_at < close:
        raise ValueError("capture requires an offset and must follow the decision close")
    if identity_evidence is not None and not isinstance(identity_evidence, dict):
        raise ValueError("dated identity evidence must be keyed by symbol")
    identity_evidence = identity_evidence or {}
    v3 = report.get("evidenceVersion") == "asof-v3"
    turnover = (raw_marks or {}) if v3 else marks
    rows = {}
    for s in report["scoreOrder"]:
        score = scores[s]
        if not isfinite(score):
            raise ValueError("nonfinite composite in capture")
        scoring_cik = _cik(score_inputs.get(s, {}).get("cik"))
        monthly = turnover.get(s, {}).get(report["month"])
        volume = monthly[2] if monthly and monthly[0] == asof else None
        dv = volume if type(volume) in (int, float) and isfinite(volume) and volume > 0 else None
        rows[s] = {"exactComposite": repr(score), "scoreInputCik": scoring_cik,
                   "selectionDollarVolume": dv,
                   "selectionDollarVolumeReason": None if dv is not None else ("no_positive_same_session_raw_adv" if v3 else "no_positive_same_session_adjusted_adv"),
                   **_identity(identity_evidence.get(s), asof, close, scoring_cik)}
    return {"schema_version": SCHEMA_VERSION, "rule_id": RULE_ID, "rule_version": 3 if v3 else RULE_VERSION, "rule_parameters": report.get("rules", {}),
            "implementation_commit": implementation_commit, "run_id": run_id, "run_attempt": run_attempt,
            "decision_session": asof, "decision_close_at": close.isoformat(), "calendar_source": CALENDAR_SOURCE,
            "captured_at": captured_at.isoformat(),
            "price_source": {"provider": "Alpaca", "feed": "sip", "currency": "USD", "timeframe": "1Day",
                             "ranking_adjustment": "all", "capitalization_adjustment": "raw",
                             "query_end": price_end, "selection_dollar_volume": ("raw_" if v3 else "") + "mean_close_times_volume_last_20_bars_min_15"},
            **{key: list(report[key]) for key in ("order", "selectedTop", "scoreOrder")}, "rows": rows}


def _archive_name(payload):
    run, attempt, commit = (payload[k] for k in ("run_id", "run_attempt", "implementation_commit"))
    if not (RUN.fullmatch(run) and RUN.fullmatch(attempt) and SHA.fullmatch(commit)):
        raise ValueError("invalid capture address")
    return f"{run}-{attempt}-{commit}.json"


def write_capture(out, payload):
    data = json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
    folder = Path(out) / "captures"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / _archive_name(payload)
    with path.open("xb") as handle:
        handle.write(data)
    return path


def mirror_capture(path, account, token, *, fetch=urlopen):
    """Mirror an immutable run artifact to an isolated, content-addressed R2 key.

    Only the serialized capture workflow writes this prefix. Preflight prevents
    replacement by this writer; the GitHub artifact is the immutable original.
    Cloudflare documents atomic conditional writes for S3, not this REST mirror.
    """
    if not re.fullmatch(r"[a-f0-9]{32}", account) or not token:
        raise ValueError("R2 mirror requires configured account and token")
    data = Path(path).read_bytes()
    capture = json.loads(data)
    if Path(path).name != _archive_name(capture):
        raise ValueError("capture file name does not match its address")
    run, attempt, commit = (capture[k] for k in ("run_id", "run_attempt", "implementation_commit"))
    key = f"ewom/captures/{run}/{attempt}/{commit}/{hashlib.sha256(data).hexdigest()}.json"
    url = f"https://api.cloudflare.com/client/v4/accounts/{account}/r2/buckets/radar-market-listings/objects/{quote(key, safe='')}"
    headers = {"Authorization": f"Bearer {token}"}
    try:
        with fetch(Request(url, headers=headers, method="GET"), timeout=30) as existing:
            if existing.read(len(data) + 1) != data:
                raise ValueError("capture key already contains different bytes; refusing replacement")
            return key
    except HTTPError as e:
        if e.code != 404:
            raise
    with fetch(Request(url, data=data, headers={**headers, "Content-Type": "application/json",
                                               "If-None-Match": "*"}, method="PUT"), timeout=60) as response:
        if json.load(response).get("success") is not True:
            raise ValueError("R2 capture mirror was not acknowledged")
    return key


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Mirror a sealed Ranked capture")
    parser.add_argument("capture", type=Path)
    args = parser.parse_args()
    print(mirror_capture(args.capture, os.environ.get("CLOUDFLARE_ACCOUNT_ID", ""),
                         os.environ.get("CLOUDFLARE_API_TOKEN", "")))
