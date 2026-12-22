"""EWOM live quality rank, version 2 ("investable"), and its forward check. Runs monthly online.

Uses the v2 rule exactly as pre-registered and tested (docs/EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md, PASS):
only companies with positive 12-month net income and operating income are ranked, on profitability, revenue
growth, value (earnings yield), 12-1 month price trend and few new shares. Frozen code: quant/phase4_test.py.
Forward check: every month-end from Dec 2025, point in time, next-month returns.

Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes ewom-latest.json to --out.
"""
import argparse
from pathlib import Path
from datetime import date, datetime, timedelta, timezone
import json
from multiprocessing import Pool
import os
import re
import subprocess
import time
from zipfile import ZipFile

from . import phase3_test as p3
from . import phase4_test as p4
from . import ranked_guard as guard
from . import split_basis
from . import ranked_v3 as v3
from . import ewom_inputs
from .historical_sec import read_submission
from .historical_sec_facts import read_company_facts
from .point_in_time import fact_rows, filings_from_submissions
from .ewom import mean
from .industry import industry_of, parse_sic_definitions, read_zip_member
from .phase3_universe import SUBMISSIONS_URL, alpaca_assets, download, match_assets, read_companies

FORWARD_FIRST = "2025-12"
FUND_SIC, FUND_NAME, is_fund = p4.FUND_SIC, p4.FUND_NAME, p4.is_fund
SIGNAL_LABELS = {"profitability": "Profit vs assets", "growth": "Revenue growth", "value": "Value (earnings vs price)",
                 "trend": "Price trend (11 months before the ranking month)", "shares": "Few new shares issued"}


def last_complete_month(today):
    first = today.replace(day=1) - timedelta(days=1)
    return f"{first.year:04d}-{first.month:02d}"


def percentiles(values):
    ranks = p3.cross_rank(values)
    return {k: None if v is None else round(100 * v, 1) for k, v in ranks.items()}


def top_symbols(scores, count=20):
    """Best score first, ties by ticker."""
    return sorted((s for s, v in scores.items() if v is not None), key=lambda s: (-scores[s], s))[:count]


def score_metadata(scores):
    """Display and export fields only; assign ordinal ranks from exact composite order."""
    order, pct = top_symbols(scores, None), percentiles(scores)
    return order, {s: {"score": pct[s], "composite": round(scores[s], 6), "scoreRank": i}
                   for i, s in enumerate(order, 1)}


def unique_issuers(rows):
    selected, ambiguous = {}, set()
    for row in rows:
        symbol = row["symbol"]
        if not row.get("cik") or (symbol in selected and selected[symbol]["cik"] != row["cik"]):
            ambiguous.add(symbol)
        else:
            selected[symbol] = row
    return {k: v for k, v in selected.items() if k not in ambiguous}, sorted(ambiguous)


def known_industry(industry):
    """A missing industry never consumes a slot in the live top selection."""
    return (industry.strip() or None) if isinstance(industry, str) else None


def live_selection(scores, gated, adj=None, month=None):
    """Use the unrounded composite, then apply the live trend order and industry cap.

    The selected names are explicitly separate from the browse list; a sparse selection
    never promotes the industry overflow. Frozen backtest helpers are not changed.
    """
    order = top_symbols(scores, None)
    if adj is not None and month is not None:
        below = guard.below_average(order, adj, month)
        order = guard.guard_order(order, {s: s not in below for s in order})
    listed = [s for s in order if (gated[s].get("cap") or 0) >= v3.MIN_CAP]
    selected, rest, count = [], [], {}
    for symbol in listed:
        ind = known_industry(gated[symbol].get("industry"))
        if len(selected) < v3.TOP and ind is not None and count.get(ind, 0) < v3.PER_INDUSTRY:
            selected.append(symbol)
            count[ind] = count.get(ind, 0) + 1
        else:
            rest.append(symbol)
    return selected + rest, selected


def listed_order(scores, gated, adj=None, month=None):
    return live_selection(scores, gated, adj, month)[0]


def previous_selection(month, asof, scores, gated, adj):
    return {"month": month, "asof": asof, "symbols": live_selection(scores, gated, adj, month)[1]}


def unranked_reason(gated_row, fundamentals_value):
    """Plain reason a priced, liquid stock is not ranked."""
    v = fundamentals_value
    if not v:
        return "No recent SEC financial statements"
    if not (v["ni"] and v["ni"] > 0):
        return "Loss-making over the last 12 months"
    if not (v["op"] and v["op"] > 0):
        return "Operating loss over the last 12 months"
    if gated_row and gated_row["parts"].get("value") is None and v.get("shares"):
        return "Earnings and share price do not add up (P/E under 2 or share count unclear)"
    missing = [SIGNAL_LABELS[p] for p in p4.REQUIRED if gated_row and gated_row["parts"].get(p) is None]
    return "Missing data: " + ", ".join(missing) if missing else "Not enough parts reported"


def forward_check(results):
    rows = [(m, r) for m, r in sorted(results.items()) if r]
    def summary(key):
        xs = [r[key] for _, r in rows if r[key] is not None]
        st = p3.stat(xs) if len(xs) >= 3 else {"n": len(xs), "mean": mean(xs) if xs else None, "t": None}
        st["right_direction"] = sum(x > 0 for x in xs)
        return st
    return {"months": [{"month": m, "ranked": r["ranked"], "ic": r["ic"], "top10_vs_average": r["top10_vs_universe"], "top20_vs_average": r["top20_vs_universe"],
                        **{k: r[k] for k in ("eligible", "unresolved", "unresolved_eligible", "stale_excluded") if k in r}} for m, r in rows],
            "score": summary("ic"), "top10": summary("top10_vs_universe"), "top20": summary("top20_vs_universe")}


def write_latest_report(out, report):
    with open(os.path.join(out, "ewom-latest.json"), "w") as handle:
        json.dump(report, handle, separators=(",", ":"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache")
    parser.add_argument("--out")
    parser.add_argument("--repair-only", type=Path, metavar="VERIFIED_ARCHIVE")
    parser.add_argument("--repair-out", type=Path, metavar="NEW_REPORT")
    parser.add_argument("--legacy-report", type=Path)
    parser.add_argument("--legacy-crosswalk", type=Path)
    parser.add_argument("--capture-sidecar", action="store_true")
    parser.add_argument("--capture-identities", type=Path, help="Optional verified dated identity manifest")
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    if args.repair_only:
        from .ranked_repair import write_report
        if (not args.repair_out or args.out or args.cache or args.capture_sidecar or args.capture_identities or
                args.repair_out.name.lower() in ("ewom-latest.json", "latest.json") or
                bool(args.legacy_report) != bool(args.legacy_crosswalk)):
            parser.error("repair mode requires a new --repair-out, optional paired legacy inputs, and no live options")
        write_report(args.repair_only, args.repair_out,
                     legacy_report=args.legacy_report, legacy_crosswalk=args.legacy_crosswalk)
        return
    if not args.cache or not args.out or args.repair_out or args.legacy_report or args.legacy_crosswalk:
        parser.error("legacy mode requires --cache and --out; comparison options require --repair-only")
    if args.capture_identities and not args.capture_sidecar:
        parser.error("--capture-identities requires --capture-sidecar")
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    os.makedirs(args.cache, exist_ok=True)
    os.makedirs(args.out, exist_ok=True)
    started = time.time()
    alpaca, sec = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}, {"User-Agent": agent}

    sub_path = download(SUBMISSIONS_URL, os.path.join(args.cache, "submissions.zip"), agent)
    facts_path = p3.fetch_file(p3.FACTS_URL, os.path.join(args.cache, "companyfacts.zip"), sec)
    sic_zip = p3.fetch_file(p3.FRENCH + "Siccodes49.zip", os.path.join(args.cache, "Siccodes49.zip"), {"User-Agent": "Mozilla/5.0"})
    table = parse_sic_definitions(read_zip_member(sic_zip, (".txt",)))
    rows, coverage = match_assets(read_companies(sub_path), alpaca_assets(alpaca))
    linked = [r for r in rows if r["symbol"]]
    industry = {r["cik"]: industry_of(r["sic"], table) for r in linked}
    linked = [r for r in linked if industry[r["cik"]] and not is_fund(r)]

    last = last_complete_month(date.today())
    months = p3.month_list(FORWARD_FIRST, last)
    y, m = map(int, FORWARD_FIRST.split("-"))
    p3.PRICE_START = (date(y, m, 1) - timedelta(days=440)).isoformat()  # 12-1 month price trend needs 13 months
    p3.PRICE_END = (date.today() - timedelta(days=1)).isoformat()  # free SIP data refuses the latest 15 minutes
    prices_from = datetime.now(timezone.utc).isoformat(timespec="seconds")
    end_caps, _ = p3.price_caps(linked, rows)
    symbols = sorted({r["symbol"] for r in linked})
    p3.ADJUSTMENT = "all"
    adj, req_a = p3.load_prices(symbols + ["SPY"], alpaca, end_caps)
    p3.ADJUSTMENT = "raw"
    raw, req_r = p3.load_prices([s for s in symbols if s in adj], alpaca, end_caps)

    # From two years before the first scored month, so every share count in use can be carried forward.
    splits = split_basis.fetch_splits([s for s in symbols if s in adj], alpaca, f"{y - 2:04d}-{m:02d}-01",
                                      date.today().isoformat(), get=p3.get_json)
    prices_to = datetime.now(timezone.utc).isoformat(timespec="seconds")
    spy = adj.get("SPY", {})
    from .exchange_dates import month_end
    month_end_day = {mm: month_end(mm) for mm in p3.month_list(p4.prev_month(months[0], 12), last)}
    if any(not spy.get(mm) or spy[mm][0] != month_end_day[mm] or not spy[mm][1] > 0 for mm in months):
        raise ValueError("Missing exact month-end benchmark. Ranking withheld.")
    priced = [r for r in linked if r["symbol"] in adj]
    jobs = [(r["cik"], [month_end_day[mm] for mm in months]) for r in priced]
    fundamentals = {}
    with Pool(args.workers, initializer=p3._init, initargs=(sub_path, facts_path)) as pool:
        for cik, out in pool.imap_unordered(p4._company, jobs, chunksize=8):
            if out:
                fundamentals[cik] = out
    # Do not break identity ties with today's most recent filing.
    by_symbol, ambiguous = unique_issuers(priced)

    results, previous_top = {}, None
    for mm in months:
        if p3.next_month(mm) > last:
            continue
        coverage = {}
        eligible, gated = p4.month_rows(mm, by_symbol, adj, raw, fundamentals, industry, month_end_day[mm], splits=splits,
                                        sessions=month_end_day, coverage=coverage)
        results[mm] = p4.evaluate_month(eligible, gated)
        if results[mm]:
            results[mm].update(stale_excluded=len(coverage["stale"]), unresolved_eligible=len(coverage["unresolved"]))
        if p3.next_month(mm) == last:
            previous_top = previous_selection(mm, month_end_day[mm], {s: v[0] for s, v in p4.score_v2(gated).items()}, gated, adj)

    day = month_end_day[last]
    coverage = {}
    eligible, gated = p4.month_rows(last, by_symbol, adj, raw, fundamentals, industry, day, splits=splits,
                                    sessions=month_end_day, coverage=coverage)
    scored = p4.score_v2(gated)
    scores = {s: v[0] for s, v in scored.items()}
    cohorts = p4.rank_cohorts(gated)
    score_order, display_scores = score_metadata(scores)
    order, selected_top = live_selection(scores, gated, adj, last)
    rows_out, unranked = {}, {}
    below = guard.below_average(list(scored), adj, last)
    for s in eligible:
        r = by_symbol[s]
        if s in scored:
            parts = gated[s]["parts"]
            rows_out[s] = {**display_scores[s], "cohorts": cohorts[s], "revenueAccessions": gated[s]["revenue_accessions"], "industry": industry[r["cik"]][2],
                           "industryKey": known_industry(gated[s].get("industry")),
                           "signals": {k: round(x, 2) for k, x in scored[s][1].items()},
                           "raw": {"pe": round(1 / parts["value"], 1) if parts["value"] and parts["value"] > 0 else None,
                                   "revenue_growth": None if parts["growth"] is None else round(parts["growth"], 4),
                                   "trend_12_1": None if parts["trend"] is None else round(parts["trend"], 4),
                                   "op_margin_on_assets": None if parts["profitability"] is None else round(parts["profitability"], 4)},
                           "cap": None if gated[s].get("cap") is None else round(gated[s]["cap"]),
                           "below_average": s in below,
                           "avg9_ratio": None if (lr := guard.live_ratio(adj.get(s, {}), last)) is None else round(lr, 4)}
        else:
            unranked[s] = unranked_reason(gated.get(s), fundamentals.get(r["cik"], {}).get(day))
    try:
        commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip() or None
    except OSError:
        commit = None
    report = {"version": 2, "asof": day, "month": last, "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "code": commit,
              "stocks": len(rows_out), "eligible": len(eligible), "tier": "Supported by our data",
              "shareBasis": split_basis.VERSION, "staleExcluded": coverage["stale"],
              "test": {"preregistration": "docs/EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md", "holdout": "2022-2025: top 20 +1.3%/month vs the average stock (t 3.2); IC +0.024 (t 2.65)"},
              "signalLabels": SIGNAL_LABELS, "forward": forward_check(results),
              "coverage": {**coverage, "ambiguous_issuer": ambiguous, "linked": len(linked), "priced": len(priced), "with_fundamentals": len(fundamentals), "price_requests": req_a + req_r},
              "minutes": round((time.time() - started) / 60, 1), "previousTop": previous_top,
              "order": order, "selectedTop": selected_top, "scoreOrder": score_order,
              "evidenceVersion": "asof-v3", "rules": {"min_cap": v3.MIN_CAP, "per_industry": v3.PER_INDUSTRY, "average_months": guard.AVG_MONTHS,
                        "missing_industry_parity": False,
                        "missing_industry_policy": "live_excludes_from_selected_top; legacy_v3_unchanged"},
              "rows": rows_out, "unranked": unranked}
    used = {s: by_symbol[s]["cik"] for s in eligible}
    filings = {}
    with ZipFile(sub_path) as subs, ZipFile(facts_path) as facts:
        for cik in sorted({used[s] for s in score_order}):
            known = filings_from_submissions(cik, read_submission(cik, subs), subs)
            filings[cik] = ewom_inputs.filings_in_use(fact_rows(cik, read_company_facts(facts, cik), known), known, day)
    _, report["inputsSha256"] = ewom_inputs.write(args.out, {
        "schema": 1, "evidenceVersion": report["evidenceVersion"], "asof": day, "code": commit, "rules": report["rules"], "shareBasis": report["shareBasis"],
        "prices": {"provider": "Alpaca", "feed": "sip", "adjustments": ["all", "raw"], "retrievedFrom": prices_from,
                   "retrievedTo": prices_to, "shareClass": "not verified",
                   "monthly": {s: {"cik": used[s], "all": adj.get(s), "raw": raw.get(s)} for s in sorted(used)}},
        "splits": {s: splits.get(s) for s in sorted(used)},
        "sec": {"submissionsSha256": ewom_inputs.file_sha256(sub_path), "companyFactsSha256": ewom_inputs.file_sha256(facts_path),
                "values": {cik: fundamentals.get(cik, {}).get(day) for cik in sorted(set(used.values()))}, "filings": filings},
        "spy": adj.get("SPY")})
    write_latest_report(args.out, report)
    if args.capture_sidecar:
        from .ewom_capture import make_capture, verified_commit, write_capture
        try:
            commit_sha = verified_commit(os.environ.get("GITHUB_SHA"))
            evidence = json.loads(args.capture_identities.read_text()) if args.capture_identities else None
            capture = make_capture(report, scores, by_symbol, adj, raw_marks=raw, implementation_commit=commit_sha,
                                   run_id=os.environ.get("GITHUB_RUN_ID", ""), run_attempt=os.environ.get("GITHUB_RUN_ATTEMPT", ""),
                                   captured_at=datetime.now(timezone.utc), price_end=p3.PRICE_END, identity_evidence=evidence)
            print("EWOM_CAPTURE_FILE " + str(write_capture(args.out, capture)))
        except (ValueError, OSError, subprocess.CalledProcessError, KeyError) as error:
            print("EWOM_CAPTURE_UNAVAILABLE " + str(error))
    fwd = report["forward"]
    print("SUMMARY_JSON " + json.dumps({k: report[k] for k in ("asof", "month", "stocks", "eligible", "minutes")} | {"forward": {k: fwd[k] for k in ("score", "top10", "top20")}, "top": report["selectedTop"]}))


if __name__ == "__main__":
    main()
