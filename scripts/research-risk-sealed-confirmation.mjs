// SEALED confirmation of the risk warnings chosen on 2022–2023, run ONCE on 2024–2025.
// Pre-registered in docs/RISK_SEALED_CONFIRMATION_2024_2025.md. Rules, horizon and pass test are frozen.
//
// Usage:
//   node scripts/research-risk-sealed-confirmation.mjs --self-test
//   node scripts/research-risk-sealed-confirmation.mjs <cacheRoot> --unseal
//
// Saves under <cacheRoot>/risk-sealed-2024-2025/ : parts/, results.jsonl, summary.json, progress.json
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import {promisify} from "node:util";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {runSymbolPool, workerRoot, isMainThread} from "./research-symbol-pool.mjs";
import {readResearchSession, adjustBar, canFill, localTime, RESEARCH_EXCLUDED} from "./research-cache-reader.mjs";

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

// ---------- Pre-registered grid (frozen) ----------
export const HORIZONS = [5, 10, 15, 30]; // 15 is the primary horizon; the others are reported only
export const ATR_WINDOWS = [7, 14, 30];
export const VARIANTS = [
  {id: "F-decline-4pct-10m", family: "F", drop: 4, win: 10},
  {id: "F-decline-2pct-10m", family: "F", drop: 2, win: 10},
  {id: "C-opening-5m", family: "C", minutes: 5},
];
export const FROZEN = new Set(VARIANTS.map(v => v.id));
export const PRIMARY = 15;
export const TESTS = VARIANTS.length; // one primary test per rule: extra dip (MAE) at 15 minutes, Bonferroni over 3
const DRAWS = 20000, BLOCK = 5, MIN_DAYS = 60, SEED = 6122026;
const GRID_HASH = createHash("sha256").update(JSON.stringify({VARIANTS, HORIZONS, DRAWS, BLOCK, MIN_DAYS, SEED, method: "pooled-ratio-of-sums-day-block-bootstrap-v1", years: "2024-2025", primary: 15})).digest("hex").slice(0, 16);

// ---------- Flags ----------
// Returns true / false / null (null = cannot be judged yet, e.g. ATR not warmed up).
export function variantFlag(v, {close, vwap, atr, elapsed, priorClose}) {
  if (v.family === "B") {
    let a = atr[v.atr];
    return Number.isFinite(vwap) && Number.isFinite(a) ? close > vwap + v.k * a : null;
  }
  if (v.family === "F") {
    let p = priorClose[v.win];
    return p > 0 ? close / p - 1 < -v.drop / 100 : null;
  }
  if (v.family === "C") return elapsed >= 1 && elapsed <= v.minutes;
  throw Error("Unknown family " + v.family);
}

// VWAP since the open, and Wilder ATR for each window (1-minute bars).
export function features(rows, windows = ATR_WINDOWS) {
  let volume = 0, dollars = 0, sums = Object.fromEntries(windows.map(n => [n, 0])), atr = Object.fromEntries(windows.map(n => [n, null]));
  return rows.map((x, i) => {
    let b = x.adjusted;
    volume += b.v; dollars += (b.vw ?? (b.h + b.l + b.c) / 3) * b.v;
    if (i) {
      let prev = rows[i - 1].adjusted.c, tr = Math.max(b.h - b.l, Math.abs(b.h - prev), Math.abs(b.l - prev));
      for (let n of windows) {
        if (i <= n) { sums[n] += tr; if (i === n) atr[n] = sums[n] / n; }
        else atr[n] = (atr[n] * (n - 1) + tr) / n;
      }
    }
    return {vwap: volume ? dollars / volume : null, atr: {...atr}};
  });
}

// Enter at the next bar's open; forward return and worst dip (MAE) over h minutes.
export function marks(rows, i, h) {
  let a = rows[i + 1], b = rows[i + h];
  if (!a || !b || !canFill(a.raw) || !canFill(b.raw) || Date.parse(b.raw.t) - Date.parse(a.raw.t) !== (h - 1) * 60000) return null;
  let lowest = Infinity;
  for (let j = i + 1; j <= i + h; j++) if (canFill(rows[j].raw)) lowest = Math.min(lowest, rows[j].adjusted.l);
  return {ret: 100 * (b.adjusted.c / a.adjusted.o - 1), mae: 100 * Math.max(0, (a.adjusted.o - lowest) / a.adjusted.o)};
}

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Moving-block bootstrap over calendar days (all stocks pooled), block = 5 days.
// Statistic = pooled mean when ON minus pooled mean when OFF (sums over days, then divide).
// This "ratio of sums" is used instead of averaging one on-minus-off difference per day, because the
// per-day average is biased on pure random walks for path-dependent flags (B and F): a day where the
// flag fires once and then reverses counts as much as a day where it fires 200 times and keeps going.
// The self-test checks this on a simulated random walk (expected effect: zero).
// rows: [onN, onSum, offN, offSum] per day, in date order.
export function ci(rows, tests = TESTS) {
  let onDays = rows.filter(x => x[0] > 0).length;
  if (onDays < MIN_DAYS || rows.length < MIN_DAYS) return null;
  let random = rng(SEED), dist = new Float64Array(DRAWS), n = rows.length;
  for (let d = 0; d < DRAWS; d++) {
    let a = 0, b = 0, c = 0, e = 0, k = 0;
    while (k < n) { let i = Math.floor(random() * (n - BLOCK + 1)); for (let j = 0; j < BLOCK && k < n; j++, k++) { let r = rows[i + j]; a += r[0]; b += r[1]; c += r[2]; e += r[3]; } }
    dist[d] = (a ? b / a : 0) - (c ? e / c : 0);
  }
  dist.sort();
  let q = p => dist[Math.min(DRAWS - 1, Math.max(0, Math.floor((DRAWS - 1) * p)))];
  return {ordinary: [q(.025), q(.975)], corrected: [q(.025 / tests), q(1 - .025 / tests)]};
}

async function loadMonth(root, symbol, m) {
  let asOf = m + "-" + String(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate()).padStart(2, "0");
  let data = await readResearchSession(path.join(root, "bars-v2", symbol, m + ".json.gz"), symbol, m, {asOf});
  let out = new Map();
  for (let x of data.bars) { let d = localTime(x.raw.t).date; let a = out.get(d) ?? []; a.push(adjustBar(symbol, x.raw, d)); out.set(d, a); }
  return out;
}

const key = (v, h) => v.id + "@" + h;
const sweepDir = root => path.join(root, "risk-sealed-2024-2025");
const r4 = x => Math.round(x * 1e4) / 1e4;

export function newAccumulator() {
  let acc = new Map(); // key -> {days: Map(date -> [onN,onRet,onMae,offN,offRet,offMae]), unknown, missing}
  for (let v of VARIANTS) for (let h of HORIZONS) acc.set(key(v, h), {days: new Map(), unknown: 0, missing: 0});
  return acc;
}

// One stock, one regular session of 1-minute bars ({raw, adjusted}), every variant and horizon.
export function accumulateDay(acc, day, rows) {
  let feat = features(rows);
  for (let i = 0; i < rows.length; i++) {
    let b = rows[i], t = Date.parse(b.raw.t), clock = localTime(b.raw.t).clock;
    let elapsed = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)) - 569;
    let priorClose = {};
    for (let w of [10, 20, 30]) { let p = rows[i - w]; priorClose[w] = p && t - Date.parse(p.raw.t) === w * 60000 ? p.adjusted.c : null; }
    let state = {close: b.adjusted.c, vwap: feat[i].vwap, atr: feat[i].atr, elapsed, priorClose};
    let outs = HORIZONS.map(h => marks(rows, i, h));
    for (let v of VARIANTS) {
      let on = variantFlag(v, state);
      HORIZONS.forEach((h, hi) => {
        let a = acc.get(key(v, h)), out = outs[hi];
        if (on === null) { a.unknown++; return; }
        if (!out) { a.missing++; return; }
        let d = a.days.get(day) ?? [0, 0, 0, 0, 0, 0], o = on ? 0 : 3;
        d[o]++; d[o + 1] += out.ret; d[o + 2] += out.mae; a.days.set(day, d);
      });
    }
  }
}

// Worker job: one stock, all variants, all horizons, in a single pass over its bars.
async function processSymbol(root, symbol) {
  let acc = newAccumulator();
  for (let y = 2024; y <= 2025; y++) for (let month = 1; month <= 12; month++) {
    let m = y + "-" + String(month).padStart(2, "0"), data = await loadMonth(root, symbol, m);
    for (let [day, rows] of data) {
      accumulateDay(acc, day, rows);
    }
  }
  let compact = {version: 1, grid: GRID_HASH, symbol, tests: {}};
  for (let [k, a] of acc) compact.tests[k] = {unknown: a.unknown, missing: a.missing, days: [...a.days].map(([d, x]) => [d, ...x.map(r4)])};
  let dir = path.join(sweepDir(root), "parts"); await fs.mkdir(dir, {recursive: true});
  let file = path.join(dir, symbol + ".json.gz"), tmp = file + ".tmp-" + process.pid;
  await fs.writeFile(tmp, await gzip(JSON.stringify(compact))); await fs.rename(tmp, file);
  return {part: symbol + ".json.gz", grid: GRID_HASH};
}

// Score one variant from the pooled per-day sums.
export function scoreVariant(v, pooled) {
  let horizons = {};
  for (let h of HORIZONS) {
    let a = pooled.get(key(v, h)), days = [...a.days].sort((x, y) => x[0].localeCompare(y[0])).map(x => x[1]);
    let paired = days.filter(x => x[0] && x[3]);
    let metric = o => {
      let nOn = days.reduce((s, x) => s + x[0], 0), nOff = days.reduce((s, x) => s + x[3], 0);
      let on = days.reduce((s, x) => s + x[o], 0), off = days.reduce((s, x) => s + x[o + 3], 0);
      let oldDiff = paired.map(x => x[o] / x[0] - x[o + 3] / x[3]);
      return {on: nOn ? on / nOn : null, off: nOff ? off / nOff : null,
        difference: nOn && nOff ? on / nOn - off / nOff : null, // the pre-registered effect
        oldPairedDayDifference: oldDiff.length ? oldDiff.reduce((s, x) => s + x, 0) / oldDiff.length : null, // old method, shown for comparison only
        days: days.length, onDays: days.filter(x => x[0] > 0).length,
        ci: ci(days.map(x => [x[0], x[o], x[3], x[o + 3]]))};
    };
    let nOn = days.reduce((s, x) => s + x[0], 0), nOff = days.reduce((s, x) => s + x[3], 0);
    let ret = metric(1), mae = metric(2);
    horizons[h] = {nOn, nOff, fireRate: nOn + nOff ? nOn / (nOn + nOff) : null, ret, mae, unknown: a.unknown, missing: a.missing,
      weakerReturn: ret.ci ? ret.ci.corrected[1] < 0 : false, deeperDip: mae.ci ? mae.ci.corrected[0] > 0 : false};
  }
  let passed = HORIZONS.filter(h => horizons[h].deeperDip);
  // CONFIRMED only if the primary test passes: deeper dip at 15 minutes, corrected lower bound above zero.
  return {id: v.id, family: v.family, params: v, confirmed: horizons[PRIMARY].deeperDip, passedHorizons: passed, horizons};
}

async function atomicJson(file, value) { let tmp = file + ".tmp-" + process.pid; await fs.writeFile(tmp, JSON.stringify(value, null, 2)); await fs.rename(tmp, file); }

function rankTable(scored) {
  // Plain ranking for people: how much deeper the dip gets (MAE) at 15 minutes, among variants that passed there.
  return scored.map(s => ({id: s.id, family: s.family, CONFIRMED: s.confirmed, passed: s.passedHorizons,
    extraDipLowerBound15: s.horizons[15].mae.ci ? r4(s.horizons[15].mae.ci.corrected[0]) : null,
    fireRatePct15: s.horizons[15].fireRate == null ? null : r4(100 * s.horizons[15].fireRate),
    extraDipPct15: s.horizons[15].mae.difference == null ? null : r4(s.horizons[15].mae.difference),
    returnGapPct15: s.horizons[15].ret.difference == null ? null : r4(s.horizons[15].ret.difference)}))
    .sort((a, b) => (b.extraDipPct15 ?? -Infinity) - (a.extraDipPct15 ?? -Infinity));
}

if (process.argv.includes("--self-test")) {
  assert.equal(VARIANTS.length, 3); assert.equal(TESTS, 3);
  let F4 = VARIANTS[0], F2 = VARIANTS[1], C = VARIANTS[2];
  assert.equal(variantFlag(F4, {close: 95.9, priorClose: {10: 100}}), true);
  assert.equal(variantFlag(F4, {close: 96.1, priorClose: {10: 100}}), false);
  assert.equal(variantFlag(F2, {close: 97.9, priorClose: {10: 100}}), true);
  assert.equal(variantFlag(F2, {close: 97.9, priorClose: {10: null}}), null);
  assert.equal(variantFlag(C, {elapsed: 5}), true); assert.equal(variantFlag(C, {elapsed: 6}), false); assert.equal(variantFlag(C, {elapsed: 0}), false);
  // Placebo: a pure random walk must confirm nothing.
  {
    let seed = 99, rand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    let acc = newAccumulator(), px = 100, start = Date.parse("2024-01-03T14:30:00Z");
    for (let d = 0; d < 300; d++) {
      let rows = [], day = new Date(start + d * 86400000).toISOString().slice(0, 10), t0 = Date.parse(day + "T14:30:00Z");
      for (let m = 0; m < 390; m++) { let o = px; px *= Math.exp((rand() - .5) * .004); let c = px;
        let bar = {t: new Date(t0 + m * 60000).toISOString(), o, h: Math.max(o, c) * 1.0003, l: Math.min(o, c) * .9997, c, v: 1000, vw: (o + c) / 2};
        rows.push({raw: bar, adjusted: bar}); }
      accumulateDay(acc, day, rows);
    }
    let confirmed = VARIANTS.map(v => scoreVariant(v, acc)).filter(s => s.confirmed);
    assert.deepEqual(confirmed.map(s => s.id), [], "random walk must confirm no rule");
  }
  console.log(`PASS: 3 frozen rules, primary = extra dip at 15 min, Bonferroni over ${TESTS} (grid ${GRID_HASH})`);
} else {
  let root = workerRoot(); assert(root, "Supply cache root, e.g. node scripts/research-risk-variant-sweep.mjs \"%USERPROFILE%\\radar-research-cache\"");
  // Worker threads do not receive command-line flags; the main thread checks --unseal before starting them.
  assert(!isMainThread || process.argv.includes("--unseal"), "This reads the sealed 2024–2025 years. Run once, on purpose, with --unseal");
  let manifest = JSON.parse(await fs.readFile(new URL("./sip-four-year-pit-manifest.json", import.meta.url)));
  let symbols = manifest.selection.map(x => x.symbol).filter(s => !RESEARCH_EXCLUDED.has(s) && s !== "SPY");
  let only = process.argv.find(a => a.startsWith("--only="));
  if (only) symbols = only.slice(7).split(",").filter(s => symbols.includes(s)); // smoke tests only
  let out = null, progressFile = null, started = Date.now(), lastWrite = 0;
  const writeProgress = async (extra, force = false) => {
    if (!progressFile || (!force && Date.now() - lastWrite < 3000)) return; lastWrite = Date.now();
    try { await atomicJson(progressFile, {version: 1, grid: GRID_HASH, updatedAt: Date.now(), elapsedSeconds: Math.round((Date.now() - started) / 1000), ...extra}); } catch {}
  };
  if (isMainThread) {
    root = path.resolve(root); out = sweepDir(root); await fs.mkdir(out, {recursive: true}); progressFile = path.join(out, "progress.json");
    await writeProgress({phase: "reading-stocks", stocksDone: 0, stocksTotal: symbols.length, variantsDone: 0, variantsTotal: VARIANTS.length}, true);
  }
  let parts = await runSymbolPool(import.meta.url, root, symbols, processSymbol, {
    onProgress: p => writeProgress({phase: "reading-stocks", stocksDone: p.done, stocksTotal: p.total, active: p.active, variantsDone: 0, variantsTotal: VARIANTS.length}),
  });
  if (isMainThread) {
    // Pool every stock's per-day sums.
    let pooled = new Map();
    for (let v of VARIANTS) for (let h of HORIZONS) pooled.set(key(v, h), {days: new Map(), unknown: 0, missing: 0});
    let n = 0;
    for (let part of parts) {
      assert.equal(part.grid, GRID_HASH, "Checkpoint from a different grid; delete runs/research-risk-variant-sweep and rerun");
      let file = path.join(out, "parts", part.part), data;
      try { data = JSON.parse(String(await gunzip(await fs.readFile(file)))); }
      catch (e) { throw Error(`Missing or broken ${file}. Delete runs/research-risk-variant-sweep/${part.part.replace(".json.gz", ".json")} and rerun. (${e.message})`); }
      assert.equal(data.grid, GRID_HASH);
      for (let [k, t] of Object.entries(data.tests)) {
        let dst = pooled.get(k); dst.unknown += t.unknown; dst.missing += t.missing;
        for (let [d, ...x] of t.days) { let row = dst.days.get(d) ?? [0, 0, 0, 0, 0, 0]; for (let j = 0; j < 6; j++) row[j] += x[j]; dst.days.set(d, row); }
      }
      await writeProgress({phase: "pooling", stocksDone: symbols.length, stocksTotal: symbols.length, pooled: ++n, variantsDone: 0, variantsTotal: VARIANTS.length});
    }
    // Score variant by variant; append each result the moment it is ready (resumable).
    let resultsFile = path.join(out, "results.jsonl"), done = new Map();
    try { for (let line of (await fs.readFile(resultsFile, "utf8")).split("\n").filter(Boolean)) { let x = JSON.parse(line); if (x.grid === GRID_HASH) done.set(x.id, x); } } catch (e) { if (e.code !== "ENOENT") throw e; }
    let scored = VARIANTS.filter(v => done.has(v.id)).map(v => done.get(v.id));
    for (let v of VARIANTS) {
      if (done.has(v.id)) continue;
      let s = {grid: GRID_HASH, scoredAt: new Date().toISOString(), ...scoreVariant(v, pooled)};
      await fs.appendFile(resultsFile, JSON.stringify(s) + "\n"); scored.push(s); done.set(v.id, s);
      let ranking = rankTable(scored);
      await atomicJson(path.join(out, "summary.json"), {scope: "SEALED 2024–2025 confirmation, run once. CONFIRMED = deeper dip at 15 min with corrected lower bound > 0", grid: GRID_HASH, tests: TESTS, variantsDone: scored.length, variantsTotal: VARIANTS.length, ranking});
      await writeProgress({phase: "scoring", stocksDone: symbols.length, stocksTotal: symbols.length, variantsDone: scored.length, variantsTotal: VARIANTS.length, last: v.id, ranking: ranking.slice(0, 24)}, true);
      console.log(JSON.stringify({variant: v.id, passedHorizons: s.passedHorizons, done: scored.length, total: VARIANTS.length}));
    }
    let ranking = rankTable(scored);
    await writeProgress({phase: "complete", stocksDone: symbols.length, stocksTotal: symbols.length, variantsDone: VARIANTS.length, variantsTotal: VARIANTS.length, ranking}, true);
    console.log("DONE. Results: " + resultsFile);
    console.table(ranking);
  }
}
