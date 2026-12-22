"""Ranked list v2 ("investable" quality rank): pre-registered in docs/EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md.

Gate: positive 12-month net income and operating income. Parts: profitability, revenue growth, earnings yield
(value), 12-1 month price trend, few new shares. Tested on development, holdout and forward months.
Env: SEC_USER_AGENT, ALPACA_API_KEY, ALPACA_API_SECRET. Writes phase4-test.json to --out.
"""
import argparse
from bisect import bisect_right
from datetime import date, timedelta
import json
from multiprocessing import Pool
import os
import re
import time

from . import phase3_test as p3
from . import split_basis
from .legacy_exit_diagnostics import SCOPE, STRESSES, exposure, stress_rows
from .ewom import mean, spearman
from .historical_sec import read_submission
from .historical_sec_facts import read_company_facts
from .industry import industry_of, industry_rank, parse_sic_definitions, read_zip_member
from .phase3_universe import SUBMISSIONS_URL, alpaca_assets, download, match_assets, read_companies
from .point_in_time import NET_INCOME_TAGS, REVENUE_TAGS, STALE_DAYS, fact_rows, filings_from_submissions

FIRST, DEV_LAST, HOLD_FIRST, HOLD_LAST, FWD_FIRST, FWD_LAST = "2016-12", "2021-11", "2021-12", "2025-11", "2025-12", "2026-10"
PARTS = ("profitability", "growth", "value", "trend", "shares")
REQUIRED = ("profitability", "value", "trend")
INDUSTRY_PARTS = ("profitability", "growth", "value", "shares")
FUND_SIC = {"6221", "6722", "6726"}
FUND_NAME = re.compile(r"\b(ETF|ETN|ETP|fund|bitcoin|ethereum|ether|crypto|solana|xrp)\b", re.I)


def is_fund(row):
    return str(row.get("sic") or "") in FUND_SIC or bool(FUND_NAME.search(row.get("name") or ""))


# ---------------------------------------------------------------- fundamentals
def snapshots_v2(rows):
    """[(day, assets_end, values)] at each filing date: TTM net income, operating income, revenue (with
    period end), shares outstanding (with date) and the Phase 1 features."""
    panel = p3._Known(rows)
    out, latest, i = [], {}, 0
    for day in sorted({r["usable_from"] for r in panel.rows}):
        while i < len(panel.rows) and panel.rows[i]["usable_from"] <= day:
            r = panel.rows[i]
            latest[(r["concept"], r["start"], r["end"])] = r
            i += 1
        cutoff = day - timedelta(days=p3.RECENT_DAYS)
        panel._known = known = {k: v for k, v in latest.items() if k[2] >= cutoff}
        assets = panel.instant(known, "Assets")
        if assets is None:
            continue
        feats = panel.features(day)
        ni, op = panel.ttm(known, NET_INCOME_TAGS, day), panel.ttm(known, ("OperatingIncomeLoss",), day)
        rev, shares = panel.ttm(known, REVENUE_TAGS, day), panel.instant(known, "EntityCommonStockSharesOutstanding")
        # Rebuild both periods from the same revision set. Keep enough history for FY plus two YTD legs.
        prior = None
        if rev:
            target = rev[1] - timedelta(days=365)
            previous = {k: v for k, v in latest.items() if k[0] in REVENUE_TAGS and k[2] <= target + timedelta(days=20)}
            prior = panel.ttm(previous, REVENUE_TAGS, target)
            if prior and abs((target - prior[1]).days) > 20:
                prior = None
        accessions = sorted({v["accession"] for k, v in latest.items() if k[0] in REVENUE_TAGS
                             and rev and 0 <= (rev[1] - k[2]).days <= 1100})
        count = split_basis.share_count(panel.rows[:i], known)
        older = split_basis.share_count(panel.rows[:i], known, count[1] - timedelta(days=330)) if count else None
        out.append((day, assets[1], {
            "prior_rev": float(prior[0]) if prior else None, "revenue_accessions": accessions,
            "share_counts": (count, older),
            "op_prof": feats.get("operating_profitability"), "share_growth": feats.get("share_growth"),
            "ni": float(ni[0]) if ni else None, "op": float(op[0]) if op else None,
            "rev": float(rev[0]) if rev else None, "rev_end": rev[1] if rev else None,
            "shares": float(shares[0]) if shares and shares[0] > 0 else None, "shares_end": shares[1] if shares else None}))
    return out


def values_at(snaps, day):
    """Values usable on `day` (None when stale), with revenue growth vs the TTM revenue one year earlier."""
    i = bisect_right([s[0] for s in snaps], day)
    if not i:
        return None
    _, a_end, v = snaps[i - 1]
    if (day - a_end).days > STALE_DAYS:
        return None
    v = dict(v)
    v["rev_growth"] = None
    if (v["rev"] is not None and v["rev_end"] and (day - v["rev_end"]).days <= STALE_DAYS
            and (v.get("prior_rev") or 0) > 0):
        v["rev_growth"] = v["rev"] / v["prior_rev"] - 1
    if v["shares_end"] and (day - v["shares_end"]).days > STALE_DAYS:
        v["shares"] = None
    v.pop("rev_end"), v.pop("shares_end")
    return v


def _company(args):
    cik, days = args
    try:
        filings = filings_from_submissions(cik, read_submission(cik, p3._ZIPS["sub"]), p3._ZIPS["sub"])
        snaps = snapshots_v2(list(fact_rows(cik, read_company_facts(p3._ZIPS["facts"], cik), filings)))
    except Exception:
        return cik, None
    out = {}
    for d in days:
        v = values_at(snaps, date.fromisoformat(d))
        if v:
            out[d] = v
    return cik, out


# ---------------------------------------------------------------- scoring
def prev_month(key, n=1):
    y, m = map(int, key.split("-"))
    idx = y * 12 + m - 1 - n
    return f"{idx // 12:04d}-{idx % 12 + 1:02d}"


def rank_cohorts(stocks):
    """Count exactly the nonmissing values admitted by each rank."""
    from collections import Counter
    out = {s: {} for s in stocks}
    for part in PARTS:
        valid = {s: v["industry"] for s, v in stocks.items() if v["parts"].get(part) is not None}
        counts = Counter(valid.values())
        for s, key in valid.items():
            local = part in INDUSTRY_PARTS and key is not None and counts[key] >= 5
            out[s][part] = {"scope": "industry" if local else "market", "n": counts[key] if local else len(valid),
                            "fallback": part in INDUSTRY_PARTS and not local}
    return out


def score_v2(stocks):
    """stocks: {sym: {industry, parts:{part: raw value or None}}} -> {sym: (score, ranks)} for those that qualify."""
    industries = {s: v["industry"] for s, v in stocks.items()}
    ranks = {}
    for part in PARTS:
        raw = {s: v["parts"].get(part) for s, v in stocks.items()}
        if part == "shares":
            raw = {s: None if x is None else -x for s, x in raw.items()}
        cross = p3.cross_rank(raw)
        if part in INDUSTRY_PARTS:
            within = industry_rank(raw, industries)
            ranks[part] = {s: within[s] if within[s] is not None else cross[s] for s in raw}
        else:
            ranks[part] = cross
    out = {}
    for s in stocks:
        got = {p: ranks[p][s] for p in PARTS if ranks[p][s] is not None}
        if all(p in got for p in REQUIRED) and len(got) >= 4:
            out[s] = (mean(list(got.values())), got)
    return out


def month_rows(m, by_symbol, adj, raw, fundamentals, industry, day, *, missing_exits=None, splits=None,
               sessions=None, delisted=frozenset(), coverage=None):
    """Eligible stocks (all, for the universe average) and the ranked ones with their parts.

    sessions ({month: expected last session}) turns on the corrected price rule: the month-end price must be from
    that session, and a return needs next month's session price (or a verified delisting's last price), else None.
    coverage, if given, collects the symbols excluded as stale and those with unresolved returns."""
    stale, unresolved = [], []
    nxt = p3.next_month(m)
    eligible, gated = {}, {}
    for symbol, r in by_symbol.items():
        p, pr = adj.get(symbol, {}), raw.get(symbol, {})
        now, later = p.get(m), p.get(nxt)
        gate = now if sessions is None else pr.get(m)
        if not now or not gate or now[1] <= 0 or gate[1] < p3.MIN_PRICE or gate[2] < p3.MIN_DOLLARS:
            continue
        if now[0] < day[:8] + "20" if sessions is None else now[0] != day or gate[0] != day or sessions.get(m) != day:
            stale.append(symbol)
            continue
        if sessions is None:
            ret = (later[1] if later else now[1]) / now[1] - 1
        elif later and (later[0] == sessions.get(nxt) or symbol in delisted):
            ret = later[1] / now[1] - 1
        else:  # a data gap, halt or unverified delisting: unknown, not 0%
            ret = None
            unresolved.append(symbol)
        eligible[symbol] = ret
        if later is None and missing_exits is not None:
            missing_exits.add(symbol)
        v = fundamentals.get(r["cik"], {}).get(day)
        if not v or not (v["ni"] and v["ni"] > 0 and v["op"] and v["op"] > 0):
            continue
        raw_now = pr.get(m)
        shares, share_growth = v["shares"], v["share_growth"]
        if splits is not None:  # live correction: one split basis for price and share counts (split_basis.py)
            shares, share_growth = split_basis.corrected(v, splits.get(symbol), date.fromisoformat((raw_now or now)[0]))
        cap = raw_now[1] * shares if raw_now and shares else None
        a, b = p.get(prev_month(m, 1)), p.get(prev_month(m, 12))
        if sessions is not None:
            for key, mark in ((prev_month(m), a), (prev_month(m, 12), b)):
                if mark and mark[0] != sessions.get(key):
                    a = b = None
        # Earnings above half the market value (P/E under 2) is almost always a wrong share count or a
        # one-off gain, not a real bargain: treated as missing (data-quality rule added after the test).
        value = v["ni"] / cap if cap else None
        gated[symbol] = {"industry": industry[r["cik"]][1], "revenue_accessions": v.get("revenue_accessions", []), "ret": ret, "cap": cap, "parts": {
            "profitability": v["op_prof"], "growth": v["rev_growth"], "value": value if value is not None and value <= 0.5 else None,
            "trend": a[1] / b[1] - 1 if a and b and b[1] > 0 else None, "shares": share_growth}}
    if coverage is not None:
        coverage.update(stale=sorted(stale), unresolved=sorted(unresolved))
    return eligible, gated


def evaluate_month(eligible, gated):
    scored = score_v2(gated)
    if len(scored) < p3.MIN_STOCKS:
        return None
    # Unresolved returns (None) leave every average and correlation; ranks still use every qualifying stock.
    syms = [s for s in sorted(scored) if gated[s]["ret"] is not None]
    if len(syms) < p3.MIN_STOCKS:
        return None
    ret = [gated[s]["ret"] for s in syms]
    order = sorted(scored, key=lambda s: (-scored[s][0], s))
    k = max(1, len(order) // 10)
    # A wholly unresolved top group gives None; period() leaves that month out of the figure.
    held = lambda count: [gated[s]["ret"] for s in order[:count] if gated[s]["ret"] is not None]
    universe = mean([r for r in eligible.values() if r is not None])
    parts = {}
    for p in PARTS:
        pairs = [(scored[s][1][p], gated[s]["ret"]) for s in syms if p in scored[s][1]]
        parts[p] = spearman([a for a, _ in pairs], [b for _, b in pairs]) if len(pairs) >= p3.MIN_STOCKS else None
    return {"ranked": len(scored), "unresolved": len(scored) - len(syms), "eligible": len(eligible), "ic": spearman([scored[s][0] for s in syms], ret),
            "top10_vs_universe": mean(held(k)) - universe if held(k) else None,
            "top20_vs_universe": mean(held(20)) - universe if held(20) else None,
            "top20": mean(held(20)) if held(20) else None, "universe": universe, "parts": parts,
            "top20_symbols": order[:20]}


def period(results, first, last, spy):
    rows = [(m, r) for m, r in results.items() if first <= m <= last and r]
    get = lambda k: [r[k] for _, r in rows]
    comp = lambda xs: (lambda v: v - 1)(__import__("functools").reduce(lambda a, x: a * (1 + x), xs, 1.0))
    return {"months": len(rows), "avg_ranked": mean(get("ranked")) if rows else None, "avg_eligible": mean(get("eligible")) if rows else None,
            "ic": p3.stat(get("ic")), "top10_vs_universe": p3.stat(get("top10_vs_universe")),
            "top20_vs_universe": p3.stat(get("top20_vs_universe")),
            "top20_total": comp(get("top20")), "universe_total": comp(get("universe")),
            "spy_total": comp([spy[m] for m, _ in rows if spy.get(m) is not None]),
            "parts": {p: p3.stat([r["parts"][p] for _, r in rows if r["parts"][p] is not None]) for p in PARTS}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out")
    parser.add_argument("--legacy-exit-stress", action="store_true", help="print an audit-only JSON line; do not write a report")
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    if not args.legacy_exit_stress and not args.out:
        parser.error("--out is required unless --legacy-exit-stress is set")
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    os.makedirs(args.cache, exist_ok=True)
    if not args.legacy_exit_stress:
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

    p3.PRICE_START, p3.PRICE_END = "2015-11-01", (date.today() - timedelta(days=1)).isoformat()
    end_caps, blocked_caps = p3.price_caps(linked, rows)
    symbols = sorted({r["symbol"] for r in linked})
    p3.ADJUSTMENT = "all"
    adj, requests_adj = p3.load_prices(symbols + ["SPY"], alpaca, end_caps)
    p3.ADJUSTMENT = "raw"
    raw, requests_raw = p3.load_prices([s for s in symbols if s in adj], alpaca, end_caps)
    print(json.dumps({"stage": "prices", "adjusted": len(adj), "raw": len(raw), "requests": requests_adj + requests_raw}), flush=True)

    months = p3.month_list(FIRST, FWD_LAST)
    spy_months = adj.get("SPY", {})
    month_end_day = {m: spy_months[m][0] if m in spy_months else f"{m}-28" for m in months}
    spy = {m: spy_months[p3.next_month(m)][1] / spy_months[m][1] - 1 for m in months if m in spy_months and p3.next_month(m) in spy_months}
    priced = [r for r in linked if r["symbol"] in adj]
    jobs = [(r["cik"], [month_end_day[m] for m in months]) for r in priced]
    fundamentals = {}
    with Pool(args.workers, initializer=p3._init, initargs=(sub_path, facts_path)) as pool:
        for n, (cik, out) in enumerate(pool.imap_unordered(_company, jobs, chunksize=8), 1):
            if out:
                fundamentals[cik] = out
            if n % 1500 == 0:
                print(json.dumps({"progress": "fundamentals", "done": n, "of": len(jobs)}), flush=True)
    candidates = [r for r in priced if r["cik"] in fundamentals]
    by_symbol = {}
    for r in candidates:
        if r["symbol"] not in by_symbol or (r["last_report"] or "") > (by_symbol[r["symbol"]]["last_report"] or ""):
            by_symbol[r["symbol"]] = r

    results, missing, scenarios = {}, {}, {key: {} for key in STRESSES}
    for m in months:
        gaps = set() if args.legacy_exit_stress else None
        eligible, gated = month_rows(m, by_symbol, adj, raw, fundamentals, industry, month_end_day[m], missing_exits=gaps)
        results[m] = evaluate_month(eligible, gated)
        if gaps is not None:
            missing[m] = gaps
            if HOLD_FIRST <= m <= HOLD_LAST:
                for key, loss in STRESSES.items():
                    scenarios[key][m] = evaluate_month(*stress_rows(eligible, gated, gaps, loss))

    if args.legacy_exit_stress:
        print("PHASE4_STRESS_JSON " + json.dumps({
            "scope": SCOPE, **exposure(candidates, blocked_caps, adj, raw, missing),
            "baseline_legacy_zero_fallback_holdout": period(results, HOLD_FIRST, HOLD_LAST, spy),
            "scenarios": {k: {"assumed_missing_exit_return": STRESSES[k], "holdout": period(v, HOLD_FIRST, HOLD_LAST, spy)}
                          for k, v in scenarios.items()},
        }))
        return

    dev, hold, fwd = period(results, FIRST, DEV_LAST, spy), period(results, HOLD_FIRST, HOLD_LAST, spy), period(results, FWD_FIRST, FWD_LAST, spy)
    checks = {"holdout_ic_t_ge_2": bool(hold["ic"]["mean"] and hold["ic"]["mean"] > 0 and (hold["ic"]["t"] or 0) >= 2.0),
              "holdout_top10_beats_average": bool(hold["top10_vs_universe"]["mean"] and hold["top10_vs_universe"]["mean"] > 0),
              "forward_ic_positive": bool(fwd["ic"]["mean"] and fwd["ic"]["mean"] > 0),
              "forward_top10_beats_average": bool(fwd["top10_vs_universe"]["mean"] and fwd["top10_vs_universe"]["mean"] > 0)}
    verdict = "PASS" if all(checks.values()) else "FAIL"
    last = max(m for m, r in results.items() if r)
    report = {"preregistration": "docs/EWOM_V2_INVESTABLE_RANK_PREREGISTRATION.md", "verdict": verdict, "checks": checks,
              "development": dev, "holdout": hold, "forward": fwd,
              "monthly": [{"month": m, **{k: r[k] for k in ("ranked", "eligible", "ic", "top10_vs_universe", "top20_vs_universe")}} for m, r in sorted(results.items()) if r],
              "latest_top20": {"month": last, "symbols": results[last]["top20_symbols"]},
              "coverage": {**coverage, "linked": len(linked), "priced": len(priced), "with_fundamentals": len(fundamentals)},
              "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase4-test.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("SUMMARY_JSON " + json.dumps({k: report[k] for k in ("verdict", "checks", "development", "holdout", "forward", "latest_top20", "coverage", "minutes")}))


if __name__ == "__main__":
    main()
