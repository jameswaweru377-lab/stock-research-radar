"""Phase 3, steps 2-3: full-market, point-in-time, industry-relative test of the EWOM signals.

Pre-registered in docs/EWOM_FULL_MARKET_TEST_PREREGISTRATION.md. Runs online (GitHub workflow) or locally.
Env: SEC_USER_AGENT ("Name real-email"), ALPACA_API_KEY, ALPACA_API_SECRET.
Downloads SEC bulk submissions + companyfacts (about 3 GB together) and French's industry files into --cache,
prices from Alpaca, and writes phase3-test.json to --out. Credentials are never printed or saved.
"""
import argparse
from bisect import bisect_right
from datetime import date, timedelta
import json
from multiprocessing import Pool
import os
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from zipfile import ZipFile

from .ewom import mean, mean_and_se, ridge, spearman
from .historical_sec import read_submission
from .historical_sec_facts import read_company_facts
from .industry import industry_of, industry_rank, momentum_12_1, parse_monthly_returns, parse_sic_definitions, read_zip_member
from .phase3_universe import SUBMISSIONS_URL, alpaca_assets, download, match_assets, read_companies
from .point_in_time import STALE_DAYS, Panel, fact_rows, filings_from_submissions

FACTS_URL = "https://www.sec.gov/Archives/edgar/daily-index/xbrl/companyfacts.zip"
FRENCH = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/"
SIGNS = {"gross_profitability": 1, "operating_profitability": 1, "accruals": -1, "asset_growth": -1,
         "share_growth": -1, "interest_burden": -1, "industry_momentum": 1}
REPORTED_ONLY = ("leverage",)
FIRST, DEV_LAST, HOLD_FIRST, LAST = "2016-12", "2021-11", "2021-12", "2025-11"
PRICE_START, PRICE_END = "2016-01-01", "2025-12-31"
MIN_PRICE, MIN_DOLLARS, MIN_SIGNALS, MIN_STOCKS = 5.0, 5_000_000.0, 3, 30
RECENT_DAYS = 800  # facts whose period ended earlier cannot affect any feature (speed only)
ADJUSTMENT = "all"  # prices adjusted for splits and dividends; "raw" for market value


# ---------------------------------------------------------------- fundamentals (one company)
class _Known(Panel):
    """Panel whose `known` is supplied from outside, so it can be built incrementally."""
    def known(self, asof):
        return self._known


def feature_snapshots(rows):
    """[(usable_date, assets_period_end, features)] at each date a new filing becomes usable."""
    panel = _Known(rows)
    snaps, latest, i = [], {}, 0
    dates = sorted({r["usable_from"] for r in panel.rows})
    for day in dates:
        while i < len(panel.rows) and panel.rows[i]["usable_from"] <= day:
            r = panel.rows[i]
            latest[(r["concept"], r["start"], r["end"])] = r
            i += 1
        cutoff = day - timedelta(days=RECENT_DAYS)
        panel._known = {k: v for k, v in latest.items() if k[2] >= cutoff}
        assets = panel.instant(panel._known, "Assets")
        if assets is None:
            continue
        feats = panel.features(day)
        feats.pop("asof", None)
        snaps.append((day, assets[1], feats))
    return snaps


def features_at(snaps, day):
    """Newest snapshot usable on `day`, unless its balance sheet is older than STALE_DAYS."""
    i = bisect_right([s[0] for s in snaps], day)
    if not i:
        return None
    _, a_end, feats = snaps[i - 1]
    return feats if (day - a_end).days <= STALE_DAYS else None


_ZIPS = {}


def _init(sub_path, facts_path):
    _ZIPS["sub"], _ZIPS["facts"] = ZipFile(sub_path), ZipFile(facts_path)


def _company(args):
    cik, month_ends = args
    try:
        filings = filings_from_submissions(cik, read_submission(cik, _ZIPS["sub"]), _ZIPS["sub"])
        snaps = feature_snapshots(list(fact_rows(cik, read_company_facts(_ZIPS["facts"], cik), filings)))
    except Exception:  # missing or malformed filer data: the company is simply not scored
        return cik, None
    out = {}
    for m in month_ends:
        f = features_at(snaps, date.fromisoformat(m))
        if f and any(v is not None for v in f.values()):
            out[m] = f
    return cik, out


# ---------------------------------------------------------------- prices
def month_key(day):
    return day[:7]


def summarise_bars(bars, end_cap=None):
    """Daily bars -> {yyyy-mm: (last_date, close, avg dollar volume of last 20 bars)}."""
    out, window = {}, []
    for b in bars:
        d = b["t"][:10]
        if end_cap and d > end_cap:
            break
        window.append(b["c"] * b["v"])
        if len(window) > 20:
            window.pop(0)
        out[month_key(d)] = (d, b["c"], sum(window) / len(window) if len(window) >= 15 else 0.0)
    return out


def get_json(url, headers, tries=6):
    for attempt in range(tries):
        try:
            with urlopen(Request(url, headers=headers), timeout=60) as response:
                return json.loads(response.read())
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504):
                raise
        except OSError:
            pass
        time.sleep(2 * (attempt + 1))
    raise RuntimeError("gave up after retries")


SYMBOL = re.compile(r"^[A-Z]{1,5}(\.[A-Z]{1,2})?$")


def fetch_bars(batch, headers, counter):
    """All daily bars for a batch; a batch Alpaca rejects (HTTP 400) is split to drop the bad symbol(s)."""
    rows, token = {}, None
    try:
        while True:
            query = {"symbols": ",".join(batch), "timeframe": "1Day", "feed": "sip", "adjustment": ADJUSTMENT,
                     "start": PRICE_START, "end": PRICE_END, "limit": 10000, "sort": "asc"}
            if token:
                query["page_token"] = token
            time.sleep(0.31)
            counter["requests"] += 1
            data = get_json("https://data.alpaca.markets/v2/stocks/bars?" + urlencode(query), headers)
            for s, bars in (data.get("bars") or {}).items():
                rows.setdefault(s, []).extend(bars)
            token = data.get("next_page_token")
            if not token:
                return rows
    except HTTPError as error:
        if error.code != 400:
            raise
        if len(batch) == 1:
            counter["rejected"].append(batch[0])
            return {}
        half = len(batch) // 2
        return {**fetch_bars(batch[:half], headers, counter), **fetch_bars(batch[half:], headers, counter)}


def load_prices(symbols, headers, end_caps):
    """{symbol: month summary}. Bars with splits and dividends adjusted (adjustment=all)."""
    out, counter = {}, {"requests": 0, "rejected": []}
    symbols = [s for s in symbols if SYMBOL.fullmatch(s)]
    for i in range(0, len(symbols), 100):
        rows = fetch_bars(symbols[i:i + 100], headers, counter)
        for s, bars in rows.items():
            out[s] = summarise_bars(bars, end_caps.get(s))
        if i % 2000 == 0:
            print(json.dumps({"progress": "prices", "done": min(i + 100, len(symbols)), "of": len(symbols), "requests": counter["requests"]}), flush=True)
    if counter["rejected"]:
        print(json.dumps({"rejected_symbols": counter["rejected"][:50], "count": len(counter["rejected"])}), flush=True)
    return out, counter["requests"]


# ---------------------------------------------------------------- evaluation
def month_list(first, last):
    y, m = map(int, first.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def next_month(key):
    y, m = map(int, key.split("-"))
    return f"{y + (m == 12):04d}-{1 if m == 12 else m + 1:02d}"


def cross_rank(values):
    """Rank across all stocks (0..1, ties averaged); None stays None."""
    known = sorted((v, k) for k, v in values.items() if v is not None)
    out = {k: None for k in values}
    n = len(known)
    i = 0
    while i < n:
        j = i
        while j + 1 < n and known[j + 1][0] == known[i][0]:
            j += 1
        for k in range(i, j + 1):
            out[known[k][1]] = (i + j) / 2 / (n - 1) if n > 1 else 0.5
        i = j + 1
    return out


def score_month(stocks, momentum):
    """stocks: {symbol: {"industry", "features", "ret"}} -> {symbol: (score, signed ranks, leverage rank, ret)}."""
    industries = {s: v["industry"] for s, v in stocks.items()}
    ranked = {}
    for name in [*[k for k in SIGNS if k != "industry_momentum"], *REPORTED_ONLY]:
        ranked[name] = industry_rank({s: v["features"].get(name) for s, v in stocks.items()}, industries)
    ranked["industry_momentum"] = cross_rank({s: momentum.get(v["industry"]) for s, v in stocks.items()})
    out = {}
    for s, v in stocks.items():
        signed = {k: (ranked[k][s] if sign > 0 else 1 - ranked[k][s]) for k, sign in SIGNS.items() if ranked[k][s] is not None}
        if len(signed) >= MIN_SIGNALS:
            out[s] = (mean(list(signed.values())), signed, ranked["leverage"][s], v["ret"])
    return out


def evaluate(months, scored):
    """scored: {month: {symbol: (score, signed, leverage, ret)}} -> IC series, decile spreads, per-signal ICs."""
    res = {"months": [], "ic": [], "spread": [], "signals": {k: [] for k in [*SIGNS, *REPORTED_ONLY]}, "n": []}
    for m in months:
        rows = scored.get(m) or {}
        if len(rows) < MIN_STOCKS:
            continue
        syms = sorted(rows)
        score, ret = [rows[s][0] for s in syms], [rows[s][3] for s in syms]
        ic = spearman(score, ret)
        order = sorted(syms, key=lambda s: rows[s][0])
        k = max(1, len(order) // 10)
        res["months"].append(m)
        res["n"].append(len(syms))
        res["ic"].append(ic)
        res["spread"].append(mean([rows[s][3] for s in order[-k:]]) - mean([rows[s][3] for s in order[:k]]))
        for name in SIGNS:
            pairs = [(rows[s][1][name], rows[s][3]) for s in syms if name in rows[s][1]]
            res["signals"][name].append(spearman([a for a, _ in pairs], [b for _, b in pairs]) if len(pairs) >= MIN_STOCKS else None)
        pairs = [(rows[s][2], rows[s][3]) for s in syms if rows[s][2] is not None]
        res["signals"]["leverage"].append(spearman([a for a, _ in pairs], [b for _, b in pairs]) if len(pairs) >= MIN_STOCKS else None)
    return res


def stat(series):
    xs = [x for x in series if x is not None]
    r = mean_and_se(xs)
    if r is None:
        return {"n": len(xs), "mean": None, "t": None}
    m, se = r
    return {"n": len(xs), "mean": m, "t": m / se if se else None, "positive_share": sum(x > 0 for x in xs) / len(xs)}


def summary(res, start, end):
    idx = [i for i, m in enumerate(res["months"]) if start <= m <= end]
    pick = lambda xs: [xs[i] for i in idx]
    return {"months": len(idx), "avg_stocks": mean(pick(res["n"])) if idx else None, "ic": stat(pick(res["ic"])),
            "top_minus_bottom_decile": stat(pick(res["spread"])),
            "signals": {k: stat(pick(v)) for k, v in res["signals"].items()}}


def ridge_check(months, scored):
    """Secondary: weights fitted on development months only, scored on holdout months."""
    names = list(SIGNS)
    rows, target = [], []
    for m in months:
        if not (FIRST <= m <= DEV_LAST) or len(scored.get(m) or {}) < MIN_STOCKS:
            continue
        data = scored[m]
        ranks = cross_rank({s: v[3] for s, v in data.items()})
        for s, v in data.items():
            rows.append([v[1].get(n, 0.5) for n in names])
            target.append(ranks[s])
    if len(rows) < 1000:
        return None
    weights = ridge(rows, target, alpha=0.1)
    ics = []
    for m in months:
        if not (HOLD_FIRST <= m <= LAST) or len(scored.get(m) or {}) < MIN_STOCKS:
            continue
        data = scored[m]
        syms = sorted(data)
        fitted = [sum(w * data[s][1].get(n, 0.5) for w, n in zip(weights, names)) for s in syms]
        ics.append(spearman(fitted, [data[s][3] for s in syms]))
    return {"weights": dict(zip(names, weights)), "holdout_ic": stat(ics)}


# ---------------------------------------------------------------- main
def fetch_file(url, path, headers):
    if not os.path.exists(path):
        with urlopen(Request(url, headers=headers), timeout=300) as response, open(path + ".part", "wb") as handle:
            while chunk := response.read(1 << 20):
                handle.write(chunk)
        os.replace(path + ".part", path)
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--workers", type=int, default=os.cpu_count() or 2)
    args = parser.parse_args()
    agent = os.environ.get("SEC_USER_AGENT", "")
    key, secret = os.environ.get("ALPACA_API_KEY", ""), os.environ.get("ALPACA_API_SECRET", "")
    if "@" not in agent or not key or not secret:
        parser.error("Set SEC_USER_AGENT, ALPACA_API_KEY and ALPACA_API_SECRET first")
    os.makedirs(args.cache, exist_ok=True)
    os.makedirs(args.out, exist_ok=True)
    started = time.time()
    alpaca = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret}
    sec = {"User-Agent": agent}

    # 1. Universe (Phase 3 step 1) and industries (Phase 2).
    sub_path = download(SUBMISSIONS_URL, os.path.join(args.cache, "submissions.zip"), agent)
    facts_path = fetch_file(FACTS_URL, os.path.join(args.cache, "companyfacts.zip"), sec)
    sic_zip = fetch_file(FRENCH + "Siccodes49.zip", os.path.join(args.cache, "Siccodes49.zip"), {"User-Agent": "Mozilla/5.0"})
    ret_zip = fetch_file(FRENCH + "49_Industry_Portfolios_CSV.zip", os.path.join(args.cache, "49_Industry_Portfolios_CSV.zip"), {"User-Agent": "Mozilla/5.0"})
    table = parse_sic_definitions(read_zip_member(sic_zip, (".txt",)))
    names, french = parse_monthly_returns(read_zip_member(ret_zip, (".csv",)))
    rows, coverage = match_assets(read_companies(sub_path), alpaca_assets(alpaca))
    linked = [r for r in rows if r["symbol"]]
    industry = {r["cik"]: industry_of(r["sic"], table) for r in linked}
    linked = [r for r in linked if industry[r["cik"]]]
    print(json.dumps({"stage": "universe", **coverage, "linked_with_industry": len(linked)}), flush=True)

    # 2. Prices for every linked symbol (delisted ones capped one year after their last SEC report).
    end_caps = {}
    for r in linked:
        if r["status"] == "inactive" and r["last_report"]:
            end_caps[r["symbol"]] = (date.fromisoformat(r["last_report"]) + timedelta(days=365)).isoformat()
    symbols = sorted({r["symbol"] for r in linked})
    prices, requests = load_prices(symbols, alpaca, end_caps)
    print(json.dumps({"stage": "prices", "symbols": len(symbols), "with_bars": len(prices), "requests": requests}), flush=True)

    # 3. Point-in-time fundamentals at each month-end (only companies with prices).
    months = month_list(FIRST, LAST)
    month_end_day = {}
    for m in months:  # the actual last trading day of the month, from any priced symbol
        days = [p[m][0] for p in list(prices.values())[:400] if m in p]
        month_end_day[m] = max(days) if days else f"{m}-28"
    priced = [r for r in linked if r["symbol"] in prices]
    jobs = [(r["cik"], [month_end_day[m] for m in months]) for r in priced]
    fundamentals = {}
    with Pool(args.workers, initializer=_init, initargs=(sub_path, facts_path)) as pool:
        for n, (cik, out) in enumerate(pool.imap_unordered(_company, jobs, chunksize=8), 1):
            if out:
                fundamentals[cik] = out
            if n % 1000 == 0:
                print(json.dumps({"progress": "fundamentals", "done": n, "of": len(jobs)}), flush=True)
    print(json.dumps({"stage": "fundamentals", "companies": len(jobs), "with_features": len(fundamentals)}), flush=True)

    # 4. Score every eligible stock each month and measure next-month returns.
    scored, by_symbol = {}, {}
    for r in priced:  # one company per symbol: keep the one with the most recent report
        if r["cik"] in fundamentals and (r["symbol"] not in by_symbol or (r["last_report"] or "") > (by_symbol[r["symbol"]]["last_report"] or "")):
            by_symbol[r["symbol"]] = r
    for m in months:
        nxt, day = next_month(m), month_end_day[m]
        momentum = momentum_12_1(names, french, date.fromisoformat(day))
        stocks = {}
        for symbol, r in by_symbol.items():
            p = prices[symbol]
            now, later = p.get(m), p.get(nxt)
            feats = fundamentals[r["cik"]].get(day)
            if not now or not feats or now[0] < day[:8] + "20" or now[1] < MIN_PRICE or now[2] < MIN_DOLLARS:
                continue
            exit_price = later[1] if later else now[1]  # trading stopped: last close (stated limit)
            stocks[symbol] = {"industry": industry[r["cik"]][1], "features": feats, "ret": exit_price / now[1] - 1}
        scored[m] = score_month(stocks, momentum)

    res = evaluate(months, scored)
    dev, hold = summary(res, FIRST, DEV_LAST), summary(res, HOLD_FIRST, LAST)
    primary = hold["ic"]
    verdict = "PASS" if primary["mean"] is not None and primary["mean"] > 0 and (primary["t"] or 0) >= 2.0 else "FAIL"
    report = {"preregistration": "docs/EWOM_FULL_MARKET_TEST_PREREGISTRATION.md", "verdict": verdict,
              "primary_holdout_ic": primary, "development": dev, "holdout": hold, "ridge": ridge_check(months, scored),
              "coverage": {**coverage, "linked_with_industry": len(linked), "priced": len(priced),
                           "with_features": len(fundamentals), "price_requests": requests},
              "monthly": [{"month": m, "stocks": n, "ic": ic, "spread": sp} for m, n, ic, sp in zip(res["months"], res["n"], res["ic"], res["spread"])],
              "minutes": round((time.time() - started) / 60, 1)}
    with open(os.path.join(args.out, "phase3-test.json"), "w") as handle:
        json.dump(report, handle, indent=1)
    print("VERDICT " + verdict + json.dumps({"holdout_ic": primary, "holdout_spread": hold["top_minus_bottom_decile"]}))
    print("SUMMARY_JSON " + json.dumps({k: report[k] for k in ("verdict", "primary_holdout_ic", "development", "holdout", "ridge", "coverage", "minutes")}))


if __name__ == "__main__":
    main()
