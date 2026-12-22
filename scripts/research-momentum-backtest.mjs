// Momentum leaders backtest, 2022–2025. Pre-registered in docs/MOMENTUM_LEADERS_BACKTEST_PREREGISTRATION.md.
// Uses the live rules unchanged (src/lib/market/momentum-leaders.ts, src/lib/market/sec-quality.ts).
//
//   node --experimental-strip-types scripts/research-momentum-backtest.mjs --self-test
//   ALPACA_API_KEY=… ALPACA_API_SECRET=… RADAR_ASOF_FILE="…" node --experimental-strip-types scripts/research-momentum-backtest.mjs [outDir]
//
// Prints a summary and writes <outDir>/momentum-backtest.json. No secrets are printed.
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import {momentumMetrics,passesMomentum as livePasses,momentumRules,scoreLeaders,jumpShare as liveJumpShare} from "../src/lib/market/momentum-leaders.ts";
// The tests compare minimum gains from 15% up, so the gate here starts at 15% (the live rule is now 40%).
const passesMomentum = (m, price, quality) => livePasses(m, price, quality, {...momentumRules, minR12_1: 0.15});
import {exitReturn,issuerAt,qualityAt} from "./radar-asof.mjs";

const THRESHOLD_MODE = process.argv.includes("--thresholds"), COST_MODE = process.argv.includes("--costs") || process.argv.includes("--regime"), REGIME_MODE = process.argv.includes("--regime"), HUNTER_MODE = process.argv.includes("--hunter"), EXTENDED = THRESHOLD_MODE || COST_MODE || HUNTER_MODE;
// --thresholds: pre-registered comparison of minimum 12-month gains (docs/MOMENTUM_MIN_GAIN_PREREGISTRATION.md),
// adding the forward months Dec 2025 - Oct 2026 that no momentum test has used.
// Forward months grow with every scheduled run: the last month-end whose next month is complete (docs/CONTINUOUS_RESEARCH.md).
const LAST_COMPLETE = (d => (d.setUTCDate(0), d.toISOString().slice(0, 7)))(new Date());
const prevMonth = k => { const i = +k.slice(0, 4) * 12 + +k.slice(5, 7) - 2; return `${Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}`; };
const START = "2020-11-01", END = EXTENDED ? new Date(Date.now() - 86400000).toISOString().slice(0, 10) : "2025-12-31", FIRST_REBALANCE = "2021-12", LAST_REBALANCE = EXTENDED ? prevMonth(LAST_COMPLETE) : "2025-11";
export const THRESHOLDS = [0.15, 0.25, 0.30, 0.40], TEST_LAST = "2025-11", FORWARD_FIRST = "2025-12";
const TOP = 20, JUMP_SHARE = 0.4, DRAWS = 20000, BLOCK = 3, SEED = 10122026, MIN_PRICE = 5, MIN_DOLLARS = 10_000_000;
const SYMBOL = /^[A-Z]{1,5}(\.[A-Z])?$/;
const NOT_COMMON = /\b(warrants?|rights?|units?|notes?|preferred|debentures?|acquisition corp)\b/i;
const FUND = /\b(ETF|ETN|ETP|fund|index|proshares|ishares|spdr|direxion|vanguard|wisdomtree|vaneck|invesco qqq|global x|leveraged|inverse|2x|3x|bull|bear)\b/i;
const EXCHANGES = new Set(["NYSE", "NASDAQ", "AMEX", "ARCA", "BATS"]);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Moving-block bootstrap of the mean of a monthly series. */
export function bootstrapMean(xs, draws = DRAWS, block = BLOCK, seed = SEED) {
  if (xs.length < block || !xs.every(Number.isFinite)) throw Error("Incomplete sample for block bootstrap");
  const n = xs.length, random = rng(seed), dist = new Float64Array(draws);
  for (let d = 0; d < draws; d++) { let s = 0, k = 0; while (k < n) { const i = Math.floor(random() * (n - block + 1)); for (let j = 0; j < block && k < n; j++, k++) s += xs[i + j]; } dist[d] = s / n; }
  dist.sort(); const q = p => dist[Math.min(draws - 1, Math.max(0, Math.floor((draws - 1) * p)))];
  return {mean: mean(xs), low: q(0.025), high: q(0.975)};
}
/** Share of the 12-month log gain made by the single best day. */
export function jumpShare(closes) {
  const c = closes.slice(-253); if (c.length < 200) return null;
  const total = Math.log(c.at(-1) / c[0]); if (!(total > 0)) return null;
  let best = 0; for (let i = 1; i < c.length; i++) best = Math.max(best, Math.log(c[i] / c[i - 1]));
  return best / total;
}
export function monthEnds(dates) { const out = []; for (let i = 0; i < dates.length; i++) if (i === dates.length - 1 || dates[i + 1].slice(0, 7) !== dates[i].slice(0, 7)) out.push(i); return out; }
function maxDrawdown(rets) { let v = 1, peak = 1, dd = 0; for (const r of rets) { v *= 1 + r; peak = Math.max(peak, v); dd = Math.min(dd, v / peak - 1); } return dd; }

// ---------------- data ----------------
async function getJson(url, headers, tries = 6) {
  for (let a = 0; a < tries; a++) {
    const r = await fetch(url, {headers, redirect: "manual", signal: AbortSignal.timeout(60000)}).catch(() => null);
    if (r?.ok) return r.json();
    const status = r?.status ?? 0; await r?.body?.cancel().catch(() => {});
    if (status && status !== 429 && status < 500) { if (status === 404) return null; throw Error("HTTP " + status + " " + new URL(url).pathname); }
    await sleep(2000 * (a + 1));
  }
  throw Error("Gave up " + new URL(url).pathname);
}
async function loadBars(symbols, headers, onBatch) {
  let requests = 0;
  for (let i = 0; i < symbols.length; i += 100) {
    const batch = symbols.slice(i, i + 100), out = new Map(), seen = new Set(); let token = null;
    do {
      const url = "https://data.alpaca.markets/v2/stocks/bars?" + new URLSearchParams({symbols: batch.join(","), timeframe: "1Day", feed: "sip", adjustment: "split", sort: "asc", limit: "10000", start: START, end: END, ...(token ? {page_token: token} : {})});
      await sleep(310); requests++;
      const data = await getJson(url, headers);
      for (const [s, rows] of Object.entries(data?.bars ?? {})) { const l = out.get(s) ?? []; for (const b of rows) l.push(b); out.set(s, l); }
      token = data?.next_page_token ?? null;
      if (token && (seen.has(token) || seen.size >= 100)) throw Error("Incomplete historical pagination");
      if (token) seen.add(token);
    } while (token);
    onBatch(out);
    if (i % 2000 === 0) console.error(JSON.stringify({progress: "bars", done: Math.min(i + 100, symbols.length), total: symbols.length, requests}));
  }
  return requests;
}
// ---------------- backtest ----------------
export function runBacktest({dates, series, spy, quality, evidence}) {
  const ends = monthEnds(dates).filter(i => dates[i].slice(0, 7) >= FIRST_REBALANCE && dates[i].slice(0, 7) <= LAST_REBALANCE);
  const allEnds = monthEnds(dates);
  const names = ["top20", "allLeaders", "top20NoProfit", "top20NoJumps", "universe", "spy"], months = [];
  for (const i of ends) {
    const next = allEnds.find(j => j > i); if (next === undefined) continue;
    const coverage = {unpriced:0, insufficientTurnover:0, insufficientTrend:0};
    const date = dates[i], q = quality ? quality(date) : null, eligible = [], forward = new Map();
    for (const [symbol, s] of series) {
      const issuer=evidence?issuerAt(evidence.listings,symbol,date):null;
      const c=s.c[i],raw=evidence?evidence.rawClose?.[issuer?.securityId]?.[date]:c;
      if (evidence && !issuer) continue;
      if (!Number.isFinite(c) || c <= 0) { coverage.unpriced++; continue; }
      if (!Number.isFinite(raw) || raw <= 0) throw Error("Missing raw price for "+symbol+" on "+date);
      if (raw < MIN_PRICE) continue;
      const turnover = averageTurnover(s, i, dates, issuer?.from);
      if (turnover === null) { coverage.insufficientTurnover++; continue; }
      if (turnover < MIN_DOLLARS) continue;
      const terminal=evidence?.terminal?.[issuer?.securityId];
      const payout=terminal?.source&&terminal.basis==="split"&&terminal.session>date&&terminal.session<=dates[next]&&terminal.session===issuer?.through?terminal.proceeds:null;
      const end=issuer&&issuer.through<dates[next]?null:s.c[next];
      forward.set(symbol,exitReturn(c,end,payout));
      const bars = []; for (let k = Math.max(0, i - 300); k <= i; k++) if ((!issuer || dates[k] >= issuer.from) && Number.isFinite(s.c[k]) && s.c[k] > 0) bars.push({t: dates[k], o: s.c[k], h: s.h[k], l: s.l[k], c: s.c[k], v: s.v[k]});
      const m = bars.at(-253)?.t===dates[i-252]?momentumMetrics(bars):null; if (!m) { coverage.insufficientTrend++; eligible.push({symbol, m: null}); continue; }
      eligible.push({symbol, m, jump: jumpShare(bars.map(b => b.c)), quality: q?.[symbol] ?? {profitable: null, netIncomeTtm: null, revenueGrowth: null, asOf: null}});
    }
    const ranked = list => scoreLeaders(list).sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const withM = eligible.filter(e => e.m), pass = withM.filter(e => passesMomentum(e.m, 1e9, e.quality)), passNoProfit = withM.filter(e => passesMomentum(e.m, 1e9, {profitable: null}));
    const top20 = ranked(pass).slice(0, TOP), top20NoProfit = ranked(passNoProfit).slice(0, TOP), top20NoJumps = ranked(pass.filter(e => !(e.jump > JUMP_SHARE))).slice(0, TOP);
    const avg = list => list.length&&list.every(e=>Number.isFinite(forward.get(e.symbol))) ? mean(list.map(e => forward.get(e.symbol))) : null;
    const spyRet=exitReturn(spy[i],spy[next]);
    let sma = 0, smaN = 0; for (let k = i; k > i - 200 && k >= 0; k--) if (spy[k] > 0) { sma += spy[k]; smaN++; }
    const marketUp = smaN >= 190 ? spy[i] > sma / smaN : null;  // S&P 500 (SPY) above its 200-day average at this month-end
    let costData = null;
    if (COST_MODE) {  // live rule: 40% minimum; returns and dollar volume for every priced stock
      const live = ranked(pass.filter(e => e.m.r12_1 >= 0.40)).map(e => e.symbol), ret = {}, dv = {};
      for (const [symbol, s] of series) { const c = s.c[i]; if (!(c > 0)) continue; ret[symbol]=forward.get(symbol)??null;
        const issuer = evidence ? issuerAt(evidence.listings, symbol, date) : null;
        dv[symbol] = evidence && !issuer ? null : averageTurnover(s, i, dates, issuer?.from);
      }
      costData = {order: live, ret, dv};
    }
    const byThreshold = {};
    for (const t of THRESHOLDS) { const p = pass.filter(e => e.m.r12_1 >= t); byThreshold[t] = {n: p.length, top20: avg(ranked(p).slice(0, TOP)), all: avg(p)}; }
    months.push({date, coverage, costData, marketUp, byThreshold, eligible: eligible.length, passed: pass.length, profitKnown: pass.filter(e => e.quality.profitable !== null).length,
      top20: avg(top20), allLeaders: avg(pass), top20NoProfit: avg(top20NoProfit), top20NoJumps: avg(top20NoJumps), universe: avg(eligible), spy: spyRet,
      holdings: top20.map(e => e.symbol)});
  }
  const usable = months.filter(m => names.every(k => m[k] !== null));
  if(evidence&&(!usable.length||usable.length!==months.length)){
    const gaps=months.filter(m=>m.universe===null||m.spy===null).map(m=>m.date);
    throw Error("No report. Incomplete ranks, exits or benchmark. Unmatched months "+gaps.join(", "));
  }
  const series_ = k => usable.map(m => m[k]);
  const excess = k => usable.map(m => m[k] - m.universe);
  const summary = {};
  for (const k of names) {
    const r = series_(k);
    summary[k] = {meanMonthly: mean(r), compounded: r.reduce((v, x) => v * (1 + x), 1) - 1, maxDrawdown: maxDrawdown(r), worstMonth: Math.min(...r)};
    if (k !== "universe") { const e = excess(k); summary[k].vsUniverse = bootstrapMean(e); summary[k].hitRate = e.filter(x => x > 0).length / e.length; summary[k].vsSpy = mean(r.map((x, i) => x - usable[i].spy)); }
  }
  const byYear = {};
  for (const m of usable) { const y = m.date.slice(0, 4); (byYear[y] ??= {months: 0, top20: [], universe: [], spy: []}); byYear[y].months++; byYear[y].top20.push(m.top20); byYear[y].universe.push(m.universe); byYear[y].spy.push(m.spy); }
  for (const y of Object.keys(byYear)) { const b = byYear[y], c = a => a.reduce((v, x) => v * (1 + x), 1) - 1; byYear[y] = {months: b.months, top20: c(b.top20), universe: c(b.universe), spy: c(b.spy)}; }
  const primary = summary.top20.vsUniverse;
  return {months: usable.length, verdict: primary.low > 0 ? "PASS" : "FAIL", primary, summary, byYear, monthly: usable};
}

// ---------------- trading costs (docs/TRADING_COSTS_TEST_PREREGISTRATION.md; same rules as quant/costs.py) ----------------
function averageTurnover(series, i, dates, listedFrom) {
  let dollars = 0, n = 0;
  for (let k = i; k > i - 20 && k >= 0; k--) {
    if (listedFrom && dates[k] < listedFrom) break;
    const close = series.c[k], volume = series.v[k];
    if (!(close > 0 && volume > 0 && Number.isFinite(close * volume))) continue;
    dollars += close * volume;
    n++;
  }
  return n >= 15 && Number.isFinite(dollars) ? dollars / n : null;
}
export function oneWayCost(dv) {
  if (!Number.isFinite(dv) || dv <= 0) throw Error("Missing or invalid turnover for trading costs");
  return (dv >= 100e6 ? 0.0005 : dv >= 20e6 ? 0.0015 : dv >= 5e6 ? 0.0030 : 0.0060) + 0.0010;
}
const isRebalance = (month, variant) => variant !== "quarterly" || ["03", "06", "09", "12"].includes(month.slice(5, 7));
export function simulateCosts(monthly, variant) {
  let held = []; const out = [];
  for (const mo of monthly) {
    const d = mo.costData, month = mo.date.slice(0, 7);
    if (!d || !Array.isArray(d.order) || d.order.length < TOP || new Set(d.order).size !== d.order.length)
      throw Error("Incomplete or duplicate selection for "+month);
    if (out.length && prevMonth(month) !== out.at(-1).month) throw Error("Missing or duplicate month at "+month);
    if (!Number.isFinite(mo.spy)) throw Error("Missing benchmark for "+month);
    const alive = held;
    let next;
    if (!alive.length || variant === "monthly" || (variant === "quarterly" && isRebalance(month, variant))) next = d.order.slice(0, TOP);
    else if (variant === "quarterly") next = [...alive];
    else { next = alive.filter(s => d.order.slice(0, 40).includes(s)); for (const s of d.order) { if (next.length >= TOP) break; if (!next.includes(s)) next.push(s); } }
    for (const s of d.order) { if (next.length >= TOP) break; if (!next.includes(s)) next.push(s); }
    const w = 1 / next.length, sells = held.filter(s => !next.includes(s)), buys = next.filter(s => !held.includes(s));
    const cost = [...sells, ...buys].reduce((a, s) => a + w * oneWayCost(d.dv[s]), 0);
    if(!next.length||next.some(s=>!Number.isFinite(d.ret[s])))throw Error("Unresolved holding");
    const gross = next.reduce((a, s) => a + d.ret[s], 0) / next.length;
    out.push({month, gross, cost, net: (1 + gross) * (1 - cost) - 1, swaps: buys.length, spy: mo.spy, holdings: next});
    held = next;
  }
  return out;
}
/** Market switch (docs/MOMENTUM_MARKET_SWITCH_PREREGISTRATION.md): buffer portfolio while SPY > 200-day average;
 * otherwise hold SPY ("spy") or cash ("cash"). Every switch pays costs. */
export function simulateSwitch(monthly, mode) {
  const base = simulateCosts(monthly, "buffer"), byMonth = new Map(base.map(r => [r.month, r]));
  let state = "momentum", out = [], held = [];
  for (const mo of monthly) {
    const month = mo.date.slice(0, 7), r = byMonth.get(month); if (!r) throw Error("Missing month "+month);
    if (mode !== "always" && typeof mo.marketUp !== "boolean") throw Error("Missing market regime for "+month);
    const on = mo.marketUp === true;
    if (mode === "always" || on) {
      let cost = r.cost;
      if (state !== "momentum") cost = (state === "spy" ? 0.001 : 0) + r.holdings.reduce((a, s) => a + oneWayCost(mo.costData.dv[s]) / r.holdings.length, 0);
      out.push({month, net: (1 + r.gross) * (1 - cost) - 1, spy: mo.spy, on: true}); state = "momentum"; held = r.holdings;
    } else {
      let cost = 0;
      if (state === "momentum" && held.length) cost = held.reduce((a, s) => a + oneWayCost(mo.costData.dv[s]) / held.length, 0) + (mode === "spy" ? 0.001 : 0);
      const gross = mode === "spy" ? mo.spy : 0;
      out.push({month, net: (1 + gross) * (1 - cost) - 1, spy: mo.spy, on: false}); state = mode; held = [];
    }
  }
  return out;
}
export function switchReport(monthly) {
  const periods = {test: ["2021-12", "2025-11"], forward: ["2025-12", LAST_REBALANCE]}, modes = ["always", "spy", "cash"], summary = {};
  const c = xs => xs.reduce((v, x) => v * (1 + x), 1) - 1;
  for (const m of modes) {
    const sim = simulateSwitch(monthly, m); summary[m] = {};
    for (const [name, [a, b]] of Object.entries(periods)) {
      const rows = sim.filter(r => r.month >= a && r.month <= b); if (!rows.length) { summary[m][name] = null; continue; }
      const net = rows.map(r => r.net), spy = rows.map((r, i) => i ? r.spy : (1 + r.spy) * 0.999 - 1);
      summary[m][name] = {months: rows.length, monthsInMomentum: rows.filter(r => r.on).length, net_per_month: mean(net), net_total: c(net), spy_total: c(spy), max_drawdown: maxDrawdown(net), vs_spy: bootstrapMean(net.map((x, i) => x - spy[i]))};
    }
  }
  // How momentum did in each market state (buffer, after costs, minus SPY), all months.
  const base = simulateCosts(monthly, "buffer"), state = new Map(monthly.map(mo => [mo.date.slice(0, 7), mo.marketUp]));
  const split = up => { const d = base.filter(r => state.get(r.month) === up).map(r => r.net - r.spy); return {months: d.length, vs_spy_per_month: mean(d), beat_share: d.length ? d.filter(x => x > 0).length / d.length : null}; };
  const better = name => summary.spy[name] && summary.always[name] && summary.spy[name].net_per_month > summary.always[name].net_per_month;
  const shallower = name => summary.spy[name] && summary.always[name] && summary.spy[name].max_drawdown >= summary.always[name].max_drawdown;
  const helps = better("test") && better("forward") && shallower("test") && shallower("forward");
  return {summary, byMarket: {marketUp: split(true), marketDown: split(false)}, switch_helps: helps,
    decision: helps ? "show a clear warning on Momentum when the S&P 500 is below its 200-day average" : "no switch: it did not improve both return and largest fall in both periods",
    currentMarketUp: monthly.at(-1)?.marketUp ?? null};
}

// ---------------- Liquidity Hunter (docs/LIQUIDITY_HUNTER_TEST_PREREGISTRATION.md) ----------------
/** Signals of the original Pine rule on daily bars: latest confirmed pivot low/high (len each side);
 * BUY when a bar's low < pivot low and close > pivot low; SELL mirror. Every qualifying bar (as the original);
 * firstOnly=true keeps one per pivot (our chart's version). Returns [{i, side}] on bar indexes with data. */
export function hunterSignals(s, len = 5, firstOnly = false) {
  const idx = []; for (let i = 0; i < s.c.length; i++) if (s.c[i] > 0 && s.h[i] > 0 && s.l[i] > 0) idx.push(i);
  const out = []; let lastLow = null, lastHigh = null, usedLow = false, usedHigh = false;
  for (let k = 2 * len; k < idx.length; k++) {
    const p = k - len, pi = idx[p];
    let isLow = true, isHigh = true;
    for (let j = p - len; j <= p + len; j++) { if (j === p) continue; const q = idx[j]; if (s.l[q] <= s.l[pi]) isLow = false; if (s.h[q] >= s.h[pi]) isHigh = false; }
    if (isLow) { lastLow = s.l[pi]; usedLow = false; } if (isHigh) { lastHigh = s.h[pi]; usedHigh = false; }
    const i = idx[k];
    if (lastLow !== null && s.l[i] < lastLow && s.c[i] > lastLow && !(firstOnly && usedLow)) { out.push({i, side: "buy"}); usedLow = true; }
    if (lastHigh !== null && s.h[i] > lastHigh && s.c[i] < lastHigh && !(firstOnly && usedHigh)) { out.push({i, side: "sell"}); usedHigh = true; }
  }
  return out;
}
export function hunterReport(dates, series) {
  const H = [5, 10, 20], ROUND_TRIP = 0.005, periods = {test: ["2022-01-01", "2025-11-30"], forward: ["2025-12-01", END]};
  const fwd = (s, i, h) => { let e = -1, x = -1, n = 0; for (let k = i + 1; k < s.c.length; k++) { if (!(s.c[k] > 0)) continue; n++; if (n === 1) e = k; if (n === h) { x = k; break; } } return e >= 0 && x >= 0 && s.o[e] > 0 ? s.c[x] / s.o[e] - 1 : null; };
  const eligible = (s, i) => { if (!(s.c[i] >= 5)) return false; let d = 0, n = 0; for (let k = i; k > i - 20 && k >= 0; k--) if (s.c[k] > 0) { d += s.c[k] * s.v[k]; n++; } return n >= 15 && d / n >= 10e6; };
  // Baseline: average forward return of all eligible stocks entered on the same day (sampled every stock-day).
  const base = H.map(() => new Map());
  for (const s of series.values()) for (let i = 20; i < s.c.length; i++) { if (!eligible(s, i)) continue; H.forEach((h, hi) => { const r = fwd(s, i, h); if (r === null) return; const m = base[hi].get(i) ?? [0, 0]; m[0] += r; m[1]++; base[hi].set(i, m); }); }
  const report = {};
  for (const firstOnly of [false, true]) {
    const key = firstOnly ? "once_per_swing" : "original_every_bar", byDay = {buy: H.map(() => new Map()), sell: H.map(() => new Map())}, counts = {buy: 0, sell: 0};
    for (const s of series.values()) for (const {i, side} of hunterSignals(s, 5, firstOnly)) {
      if (!eligible(s, i)) continue; counts[side]++;
      H.forEach((h, hi) => { const r = fwd(s, i, h), b = base[hi].get(i); if (r === null || !b) return; const m = byDay[side][hi].get(i) ?? [0, 0]; m[0] += r - b[0] / b[1]; m[1]++; byDay[side][hi].set(i, m); });
    }
    report[key] = {signals: counts};
    for (const [name, [a, b]] of Object.entries(periods)) {
      report[key][name] = {};
      for (const side of ["buy", "sell"]) H.forEach((h, hi) => {
        const days = [...byDay[side][hi].entries()].filter(([i]) => dates[i] >= a && dates[i] <= b).sort((x, y) => x[0] - y[0]);
        const n = days.reduce((t, [, m]) => t + m[1], 0), dayMeans = days.map(([, m]) => m[0] / m[1]);
        const pooled = n ? days.reduce((t, [, m]) => t + m[0], 0) / n : null;
        report[key][name][side + "_" + h + "d"] = {trades: n, days: days.length, excess_vs_average: pooled, excess_after_costs: pooled === null ? null : side === "buy" ? pooled - ROUND_TRIP : pooled + ROUND_TRIP,
          by_day: days.length >= 20 ? bootstrapMean(dayMeans, 5000, 5, SEED) : null};
      });
    }
  }
  const t = report.original_every_bar, buy = p => t[p].buy_10d, sell = p => t[p].sell_10d;
  const buyWorks = buy("test").by_day && buy("test").by_day.low > 0 && buy("test").excess_after_costs > 0 && buy("forward").excess_after_costs > 0;
  const sellWorks = sell("test").by_day && sell("test").by_day.high < 0 && sell("test").excess_after_costs < 0 && sell("forward").excess_after_costs < 0;
  return {report, buy_signal_works: !!buyWorks, sell_signal_works: !!sellWorks};
}

export function costReport(monthly) {
  const periods = {test: ["2021-12", "2025-11"], forward: ["2025-12", LAST_REBALANCE]}, variants = ["monthly", "buffer", "quarterly"], summary = {};
  for (const v of variants) {
    const sim = simulateCosts(monthly, v); summary[v] = {};
    for (const [name, [a, b]] of Object.entries(periods)) {
      const rows = sim.filter(r => r.month >= a && r.month <= b); if (!rows.length) { summary[v][name] = null; continue; }
      const net = rows.map(r => r.net), spy = rows.map((r, i) => i ? r.spy : (1 + r.spy) * 0.999 - 1), diff = net.map((x, i) => x - spy[i]);
      const c = xs => xs.reduce((v2, x) => v2 * (1 + x), 1) - 1;
      summary[v][name] = {months: rows.length, gross_per_month: mean(rows.map(r => r.gross)), cost_per_month: mean(rows.map(r => r.cost)), net_per_month: mean(net),
        net_total: c(net), gross_total: c(rows.map(r => r.gross)), spy_total: c(spy), swaps_per_month: mean(rows.map(r => r.swaps)), max_drawdown: maxDrawdown(net),
        net_vs_spy: bootstrapMean(diff), months_beating_spy: diff.filter(x => x > 0).length};
    }
  }
  const beats = (v, p) => summary[v][p] && summary[v][p].net_vs_spy.mean > 0;
  const ok = variants.filter(v => beats(v, "forward") && summary[v].test);
  return {list: "Momentum (40% rule)", summary, real_edge_after_costs: beats("buffer", "test") && beats("buffer", "forward"),
    recommended: ok.length ? ok.sort((a, b) => summary[b].test.net_per_month - summary[a].test.net_per_month)[0] : null};
}

/** Minimum-gain comparison: each candidate vs the current 15% rule, month by month (paired). */
export function thresholdReport(monthly, last = LAST_REBALANCE) {
  const period = (from, to) => {
    const ms = monthly.filter(m => m.date.slice(0, 7) >= from && m.date.slice(0, 7) <= to);
    if (ms.some(m => !Number.isFinite(m.universe) || THRESHOLDS.some(t =>
        !Number.isFinite(m.byThreshold?.[t]?.all) || !Number.isFinite(m.byThreshold?.[t]?.top20))))
      throw Error("Unmatched threshold comparison");
    const out = {months: ms.length};
    for (const t of THRESHOLDS) {
      const all = ms.map(m => m.byThreshold[t].all), top = ms.map(m => m.byThreshold[t].top20);
      out[t] = {avgLeaders: mean(ms.map(m => m.byThreshold[t].n)), allPerMonth: mean(all), top20PerMonth: mean(top),
        allTotal: all.reduce((v, x) => v * (1 + x), 1) - 1, top20Total: top.reduce((v, x) => v * (1 + x), 1) - 1,
        allMaxDrawdown: maxDrawdown(all), top20MaxDrawdown: maxDrawdown(top), vsUniverseAll: mean(ms.map(m => m.byThreshold[t].all - m.universe)),
        allVsCurrent: t === THRESHOLDS[0] ? null : bootstrapMean(ms.map(m => m.byThreshold[t].all - m.byThreshold[THRESHOLDS[0]].all)),
        top20VsCurrent: t === THRESHOLDS[0] ? null : bootstrapMean(ms.map(m => m.byThreshold[t].top20 - m.byThreshold[THRESHOLDS[0]].top20))};
    }
    return out;
  };
  const test = period(FIRST_REBALANCE, TEST_LAST), forward = period(FORWARD_FIRST, last);
  // Pre-registered decision: best candidate on 2022-2025 by the whole list (all leaders) vs current; it must also
  // beat current on the forward months, and the top 20 must not get worse by more than 0.10% a month in either period.
  const ok = t => test[t].allVsCurrent.mean > 0 && forward[t].allVsCurrent.mean > 0 && test[t].top20VsCurrent.mean > -0.001 && forward[t].top20VsCurrent.mean > -0.001;
  const candidates = THRESHOLDS.slice(1).sort((a, b) => test[b].allVsCurrent.mean - test[a].allVsCurrent.mean);
  const best = candidates[0];
  return {test, forward, best, decision: ok(best) ? best : THRESHOLDS[0], reason: ok(best) ? `raise the minimum to ${best * 100}%` : `keep 15%: the best candidate (${best * 100}%) did not beat the current rule in both periods`};
}

// ---------------- main ----------------
if (process.argv.includes("--self-test")) {
  assert.deepEqual(monthEnds(["2024-01-30", "2024-01-31", "2024-02-01", "2024-02-29"]), [1, 3]);
  assert.equal(Math.round(jumpShare(Array.from({length: 253}, (_, i) => i < 100 ? 10 : 20)) * 100), 100);
  assert.equal(jumpShare(Array.from({length: 253}, (_, i) => 10 * Math.exp(i * 0.002))) < 0.05, true);
  const sample = Array.from({length: 260}, (_, i) => (i < 120 ? 10 : 18) * Math.exp(i * 0.001)); assert.equal(liveJumpShare(sample), jumpShare(sample)); // site and test agree
  const b = bootstrapMean(Array(48).fill(0.01)); assert.ok(Math.abs(b.low - 0.01) < 1e-12 && Math.abs(b.high - 0.01) < 1e-12);
  // Tiny synthetic market: a steady climber, a flat stock, a one-day jumper. No look-ahead: forward uses only later closes.
  const days = []; for (let d = Date.UTC(2020, 10, 2); days.length < 1300; d += 86400000) { const w = new Date(d).getUTCDay(); if (w && w < 6) days.push(new Date(d).toISOString().slice(0, 10)); }
  const mk = f => { const c = new Float64Array(days.length).map((_, i) => f(i)); return {c, h: c.map(x => x * 1.01), l: c.map(x => x * 0.99), v: new Float64Array(days.length).fill(1e7)}; };
  const series = new Map([["UP", mk(i => 20 * Math.exp(0.0015 * i) * (1 + 0.01 * Math.sin(i)))], ["FLAT", mk(i => 20 + Math.sin(i / 5))], ["JUMP", mk(i => (i % 400 < 200 ? 20 : 40) * Math.exp(0.0002 * i))]]);
  const out = runBacktest({dates: days, series, spy: mk(i => 400 + i * 0.1).c, quality: null});
  assert.ok(out.months > 40); assert.ok(out.monthly.every(m => m.holdings.every(s => s !== "FLAT")));
  // A recent listing can qualify for the market comparison before it has 253 closes.
  const firstDate = out.monthly[0].date, firstIndex = days.indexOf(firstDate);
  const listings = [...series.keys()].map((symbol,i) => ({symbol, securityId:symbol, cik:"0000000001", shareClass:String(i),
    from:symbol==="FLAT"?days[firstIndex-19]:days[0], through:days.at(-1)}));
  const rawClose = Object.fromEntries(listings.map(({symbol})=>[symbol, Object.fromEntries(days.map((day,i)=>[day,series.get(symbol).c[i]]))]));
  const dated = () => runBacktest({dates:days,series,spy:mk(()=>400).c,quality:null,evidence:{listings,rawClose}});
  assert.equal(dated().monthly[0].eligible,3);
  delete rawClose.UP[firstDate];
  assert.throws(dated,/raw price/);
  assert.throws(()=>thresholdReport([{...out.monthly[0], byThreshold:{}}]), /Unmatched threshold/);
  assert.throws(()=>bootstrapMean([0.01,0.02]), /bootstrap/);
  const paired = out.monthly.filter(m => THRESHOLDS.every(t => m.byThreshold[t].all !== null && m.byThreshold[t].top20 !== null));
  const holdout = paired.slice(-3).map((m,i) => ({...m,date:["2025-12-31","2026-01-30","2026-02-27"][i]}));
  const tr = thresholdReport([...paired.slice(0,-3),...holdout], "2026-02");
  assert.equal(tr.forward.months,3);
  assert.ok(THRESHOLDS.every(t => t in tr.test));
  assert.equal(oneWayCost(200e6).toFixed(4), "0.0015"); assert.equal(oneWayCost(1e6).toFixed(4), "0.0070");
  { const order = Array.from({length: 60}, (_, i) => "S" + i), ret = Object.fromEntries(order.map(s => [s, 0.01])), dv = Object.fromEntries(order.map(s => [s, 50e6]));
    const mk = (date, o) => ({date, spy: 0, costData: {order: o, ret, dv}});
    const first = mk("2024-01-31", order);
    assert.throws(() => simulateCosts([mk("2024-01-31", order.slice(0, 19))], "monthly"), /selection/);
    assert.throws(() => simulateCosts([first, first], "buffer"), /month/);
    assert.throws(() => simulateCosts([first, mk("2024-03-29", order)], "buffer"), /month/);
    assert.throws(() => simulateCosts([{...first, spy: null}], "buffer"), /benchmark/);
    assert.throws(() => simulateSwitch([{...first, marketUp: null}], "spy"), /regime/);
    assert.equal(simulateSwitch([first], "always").length, 1);
    for (const value of [null, undefined, 0, -10, Infinity, NaN]) assert.throws(() => oneWayCost(value), /turnover/);
    const noVolume = {...first, costData: {...first.costData, dv: {}}};
    assert.throws(() => simulateCosts([noVolume], "buffer"), /turnover/);
    const sold = mk("2024-02-29", order.slice(1));
    sold.costData.ret = {...ret, S0: null};
    assert.equal(simulateCosts([first, sold], "monthly")[1].swaps, 1);
    assert.throws(() => simulateCosts([first, sold], "quarterly"), /holding/);
    const b = [...order.slice(10, 30), ...order.slice(0, 10), ...order.slice(30)];
    assert.deepEqual(simulateCosts([mk("2024-01-31", order), mk("2024-02-29", b)], "monthly").map(r => r.swaps), [20, 10]);
    assert.deepEqual(simulateCosts([mk("2024-01-31", order), mk("2024-02-29", b)], "buffer").map(r => r.swaps), [20, 0]); }
  { const order = Array.from({length: 30}, (_, i) => "S" + i), ret = Object.fromEntries(order.map(s => [s, 0.05])), dv = Object.fromEntries(order.map(s => [s, 200e6]));
    const mk = (date, up) => ({date, spy: 0.01, marketUp: up, costData: {order, ret, dv}});
    const sw = simulateSwitch([mk("2024-01-31", true), mk("2024-02-29", false), mk("2024-03-31", true)], "spy");
    assert.deepEqual(sw.map(r => r.on), [true, false, true]);
    assert.ok(Math.abs(sw[1].net - ((1 + 0.01) * (1 - 0.0015 - 0.001) - 1)) < 1e-9);  // sold 20 names, bought SPY
    assert.ok(Math.abs(sw[2].net - ((1 + 0.05) * (1 - 0.0015 - 0.001) - 1)) < 1e-9); }
  { // Liquidity Hunter: pivot low 9 at bar 5 (5 bars each side), confirmed at bar 10; bar 11 dips to 8.5 and closes 9.5 -> BUY
    const lows = [14, 13, 12, 11, 10, 9, 10, 11, 12, 13, 14, 8.5, 8.6], closes = lows.map(x => x + 1); closes[11] = 9.5; closes[12] = 9.6;
    const mkS = () => ({c: Float64Array.from(closes), h: Float64Array.from(lows.map(x => x + 2)), l: Float64Array.from(lows), o: Float64Array.from(closes), v: new Float64Array(lows.length).fill(1)});
    assert.deepEqual(hunterSignals(mkS()).filter(x => x.side === "buy").map(x => x.i), [11, 12]);  // original fires again
    assert.deepEqual(hunterSignals(mkS(), 5, true).filter(x => x.side === "buy").map(x => x.i), [11]); }
  console.log(`PASS: month ends, jump share, bootstrap, ${out.months} synthetic months, no flat stock picked`);
} else {
  const outDir = process.argv[2] ?? ".";
  const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
  assert(key && secret, "ALPACA_API_KEY and ALPACA_API_SECRET required");
  const headers = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json"};
  const started = Date.now();
  if(!process.env.RADAR_ASOF_FILE)throw Error("Recomputation withheld. Provide preserved as-of-v3 issuer, calendar, filing and raw price evidence.");
  const sec=JSON.parse(await fs.readFile(process.env.RADAR_ASOF_FILE,"utf8"));
  assert(sec.version==="asof-v3"&&sec.calendarSource&&sec.listingSource&&sec.rawClose&&Array.isArray(sec.facts)&&Array.isArray(sec.sessions));
  const assetSource=sec.listingSource,assets=sec.listings.filter(a=>EXCHANGES.has(a.exchange)&&SYMBOL.test(a.symbol)&&!NOT_COMMON.test(a.name??"")&&!FUND.test(a.name??""));
  assert(assets.length&&new Set(assets.map(a=>a.symbol)).size===assets.length,"Missing or reused security identity");
  if(assets.some(a=>!issuerAt(sec.listings,a.symbol,a.from)))throw Error("Unverified listing window");
  console.error(JSON.stringify({assetSource, assets: assets.length, inactive: assets.filter(a => a.status === "inactive").length}));
  const spyRows = []; await loadBars(["SPY"], headers, m => spyRows.push(...(m.get("SPY") ?? [])));
  const dates = spyRows.map(b => b.t.slice(0, 10)), at = new Map(dates.map((d, i) => [d, i])), spy = new Float64Array(spyRows.map(b => b.c));
  assert.deepEqual(dates,sec.sessions,"Unmatched exchange calendar or benchmark");
  assert(dates.every((d,i)=>!i||d>dates[i-1]));
  const series = new Map(), observed = new Set(); let kept = 0;
  const requests = await loadBars(assets.map(a => a.symbol), headers, batch => {
    for (const [symbol, rows] of batch) {
      const c = new Float64Array(dates.length), h = new Float64Array(dates.length), l = new Float64Array(dates.length), v = new Float64Array(dates.length), o = new Float64Array(dates.length);
      for (const b of rows) { const i = at.get(b.t.slice(0, 10)); if (i === undefined) continue; if(c[i])throw Error("Duplicate stock observation"); c[i] = b.c; h[i] = b.h; l[i] = b.l; v[i] = b.v; o[i] = b.o; }
      const listing = assets.find(a => a.symbol === symbol);
      if (!listing || observed.has(symbol)) throw Error("Unexpected or repeated history");
      if (c.some((x,k) => x > 0 && Number.isFinite(x) && dates[k] >= listing.from && dates[k] <= listing.through)) observed.add(symbol);
      // Keep only stocks that were ever liquid enough to be eligible.
      let ever = false; for (let i = 19; i < dates.length && !ever; i++) { let s = 0, n = 0; for (let k = i - 19; k <= i; k++) if (c[k] > 0) { s += c[k] * v[k]; n++; } if (n >= 15 && s / n >= MIN_DOLLARS) ever = true; }
      if (ever) { series.set(symbol, {c, h, l, v, o}); kept++; }
    }
  });
  if(kept===0)throw Error("No historical coverage");
  const result = runBacktest({dates, series, spy, quality:date=>qualityAt(sec,date), evidence:sec});
  // Publication requires every intended month and every listed security to be accounted for.
  const expected = [];
  for (let m = LAST_REBALANCE; m >= FIRST_REBALANCE; m = prevMonth(m)) expected.unshift(m);
  assert.deepEqual(result.monthly.map(m=>m.date.slice(0,7)), expected, "Incomplete monthly coverage");
  if (assets.some(asset=>!observed.has(asset.symbol) && asset.from <= END && asset.through >= START))
    throw Error("Missing historical symbol coverage");
  if (result.monthly.some(m=>m.coverage.unpriced)) throw Error("Unresolved month-end prices");
  if (HUNTER_MODE) {
    const hr = hunterReport(dates, series);
    await fs.mkdir(outDir, {recursive: true}); await fs.writeFile(path.join(outDir, "liquidity-hunter.json"), JSON.stringify({preregistration: "docs/LIQUIDITY_HUNTER_TEST_PREREGISTRATION.md", ...hr}, null, 1));
    console.log("HUNTER_JSON " + JSON.stringify(hr));
    process.exit(0);
  }
  if (REGIME_MODE) {
    const sr = switchReport(result.monthly);
    await fs.mkdir(outDir, {recursive: true}); await fs.writeFile(path.join(outDir, "momentum-switch.json"), JSON.stringify({preregistration: "docs/MOMENTUM_MARKET_SWITCH_PREREGISTRATION.md", ...sr}, null, 1));
    console.log("SWITCH_JSON " + JSON.stringify(sr));
    process.exit(0);
  }
  if (COST_MODE) {
    const cr = costReport(result.monthly);
    await fs.mkdir(outDir, {recursive: true}); await fs.writeFile(path.join(outDir, "momentum-costs.json"), JSON.stringify({preregistration: "docs/TRADING_COSTS_TEST_PREREGISTRATION.md", ...cr}, null, 1));
    console.log("COSTS_JSON " + JSON.stringify(cr));
    process.exit(0);
  }
  if (THRESHOLD_MODE) {
    const tr = thresholdReport(result.monthly);
    await fs.mkdir(outDir, {recursive: true}); await fs.writeFile(path.join(outDir, "momentum-thresholds.json"), JSON.stringify({preregistration: "docs/MOMENTUM_MIN_GAIN_PREREGISTRATION.md", ...tr, monthly: result.monthly.map(m => ({date: m.date, universe: m.universe, spy: m.spy, byThreshold: m.byThreshold}))}, null, 1));
    console.log("THRESHOLDS_JSON " + JSON.stringify(tr));
    process.exit(0);
  }
  const report = {preregistration: "docs/MOMENTUM_LEADERS_BACKTEST_PREREGISTRATION.md", data: {scope:"asof-v3 retrospective diagnostic. Membership and feed completeness require independent verification.",assetSource, assets: assets.length, inactive: assets.filter(a => a.status === "inactive").length, keptLiquid: kept, barRequests: requests, profitData: !!sec, secFacts: sec.facts.length, minutes: Math.round((Date.now() - started) / 60000)}, ...result};
  await fs.mkdir(outDir, {recursive: true}); await fs.writeFile(path.join(outDir, "momentum-backtest.json"), JSON.stringify(report, null, 1));
  const pct = x => x == null ? "—" : (100 * x).toFixed(2) + "%";
  console.log("VERDICT " + report.verdict + ": Top 20 minus universe, mean per month " + pct(result.primary.mean) + " (95% " + pct(result.primary.low) + " to " + pct(result.primary.high) + "), " + result.months + " months");
  console.table(Object.fromEntries(Object.entries(result.summary).map(([k, s]) => [k, {perMonth: pct(s.meanMonthly), total: pct(s.compounded), maxDrawdown: pct(s.maxDrawdown), worstMonth: pct(s.worstMonth), vsUniverse: s.vsUniverse ? pct(s.vsUniverse.mean) + " [" + pct(s.vsUniverse.low) + ", " + pct(s.vsUniverse.high) + "]" : "", hitRate: s.hitRate == null ? "" : pct(s.hitRate)}])));
  console.table(Object.fromEntries(Object.entries(result.byYear).map(([y, b]) => [y, {months: b.months, top20: pct(b.top20), universe: pct(b.universe), spy: pct(b.spy)}])));
  console.log("SUMMARY_JSON " + JSON.stringify({verdict: report.verdict, data: report.data, primary: result.primary, summary: result.summary, byYear: result.byYear, avgPassed: mean(result.monthly.map(m => m.passed)), avgEligible: mean(result.monthly.map(m => m.eligible)), avgProfitKnown: mean(result.monthly.map(m => m.profitKnown))}));
}
