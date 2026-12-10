"""Phase 1 of the Evidence-Weighted Opportunity Model: a point-in-time fundamentals panel.

Offline research code. It reads EDGAR bulk files (submissions + companyfacts), keeps every
fact together with the filing that disclosed it, and answers one question honestly:
"what could an investor have known on date D?"

Rules that make the answer honest:
* A fact is visible only from the first weekday after its filing's SEC acceptance date
  (New York time), so an after-hours filing is never used on the day it appeared.
* A restated value is visible only from the date its amending filing was accepted.
* Nothing here writes to the database or touches the app.
"""
import argparse
from bisect import bisect_right
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import json
import re
from zipfile import ZipFile

from .historical_sec_facts import MAX_MEMBER_BYTES, read_company_facts

FORMS = {"10-K", "10-Q", "20-F", "40-F"}
ANNUAL_FORMS = {"10-K", "20-F", "40-F"}
# concept -> (taxonomy, unit, kind). "flow" facts cover a period; "instant" facts are balances.
CONCEPTS = {
    "Assets": ("us-gaap", "USD", "instant"),
    "Liabilities": ("us-gaap", "USD", "instant"),
    "StockholdersEquity": ("us-gaap", "USD", "instant"),
    "NetIncomeLoss": ("us-gaap", "USD", "flow"),
    "OperatingIncomeLoss": ("us-gaap", "USD", "flow"),
    "GrossProfit": ("us-gaap", "USD", "flow"),
    "CostOfRevenue": ("us-gaap", "USD", "flow"),
    "CostOfGoodsAndServicesSold": ("us-gaap", "USD", "flow"),
    "InterestExpense": ("us-gaap", "USD", "flow"),
    "InterestExpenseNonoperating": ("us-gaap", "USD", "flow"),
    "InterestExpenseDebt": ("us-gaap", "USD", "flow"),
    "InterestAndDebtExpense": ("us-gaap", "USD", "flow"),
    "NetCashProvidedByUsedInOperatingActivities": ("us-gaap", "USD", "flow"),
    "RevenueFromContractWithCustomerExcludingAssessedTax": ("us-gaap", "USD", "flow"),
    "Revenues": ("us-gaap", "USD", "flow"),
    "SalesRevenueNet": ("us-gaap", "USD", "flow"),
    "EntityCommonStockSharesOutstanding": ("dei", "shares", "instant"),
}
REVENUE_TAGS = ("RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet")
COST_TAGS = ("CostOfRevenue", "CostOfGoodsAndServicesSold")
INTEREST_TAGS = ("InterestExpense", "InterestExpenseNonoperating", "InterestExpenseDebt", "InterestAndDebtExpense")
FEATURES = (
    "gross_profitability", "operating_profitability", "accruals", "asset_growth",
    "leverage", "share_growth", "interest_burden",
)


def _nth_sunday(year, month, n):
    day = date(year, month, 1)
    day += timedelta(days=(6 - day.weekday()) % 7 + 7 * (n - 1))
    return day


def new_york_date(moment):
    """Calendar date in New York at `moment` (an aware datetime). US daylight-saving rules built in,
    so it works on Windows machines that ship no time-zone database."""
    utc = moment.astimezone(timezone.utc)
    year = utc.year
    start = datetime.combine(_nth_sunday(year, 3, 2), datetime.min.time(), timezone.utc) + timedelta(hours=7)
    end = datetime.combine(_nth_sunday(year, 11, 1), datetime.min.time(), timezone.utc) + timedelta(hours=6)
    offset = -4 if start <= utc < end else -5
    return (utc + timedelta(hours=offset)).date()


def usable_from(accepted_at):
    """First calendar date a filing accepted at `accepted_at` may be used: next weekday, New York time."""
    day = new_york_date(accepted_at) + timedelta(days=1)
    while day.weekday() >= 5:
        day += timedelta(days=1)
    return day


def filings_from_submissions(cik, payload, archive=None):
    """All 10-K/10-Q/20-F/40-F filings with acceptance times (no age cut-off, unlike the app importer)."""
    if str(payload.get("cik", "")).zfill(10) != cik:
        raise ValueError("SEC submissions issuer identity mismatch")
    parts = [payload["filings"]["recent"]]
    if archive is not None:
        for partition in payload["filings"].get("files", [])[:64]:
            name = partition["name"]
            if not re.fullmatch(fr"CIK{cik}-submissions-[0-9]+\.json", name):
                continue
            if callable(archive):  # live API: archive(name) returns the parsed partition
                parts.append(archive(name))
                continue
            info = archive.getinfo(name)
            if info.file_size > MAX_MEMBER_BYTES:
                raise ValueError("submissions partition exceeds byte limit")
            with archive.open(info) as stream:
                parts.append(json.loads(stream.read(MAX_MEMBER_BYTES + 1)))
    out = {}
    for part in parts:
        for accession, form, accepted in zip(
                part["accessionNumber"], part["form"], part["acceptanceDateTime"], strict=True):
            if not re.fullmatch(r"\d{10}-\d{2}-\d{6}", accession) or form.removesuffix("/A") not in FORMS:
                continue
            try:
                at = datetime.fromisoformat(accepted.replace("Z", "+00:00"))
            except (AttributeError, ValueError):
                continue
            if at.tzinfo is not None:
                out[accession] = {"accession": accession, "form": form, "accepted_at": at}
    return out


def fact_rows(cik, payload, filings):
    """Facts with provenance. Each row: concept, start, end, value, accession, form, usable_from."""
    if str(payload.get("cik", "")).zfill(10) != cik:
        raise ValueError("SEC company facts issuer identity mismatch")
    seen = set()
    for concept, (taxonomy, unit, kind) in sorted(CONCEPTS.items()):
        for item in payload["facts"].get(taxonomy, {}).get(concept, {}).get("units", {}).get(unit, []):
            filing = filings.get(item.get("accn"))
            if filing is None or item.get("form") != filing["form"]:
                continue
            try:
                end = date.fromisoformat(item["end"])
                if kind == "flow" and "start" not in item:
                    continue
                start = date.fromisoformat(item["start"]) if "start" in item else end
                value = item["val"]
            except (KeyError, TypeError, ValueError):
                continue
            if (start > end or isinstance(value, bool) or not isinstance(value, (int, Decimal))
                    or not Decimal(value).is_finite() or abs(value) > 10**19):
                continue
            key = (item["accn"], concept, start, end, value)
            if key in seen:
                continue
            seen.add(key)
            yield {
                "concept": concept, "start": start, "end": end, "value": Decimal(value),
                "accession": item["accn"], "form": filing["form"],
                "usable_from": usable_from(filing["accepted_at"]),
            }


class Panel:
    """Facts for one issuer, queried as of a date."""

    def __init__(self, rows):
        self.rows = sorted(rows, key=lambda r: (r["usable_from"], r["accession"]))
        self._dates = [r["usable_from"] for r in self.rows]

    def known(self, asof):
        """Latest-filed version of every (concept, start, end) fact usable on `asof`."""
        latest = {}
        for row in self.rows[:bisect_right(self._dates, asof)]:
            latest[(row["concept"], row["start"], row["end"])] = row
        return latest

    def _duration_facts(self, known, tags):
        for tag in tags:
            found = {(k[1], k[2]): r for k, r in known.items() if k[0] == tag}
            if found:
                return found
        return {}

    def ttm(self, known, tags):
        """Trailing-twelve-month flow: annual value, rolled forward with year-to-date figures.

        TTM = FY + YTD(current) - YTD(prior year), using the newest period the filings support.
        Returns (value, period_end) or None.
        """
        facts = self._duration_facts(known, tags)
        annual = {k: r for k, r in facts.items() if 350 <= (k[1] - k[0]).days <= 380}
        if not annual:
            return None
        (a_start, a_end), a_row = max(annual.items(), key=lambda kv: kv[0][1])
        best = (a_row["value"], a_end)
        for (s, e), row in facts.items():
            if e <= a_end or not (60 <= (e - s).days < 350) or abs((s - a_end).days) > 7:
                continue
            for (ps, pe), prior in facts.items():
                if (abs((pe - e).days - -365) <= 7 and abs((ps - a_start).days) <= 7
                        and abs((pe - ps).days - (e - s).days) <= 7):
                    if e > best[1]:
                        best = (a_row["value"] + row["value"] - prior["value"], e)
        return best

    def instant(self, known, concept, on_or_before=None):
        rows = [(k[2], r) for k, r in known.items() if k[0] == concept
                and (on_or_before is None or k[2] <= on_or_before)]
        if not rows:
            return None
        end, row = max(rows, key=lambda x: x[0])
        return row["value"], end

    def inputs(self, asof):
        """The newest known value of each raw concept with its source filing, for hand-checking."""
        known = self.known(asof)
        latest = {}
        for (concept, start, end), row in known.items():
            current = latest.get(concept)
            if current is None or (end, (end - start).days) > (current["end"], (current["end"] - current["start"]).days):
                latest[concept] = row
        return {c: {"value": str(r["value"]), "period": f"{r['start']} to {r['end']}", "form": r["form"],
                    "accession": r["accession"], "usable_from": r["usable_from"].isoformat()}
                for c, r in sorted(latest.items())}

    def features(self, asof):
        """Feature dict for `asof`; a missing input gives None, never a guess."""
        known = self.known(asof)
        out = {name: None for name in FEATURES}
        out["asof"] = asof.isoformat()
        assets = self.instant(known, "Assets")
        if assets is None or assets[0] <= 0:
            return out
        a_now, a_end = assets
        gross = self.ttm(known, ("GrossProfit",))
        if gross is None:
            rev, cost = self.ttm(known, REVENUE_TAGS), self.ttm(known, COST_TAGS)
            gross = (rev[0] - cost[0], rev[1]) if rev and cost and rev[1] == cost[1] else None
        if gross is not None:
            out["gross_profitability"] = float(gross[0] / a_now)
        op = self.ttm(known, ("OperatingIncomeLoss",))
        if op is not None:
            out["operating_profitability"] = float(op[0] / a_now)
        ni, cfo = self.ttm(known, ("NetIncomeLoss",)), self.ttm(known, ("NetCashProvidedByUsedInOperatingActivities",))
        if ni is not None and cfo is not None and ni[1] == cfo[1]:
            out["accruals"] = float((ni[0] - cfo[0]) / a_now)
        year_ago = self.instant(known, "Assets", a_end - timedelta(days=358))
        if year_ago is not None and year_ago[0] > 0 and 340 <= (a_end - year_ago[1]).days <= 390:
            out["asset_growth"] = float(a_now / year_ago[0] - 1)
        liabilities = self.instant(known, "Liabilities")
        if liabilities is not None:
            out["leverage"] = float(liabilities[0] / a_now)
        shares = self.instant(known, "EntityCommonStockSharesOutstanding")
        old_shares = self.instant(known, "EntityCommonStockSharesOutstanding",
                                  shares[1] - timedelta(days=330)) if shares else None
        if shares and old_shares and old_shares[0] > 0 and 300 <= (shares[1] - old_shares[1]).days <= 460:
            out["share_growth"] = float(shares[0] / old_shares[0] - 1)
        interest = self.ttm(known, INTEREST_TAGS)
        if interest is not None and op is not None and op[0] > 0:
            out["interest_burden"] = float(abs(interest[0]) / op[0])
        return out


def panel_for(cik, submissions_zip, facts_zip):
    from .historical_sec import read_submission
    filings = filings_from_submissions(cik, read_submission(cik, submissions_zip), submissions_zip)
    return Panel(fact_rows(cik, read_company_facts(facts_zip, cik), filings))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--submissions", required=True)
    parser.add_argument("--company-facts", required=True)
    parser.add_argument("--asof", required=True, nargs="+", help="ISO dates")
    parser.add_argument("ciks", nargs="+")
    args = parser.parse_args()
    if any(not re.fullmatch(r"[0-9]{1,10}", c) for c in args.ciks):
        parser.error("Supply numeric CIKs")
    with ZipFile(args.submissions) as subs, ZipFile(args.company_facts) as facts:
        for cik in sorted({c.zfill(10) for c in args.ciks}):
            panel = panel_for(cik, subs, facts)
            for day in args.asof:
                print(json.dumps({"cik": cik, **panel.features(date.fromisoformat(day))}))


if __name__ == "__main__":
    main()
