/**
 * HTF Sweep + CISD setups: a higher-timeframe liquidity sweep, then a change in state of delivery
 * (CISD) and a price-array entry on the chart timeframe, managed by a one-trade engine.
 *
 * Port of the open-source TradingView indicator "HTF Sweep CISD Setups" by Willy | WillyAlgoTrader
 * (v1.7.1, https://www.tradingview.com/script/M0FCXfZC-HTF-Sweep-CISD-Setups-WillyAlgoTrader/).
 * The script page names no licence; TradingView's default for open-source scripts is MPL 2.0, so
 * this file keeps the author's credit. Not ported: kill zones, news blocks, SMT, and drawing styles.
 *
 * Research display only. BUY / SELL mark where the model enters; they are not advice, not orders,
 * and not personalised. In this repository's own replays short-horizon signals of this kind
 * have not shown an edge.
 */
import type { ChartBar } from "./chart-intervals";

export type EntryAt = "obHL" | "obOpen" | "obMT" | "obXHL" | "obXC" | "fvgC" | "fvgCE" | "fvgO" | "ifO" | "ifCE" | "ifC" | "ifXHL" | "ifXC" | "brHL" | "brC" | "brXHL" | "brXC" | "uni";
export type StopAt = "piv" | "ob" | "cross" | "fvg" | "ifvg" | "brk";
export type Preset = "Conservative" | "Balanced" | "Aggressive" | "Scalping";
export type Options = {
  direction: "Both" | "Long only" | "Short only"; htfMinutes: number | "D" | "W" | "M" | null;
  pivotLen: number; maxWait: number; maxCtxAge: number; preBars: number; fvgLife: number; liqLookback: number;
  waitClose: boolean; sweepPrev: boolean; sweepBody: boolean; sweepAny: boolean; stPivot: boolean;
  atrLen: number; dispAtr: number; minFvgAtr: number; minRiskAtr: number; maxRiskAtr: number; stopBuffer: number;
  entryAt: EntryAt; stopAt: StopAt; slMode: "Structure" | "Wick-Anchored" | "ATR"; entryMode: "Limit" | "Market";
  reqPivot: boolean; preset: Preset; breakEven: boolean; intrabar: "Optimistic" | "Conservative"; costR: number;
  pendExpiry: number; skipStale: boolean; biasOnly: boolean; conflict: "Skip both" | "Follow HTF bias"; maxPerDay: number; firstSweepPerDay: boolean;
  tpMode: "Fixed R" | "Nearest HTF liquidity" | "First HTF liquidity >= min R:R"; minRR: number; pdMode: "Off" | "HTF range" | "Previous day"; pdCandles: number;
  pdLiq: boolean; noLiqFallback: boolean;
};
export const defaultOptions: Options = {
  direction: "Both", htfMinutes: null, pivotLen: 3, maxWait: 36, maxCtxAge: 120, preBars: 30, fvgLife: 120, liqLookback: 10,
  waitClose: false, sweepPrev: true, sweepBody: false, sweepAny: true, stPivot: false,
  atrLen: 14, dispAtr: 0.5, minFvgAtr: 0.1, minRiskAtr: 0.25, maxRiskAtr: 3, stopBuffer: 0,
  entryAt: "brC", stopAt: "piv", slMode: "Structure", entryMode: "Limit", reqPivot: true, preset: "Balanced",
  breakEven: true, intrabar: "Optimistic", costR: 0, pendExpiry: 60, skipStale: true, biasOnly: false,
  conflict: "Skip both", maxPerDay: 0, firstSweepPerDay: false, tpMode: "Fixed R", minRR: 1.5, pdMode: "Off", pdCandles: 4,
  pdLiq: true, noLiqFallback: true,
};
const PRESETS: Record<Preset, [number, number, number, number]> = {
  Conservative: [2.5, 1, 2, 4], Balanced: [1.5, 1, 2, 3], Aggressive: [1, 1.5, 2.5, 4], Scalping: [0.8, 0.8, 1.5, 2],
};
const MAX_REPLAY = 450;
const DAY = 86_400_000;
export const entryNames: Record<EntryAt, string> = {
  obHL: "Order Block High/Low", obOpen: "CISD / OB Open", obMT: "Order Block m.t.", obXHL: "Crossed Candle High/Low", obXC: "Crossed Candle Close",
  fvgC: "FVG Close", fvgCE: "FVG c.e.", fvgO: "FVG Open", ifO: "IFVG Open", ifCE: "IFVG c.e.", ifC: "IFVG Close", ifXHL: "Crossed Candle High/Low",
  ifXC: "Crossed Candle Close", brHL: "Breaker High/Low", brC: "Breaker Close", brXHL: "Crossed Candle High/Low", brXC: "Crossed Candle Close", uni: "Unicorn Close",
};
const family = (e: EntryAt) => e.startsWith("ob") ? "ob" : e.startsWith("fvg") ? "fvg" : e.startsWith("if") ? "ifvg" : e.startsWith("br") ? "brk" : "uni";

export type SignalEvent = {
  type: "order" | "buy" | "sell" | "tp1" | "tp2" | "tp3" | "stop" | "breakeven" | "cancel" | "reversal";
  index: number; timestamp: string; dir: 1 | -1; id: number; price: number; note: string; r?: number;
};
export type Zone = { top: number; bottom: number; from: number; kind: string };
export type Setup = {
  id: number; dir: 1 | -1; index: number; entry: number; stop: number; tp1: number; tp2: number; tp3: number; score: number; tags: string; market: boolean; entrySource: string; stopSource: string; tp3Source: string;
  /** The HTF level that was swept and the bar it was formed on. */ swept?: { price: number; bar: number };
  /** The extreme printed after the sweep (the structure anchor). */ extreme?: { price: number; bar: number };
  /** The PD array the entry comes from, and other arrays found. */ zone?: Zone | null; cisd?: { price: number; bar: number } | null;
};
export type HtfCandle = { o: number; h: number; l: number; c: number; start: number; startTime: string; sweptHigh: boolean; sweptLow: boolean; live: boolean };
export type Stage = "Waiting for an HTF trigger" | "Building a setup" | "Limit order waiting" | "Position open";
export type Result = {
  events: SignalEvent[]; setups: Setup[]; htfMinutes: number | "D" | "W" | "M"; bias: 1 | 0 | -1; stage: Stage; next: string;
  last: { dir: 1 | -1; index: number; score: number } | null;
  levels: { highs: number[]; lows: number[] };
  open: { dir: 1 | -1; entry: number; stop: number; tp1: number; tp2: number; tp3: number; be: boolean } | null;
  pending: { dir: 1 | -1; entry: number; stop: number } | null;
  stats: { trades: number; wins: number; losses: number; netR: number; avgR: number; profitFactor: number | null; last10: boolean[] };
  /** Recent HTF candles (oldest first); the last one is still forming. */
  htfCandles: HtfCandle[];
  /** Latest HTF change in state of delivery: an HTF close through the open of the last opposite run. */
  htfCisd: { dir: 1 | -1; price: number; candle: number } | null;
  /** When the forming HTF candle closes (ms since epoch), when it can be known. */
  htfCloseAt: number | null;
  /** High and low of the last closed HTF candle. */
  prevHtf: { h: number; l: number; hb: number; lb: number } | null;
  /** Plain-English panel lines, as TradingView's Sweep CISD dashboard shows them. */
  detail: { stage: string; next: string; lastEvent: string };
  config: { model: string; entry: string; stop: string; filters: string; pair: string };
  trade: { dir: 1 | -1; entry: number; stop: number; tp1: number; tp2: number; tp3: number; be: boolean; hit1: boolean; hit2: boolean; rr1: number; slPct: number } | null;
  pendingDetail: { dir: 1 | -1; entry: number; stop: number; tp1: number; barsLeft: number; since: number } | null;
  /** Bars the engine ran on, so bar indexes can be turned into "bars ago". */
  size: number;
  /** Untaken HTF highs (buy-side) and lows (sell-side) with the bar that formed them. */
  liquidity: { price: number; bar: number; side: "buy" | "sell" }[];
  /** Swept extremes, drawn while intact: `to` is the bar that traded through, or null while it holds. Up to 30. */
  sweptExtremes: { price: number; from: number; to: number | null; dir: 1 | -1 }[];
};

type Htf = { o: number; h: number; l: number; c: number; b: number; hb: number; lb: number };
const familyName: Record<string, string> = { ob: "OB / CISD", fvg: "FVG", ifvg: "IFVG", brk: "Breaker", uni: "Unicorn" };
const stopName: Record<StopAt, string> = { piv: "Sweep extreme", ob: "Order Block High/Low", cross: "Crossed Candle High/Low", fvg: "FVG Open", ifvg: "IFVG Close", brk: "Breaker High/Low" };
/** R in the original's format: sign, up to two decimals. */
export const fmtR = (r: number) => (Number.isNaN(r) ? "—" : (r >= 0 ? "+" : "") + String(Math.round(r * 100) / 100) + "R");
type Liq = { p: number; b: number; idx: number };
type Trig = { on: boolean; lvl: number; lvlBar: number; anchor: number };
type Ctx = {
  dir: 1 | -1; active: boolean; trigBar: number; createdBar: number; level: number; levelBar: number; anchor: number; ext: number; extBar: number; truncated: boolean;
  inRun: boolean; rOpen: number; rHigh: number; rLow: number; rMinC: number; rStart: number; rPH: number; rPL: number; rPC: number; rPBar: number;
  kOpen: number; kHigh: number; kLow: number; kMinC: number; kStart: number; kPH: number; kPL: number; kPC: number; kPBar: number;
  obX: boolean; obBar: number; xL: number; xC: number; fvg: boolean; fvgTop: number; fvgBot: number; fvgBar: number;
  ifvg: boolean; ifTop: number; ifBot: number; ixL: number; ixC: number; ifBar: number; ifXBar: number;
  brk: boolean; brBar: number; brXBar: number; brTop: number; brBot: number; brC: number; bxL: number; bxC: number;
  oTop: number[]; oBot: number[]; oBar: number[]; pvP: number[]; pvB: number[]; pvL: number[]; pvC: number[];
  /** Why no setup formed yet, in the original's words ("" when one formed). */ why: string;
};
const NA = Number.NaN, na = Number.isNaN;
const newCtx = (dir: 1 | -1): Ctx => ({
  dir, active: false, trigBar: NA, createdBar: NA, level: NA, levelBar: NA, anchor: NA, ext: NA, extBar: NA, truncated: false,
  inRun: false, rOpen: NA, rHigh: NA, rLow: NA, rMinC: NA, rStart: NA, rPH: NA, rPL: NA, rPC: NA, rPBar: NA,
  kOpen: NA, kHigh: NA, kLow: NA, kMinC: NA, kStart: NA, kPH: NA, kPL: NA, kPC: NA, kPBar: NA,
  obX: false, obBar: NA, xL: NA, xC: NA, fvg: false, fvgTop: NA, fvgBot: NA, fvgBar: NA,
  ifvg: false, ifTop: NA, ifBot: NA, ixL: NA, ixC: NA, ifBar: NA, ifXBar: NA,
  brk: false, brBar: NA, brXBar: NA, brTop: NA, brBot: NA, brC: NA, bxL: NA, bxC: NA,
  oTop: [], oBot: [], oBar: [], pvP: [], pvB: [], pvL: [], pvC: [], why: "",
});
const resetFound = (t: Ctx) => { t.obX = false; t.fvg = false; t.ifvg = false; t.brk = false; };

export function autoHtf(seconds: number): number | "D" | "W" | "M" {
  return seconds < 60 ? 5 : seconds <= 60 ? 15 : seconds <= 180 ? 30 : seconds <= 300 ? 60 : seconds <= 900 ? 240 : seconds <= 3600 ? "D" : seconds <= 14400 ? "W" : "M";
}
function bucket(ts: number, htf: number | "D" | "W" | "M"): number {
  if (typeof htf === "number") return Math.floor(ts / (htf * 60_000));
  if (htf === "D") return Math.floor(ts / DAY);
  if (htf === "W") return Math.floor((Math.floor(ts / DAY) + 3) / 7);
  const d = new Date(ts); return d.getUTCFullYear() * 12 + d.getUTCMonth();
}
const wilderAtr = (bars: readonly ChartBar[], len: number) => {
  const out: number[] = []; let rma = NA, sum = 0;
  bars.forEach((b, i) => {
    const tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close));
    if (i < len - 1) { sum += tr; out.push(NA); } else if (i === len - 1) { sum += tr; rma = sum / len; out.push(rma); } else { rma = (rma * (len - 1) + tr) / len; out.push(rma); }
  });
  return out;
};
const safeDiv = (a: number, b: number, fallback = 0) => b === 0 || na(a) || na(b) ? fallback : a / b;

export function computeHtfSweepCisd(bars: readonly ChartBar[], seconds: number, partial: Partial<Options> = {}): Result {
  const o: Options = { ...defaultOptions, ...partial };
  const htfSpec = o.htfMinutes ?? autoHtf(seconds);
  const n = bars.length, ts = bars.map(b => Date.parse(b.timestamp));
  const atr = wilderAtr(bars, o.atrLen), atrS = (i: number) => na(atr[i]) ? 0 : atr[i];
  const at = (arr: number[], i: number) => i >= 0 && i < arr.length ? arr[i] : NA;
  const H = bars.map(b => b.high), L = bars.map(b => b.low), C = bars.map(b => b.close), Op = bars.map(b => b.open);
  const [slMult, tp1m, tp2m, tp3m] = PRESETS[o.preset];
  const entryFam = family(o.entryAt), warm = Math.max(o.atrLen, 50);
  const events: SignalEvent[] = [], setups: Setup[] = [];
  const bull = newCtx(1), bear = newCtx(-1);
  const htfs: Htf[] = [], liqH: Liq[] = [], liqL: Liq[] = [];
  let cur: Htf | null = null, htfCount = 0, htfFirstDone = false, bias: 1 | 0 | -1 = 0;
  let bPrevDone = false, sPrevDone = false, bBodyDone = false, sBodyDone = false, accL = NA, accLBar = NA, accH = NA, accHBar = NA;
  let dayHi = NA, dayLo = NA, pdH = NA, pdL = NA, dayKey = NaN, bTrigDay = 0, sTrigDay = 0, setupsDay = 0;
  type Tr = { dir: 0 | 1 | -1; entry: number; sl: number; tp1: number; tp2: number; tp3: number; risk: number; bar: number; id: number; hit1: boolean; hit2: boolean; hit3: boolean; be: boolean };
  const tr: Tr = { dir: 0, entry: NA, sl: NA, tp1: NA, tp2: NA, tp3: NA, risk: NA, bar: NA, id: NA, hit1: false, hit2: false, hit3: false, be: false };
  const clear = () => { tr.dir = 0; tr.entry = NA; tr.sl = NA; tr.tp1 = NA; tr.tp2 = NA; tr.tp3 = NA; tr.bar = NA; tr.id = NA; tr.hit1 = tr.hit2 = tr.hit3 = tr.be = false; };
  let pendDir: 0 | 1 | -1 = 0, pendEntry = NA, pendSL = NA, pendTP1 = NA, pendTP2 = NA, pendTP3 = NA, pendBar = NA, pendId = NA, orderSeq = 0;
  const closed: { win: boolean; r: number }[] = [];
  let last: Result["last"] = null;
  const emit = (type: SignalEvent["type"], i: number, dir: 1 | -1, id: number, price: number, note = "", r?: number) => events.push({ type, index: i, timestamp: bars[i].timestamp, dir, id, price, note, r });
  const record = (win: boolean, r: number) => closed.push({ win, r });
  const tick = (p: number) => Math.abs(p) < 1 ? 0.0001 : 0.01, roundT = (x: number, p: number) => Math.round(x / tick(p)) * tick(p);

  const put = (t: Trig, lvl: number, lb: number, anch: number, dir: 1 | -1) => {
    if (!t.on || (dir === 1 ? lvl < t.lvl : lvl > t.lvl)) { t.lvl = lvl; t.lvlBar = lb; }
    t.anchor = t.on ? Math.min(t.anchor, anch) : anch; t.on = true;
  };
  const advance = (t: Ctx, bi: number, oo: number, h: number, l: number, c: number, h1: number, l1: number, c1: number, h2: number, l2: number, cnt: boolean, a: number) => {
    const disp = c - oo >= o.dispAtr * a;
    let newExt = false;
    if (cnt && (na(t.ext) || l < t.ext)) { t.ext = l; t.extBar = bi; newExt = true; }
    if (c < oo) {
      if (!t.inRun) { t.inRun = true; t.rOpen = oo; t.rHigh = h; t.rLow = l; t.rMinC = c; t.rStart = bi; t.rPH = h1; t.rPL = l1; t.rPC = c1; t.rPBar = bi - 1; }
      else { t.rHigh = Math.max(t.rHigh, h); t.rLow = Math.min(t.rLow, l); t.rMinC = Math.min(t.rMinC, c); }
    } else t.inRun = false;
    if (newExt) {
      t.kOpen = t.rOpen; t.kHigh = t.rHigh; t.kLow = t.rLow; t.kMinC = t.rMinC; t.kStart = t.rStart;
      t.kPH = t.rPH; t.kPL = t.rPL; t.kPC = t.rPC; t.kPBar = t.rPBar; resetFound(t);
    } else if (t.inRun && t.rStart === t.kStart) { t.kMinC = t.rMinC; t.kLow = t.rLow; }
    if (!na(l2) && h < l2 && l2 - h >= o.minFvgAtr * a) { t.oTop.push(l2); t.oBot.push(h); t.oBar.push(bi - 1); }
    for (let j = t.oTop.length - 1; j >= 0; j--) {
      const top = t.oTop[j], ob = t.oBar[j]; let rm = false;
      const inWin = cnt && !na(t.extBar) && bi >= t.extBar;
      if (c > top && inWin && disp) { t.ifvg = true; t.ifXBar = bi; t.ifTop = top; t.ifBot = t.oBot[j]; t.ixL = l; t.ixC = c; t.ifBar = ob - 1; rm = true; }
      else if (c > top && !inWin) rm = true; else if (bi - ob > o.fvgLife) rm = true;
      if (rm) { t.oTop.splice(j, 1); t.oBot.splice(j, 1); t.oBar.splice(j, 1); }
    }
    if (cnt && !na(t.extBar) && bi >= t.extBar) {
      if (t.obX && c < t.kLow) t.obX = false;
      if (t.ifvg && c < t.ifBot) t.ifvg = false;
      if (t.brk && !na(t.brBot) && c < t.brBot) t.brk = false;
      if (!t.obX && !na(t.kOpen) && c > t.kOpen && disp) { t.obX = true; t.obBar = bi; t.xL = l; t.xC = c; }
      if (bi - 2 >= t.extBar && !na(h2) && l > h2 && l - h2 >= o.minFvgAtr * a) { t.fvg = true; t.fvgTop = l; t.fvgBot = h2; t.fvgBar = bi - 1; }
      else if (t.fvg && c < t.fvgBot) t.fvg = false;
      if (!t.brk) {
        let lv = NA, zb = NA, zc = NA, zx = NA;
        if (o.reqPivot) {
          for (let j = t.pvP.length - 1; j >= 0; j--) {
            const pb = t.pvB[j];
            if (pb < t.extBar && pb + o.pivotLen <= bi) { lv = t.pvP[j]; zb = t.pvL[j]; zc = t.pvC[j]; zx = pb; break; }
          }
        } else { lv = t.kPH; zb = t.kPL; zc = t.kPC; zx = t.kPBar; }
        if (!na(lv) && c > lv && disp) { t.brk = true; t.brXBar = bi; t.brBar = zx; t.brTop = lv; t.brBot = zb; t.brC = zc; t.bxL = l; t.bxC = c; }
      }
    }
  };
  const feed = (t: Ctx, bi: number) => {
    const a = atrS(bi), d = t.dir;
    const v = (arr: number[], k: number) => at(arr, k);
    if (d === 1) advance(t, bi, Op[bi], H[bi], L[bi], C[bi], v(H, bi - 1), v(L, bi - 1), v(C, bi - 1), v(H, bi - 2), v(L, bi - 2), bi >= t.anchor, a);
    else advance(t, bi, -Op[bi], -L[bi], -H[bi], -C[bi], -v(L, bi - 1), -v(H, bi - 1), -v(C, bi - 1), -v(L, bi - 2), -v(H, bi - 2), bi >= t.anchor, a);
  };
  const scanLiq = (arr: Liq[], isHigh: boolean, i: number): [number, number] => {
    let sw = NA, swB = NA;
    for (let j = arr.length - 1; j >= 0; j--) {
      const q = arr[j];
      if (htfCount - q.idx >= o.liqLookback) arr.splice(j, 1);
      else if (isHigh ? H[i] > q.p : L[i] < q.p) { if (na(sw) || (isHigh ? q.p > sw : q.p < sw)) { sw = q.p; swB = q.b; } arr.splice(j, 1); }
    }
    return [sw, swB];
  };

  for (let i = 0; i < n; i++) {
    const key = bucket(ts[i], htfSpec), prevKey = i > 0 ? bucket(ts[i - 1], htfSpec) : NaN;
    const newHtf = cur === null || key !== prevKey;
    const bt: Trig = { on: false, lvl: NA, lvlBar: NA, anchor: NA }, st: Trig = { on: false, lvl: NA, lvlBar: NA, anchor: NA };
    const dk = Math.floor(ts[i] / DAY), newDay = dk !== dayKey; dayKey = dk;
    if (newDay || na(dayHi)) { pdH = dayHi; pdL = dayLo; dayHi = H[i]; dayLo = L[i]; } else { dayHi = Math.max(dayHi, H[i]); dayLo = Math.min(dayLo, L[i]); }
    const pL = o.pivotLen;
    if (i >= 2 * pL) {
      const p = i - pL; let hi = true, lo = true;
      for (let k = p - pL; k <= p + pL; k++) { if (k === p) continue; if (H[k] >= H[p]) hi = false; if (L[k] <= L[p]) lo = false; }
      const addPivot = (t: Ctx, price: number, lw: number, cl: number) => { t.pvP.push(price); t.pvB.push(p); t.pvL.push(lw); t.pvC.push(cl); if (t.pvP.length > 40) { t.pvP.shift(); t.pvB.shift(); t.pvL.shift(); t.pvC.shift(); } };
      if (hi) addPivot(bull, H[p], L[p], C[p]);
      if (lo) addPivot(bear, -L[p], -H[p], -C[p]);
    }
    if (newHtf) {
      if (cur && htfFirstDone) {
        const p = htfs.at(-1);
        if (p) {
          if (o.waitClose) {
            if (o.sweepPrev && cur.l < p.l) put(bt, p.l, p.lb, cur.b, 1);
            if (o.sweepPrev && cur.h > p.h) put(st, p.h, p.hb, cur.b, -1);
            if (o.sweepBody && cur.l < p.l && cur.c > Math.min(p.o, p.c) && cur.c <= Math.max(p.o, p.c)) put(bt, p.l, p.lb, cur.b, 1);
            if (o.sweepBody && cur.h > p.h && cur.c < Math.max(p.o, p.c) && cur.c >= Math.min(p.o, p.c)) put(st, p.h, p.hb, cur.b, -1);
            if (o.sweepAny && !na(accL)) put(bt, accL, accLBar, cur.b, 1);
            if (o.sweepAny && !na(accH)) put(st, accH, accHBar, cur.b, -1);
          }
          if (o.stPivot && htfs.length > 1) {
            const p2 = htfs[htfs.length - 2];
            if (p.l < p2.l && p.l < cur.l) put(bt, p.l, p.lb, p.b, 1);
            if (p.h > p2.h && p.h > cur.h) put(st, p.h, p.hb, p.b, -1);
          }
          if (cur.c > p.h) bias = 1; else if (cur.c < p.l) bias = -1; else if (cur.l < p.l && cur.c > p.l) bias = 1; else if (cur.h > p.h && cur.c < p.h) bias = -1;
        }
        htfs.push(cur); if (htfs.length > 300) htfs.shift();
        htfCount += 1; liqH.push({ p: cur.h, b: cur.hb, idx: htfCount }); liqL.push({ p: cur.l, b: cur.lb, idx: htfCount });
      }
      if (cur) htfFirstDone = true;
      cur = { o: Op[i], h: H[i], l: L[i], c: C[i], b: i, hb: i, lb: i };
      bPrevDone = sPrevDone = bBodyDone = sBodyDone = false; accL = NA; accH = NA;
    } else if (cur) {
      if (H[i] > cur.h) { cur.h = H[i]; cur.hb = i; }
      if (L[i] < cur.l) { cur.l = L[i]; cur.lb = i; }
      cur.c = C[i];
    }
    if (!o.waitClose && htfs.length > 0 && cur) {
      const p = htfs[htfs.length - 1];
      if (o.sweepPrev && !bPrevDone && L[i] < p.l) { put(bt, p.l, p.lb, i, 1); bPrevDone = true; }
      if (o.sweepPrev && !sPrevDone && H[i] > p.h) { put(st, p.h, p.hb, i, -1); sPrevDone = true; }
      if (o.sweepBody && !bBodyDone && cur.l < p.l && C[i] > Math.min(p.o, p.c) && C[i] <= Math.max(p.o, p.c)) { put(bt, p.l, p.lb, cur.lb, 1); bBodyDone = true; }
      if (o.sweepBody && !sBodyDone && cur.h > p.h && C[i] < Math.max(p.o, p.c) && C[i] >= Math.min(p.o, p.c)) { put(st, p.h, p.hb, cur.hb, -1); sBodyDone = true; }
    }
    const [swL, swLB] = scanLiq(liqL, false, i), [swH, swHB] = scanLiq(liqH, true, i);
    if (!na(swL)) { if (o.waitClose) { if (na(accL) || swL < accL) { accL = swL; accLBar = swLB; } } else if (o.sweepAny) put(bt, swL, swLB, i, 1); }
    if (!na(swH)) { if (o.waitClose) { if (na(accH) || swH > accH) { accH = swH; accHBar = swHB; } } else if (o.sweepAny) put(st, swH, swHB, i, -1); }

    if (newDay) { bTrigDay = 0; sTrigDay = 0; setupsDay = 0; }
    const proc = (t: Ctx, tg: Trig, allowed: boolean) => {
      if (!tg.on || !allowed) return false;
      const lvT = t.dir * tg.lvl;
      if (!t.active) {
        Object.assign(t, { active: true, trigBar: i, createdBar: i, truncated: false, level: lvT, levelBar: tg.lvlBar, anchor: tg.anchor, ext: NA, extBar: NA, inRun: false, rOpen: NA, rStart: NA, kOpen: NA, kHigh: NA, kLow: NA, kMinC: NA, kStart: NA, kPH: NA, kPL: NA, kPC: NA, kPBar: NA });
        t.oTop.length = 0; t.oBot.length = 0; t.oBar.length = 0; resetFound(t); t.why = ""; return true;
      }
      t.trigBar = i; if (lvT < t.level) { t.level = lvT; t.levelBar = tg.lvlBar; }
      return false;
    };
    const bStarted = proc(bull, bt, o.direction !== "Short only" && (!o.firstSweepPerDay || bTrigDay === 0));
    const sStarted = proc(bear, st, o.direction !== "Long only" && (!o.firstSweepPerDay || sTrigDay === 0));
    if (bStarted) bTrigDay++; if (sStarted) sTrigDay++;
    for (const [t, started] of [[bull, bStarted], [bear, sStarted]] as const) {
      if (!t.active) continue;
      if (started) {
        if (Math.max(i - t.anchor, 0) + o.preBars > MAX_REPLAY) t.truncated = true;
        const k = Math.max(0, Math.min(Math.max(i - t.anchor, 0) + o.preBars, MAX_REPLAY, i - 2));
        for (let q = k; q >= 0; q--) feed(t, i - q);
      } else feed(t, i);
      if (i - t.trigBar > o.maxWait || i - t.createdBar > o.maxCtxAge) t.active = false;
    }

    // ── trade engine: management of the open trade and the pending limit order ──
    const beAtStart = tr.be, effSL = tr.sl;
    const can = tr.dir !== 0 && !na(tr.bar) && i > tr.bar;
    const slRaw = can && (tr.dir === 1 ? L[i] <= effSL : H[i] >= effSL);
    const hit = (lvl: number) => can && (tr.dir === 1 ? H[i] >= lvl : L[i] <= lvl);
    const gapSl = can && (tr.dir === 1 ? Op[i] <= effSL : Op[i] >= effSL), gapTp = can && (tr.dir === 1 ? Op[i] >= tr.tp1 : Op[i] <= tr.tp1);
    const slFirst = slRaw && (gapSl || (o.intrabar === "Conservative" && !gapTp));
    const t1 = hit(tr.tp1) && !tr.hit1 && !slFirst, t2 = hit(tr.tp2) && !tr.hit2 && !slFirst, t3 = hit(tr.tp3) && !tr.hit3 && !slFirst;
    const dirNow = tr.dir, idNow = tr.id;
    if (t1) tr.hit1 = true; if (t2) tr.hit2 = true; if (t3) tr.hit3 = true;
    let beNow = false;
    if (o.breakEven && t1 && !tr.be && tr.dir !== 0) { tr.sl = tr.entry; tr.be = true; beNow = true; }
    const snap = { entry: tr.entry, tp1: tr.tp1, tp2: tr.tp2, tp3: tr.tp3, risk: tr.risk };
    const tp3Close = hit(snap.tp3) && !slFirst;
    const beyond = tr.dir === 1 ? C[i] <= effSL : C[i] >= effSL;
    const closeBySl = slRaw && !tp3Close && (slFirst || !t1 || beyond);
    if (dirNow !== 0) {
      if (t1) emit("tp1", i, dirNow, idNow, snap.tp1, "TP1");
      if (t2) emit("tp2", i, dirNow, idNow, snap.tp2, "TP2");
      if (beNow) emit("breakeven", i, dirNow, idNow, snap.entry, "Stop moved to entry");
      if (tp3Close || closeBySl) {
        const px = tp3Close ? (dirNow === 1 ? Math.max(Op[i], snap.tp3) : Math.min(Op[i], snap.tp3)) : (dirNow === 1 ? Math.min(Op[i], effSL) : Math.max(Op[i], effSL));
        const r = safeDiv(dirNow * (px - snap.entry), snap.risk) - o.costR, win = tr.hit1;
        if (tp3Close) emit("tp3", i, dirNow, idNow, px, "TP3", r); else emit("stop", i, dirNow, idNow, px, beAtStart ? "Stopped at break-even" : "Stopped out", r);
        record(win, r); clear();
      }
    }
    if (pendDir !== 0 && tr.dir === 0 && i > pendBar) {
      const touched = pendDir === 1 ? L[i] <= pendEntry : H[i] >= pendEntry;
      const tp1Before = pendDir === 1 ? H[i] >= pendTP1 : L[i] <= pendTP1;
      if (i - pendBar > o.pendExpiry) { emit("cancel", i, pendDir, pendId, pendEntry, "Limit expired"); pendDir = 0; }
      else if (touched) {
        const fill = pendDir === 1 ? Math.min(Op[i], pendEntry) : Math.max(Op[i], pendEntry), d = pendDir;
        tr.dir = d; tr.entry = fill; tr.sl = pendSL; tr.tp1 = pendTP1; tr.tp2 = pendTP2; tr.tp3 = pendTP3; tr.risk = Math.abs(fill - pendSL); tr.bar = i; tr.id = pendId; tr.hit1 = tr.hit2 = tr.hit3 = tr.be = false;
        emit(d === 1 ? "buy" : "sell", i, d, pendId, fill, fill !== pendEntry ? "Limit filled (gap fill)" : "Limit filled"); pendDir = 0;
        const gapStop = d * (fill - tr.sl) <= 0, touchStop = d === 1 ? L[i] <= tr.sl : H[i] >= tr.sl, closeStop = d === 1 ? C[i] <= tr.sl : C[i] >= tr.sl;
        if (gapStop || (o.intrabar === "Conservative" ? touchStop : closeStop)) {
          const r = (gapStop ? 0 : safeDiv(d * (tr.sl - fill), tr.risk)) - o.costR;
          emit("stop", i, d, tr.id, gapStop ? fill : tr.sl, "Stopped on the fill bar", r); record(false, r); clear();
        }
      } else if (tp1Before) { emit("cancel", i, pendDir, pendId, pendEntry, "TP1 reached before fill"); pendDir = 0; }
    }

    // ── signals ──
    const canForm = i >= warm && (o.maxPerDay === 0 || setupsDay < o.maxPerDay);
    const tryCtx = (t: Ctx) => {
      if (!t.active) return null;
      if (!canForm) { t.why = i < warm ? "Warming up" : "Blocked: daily signal cap reached"; return null; }
      if (o.biasOnly && bias !== t.dir) { t.why = "Blocked: against HTF bias"; return null; }
      if (na(t.extBar)) { t.why = "Tracking structure"; return null; }
      const d = t.dir, a = atrS(i), cT = d * C[i], lT = d === 1 ? L[i] : -H[i];
      let uni = false, uTop = NA;
      if (t.brk && t.fvg) { const ovT = Math.min(t.brTop, t.fvgTop), ovB = Math.max(t.brBot, t.fvgBot); if (ovT > ovB) { uni = true; uTop = ovT; } }
      const entries: Record<EntryAt, number> = {
        obHL: t.obX ? t.kHigh : NA, obOpen: t.obX ? t.kOpen : NA, obMT: t.obX ? (t.kOpen + t.kMinC) / 2 : NA, obXHL: t.obX ? t.xL : NA, obXC: t.obX ? t.xC : NA,
        fvgC: t.fvg ? t.fvgTop : NA, fvgCE: t.fvg ? (t.fvgTop + t.fvgBot) / 2 : NA, fvgO: t.fvg ? t.fvgBot : NA,
        ifO: t.ifvg ? t.ifTop : NA, ifCE: t.ifvg ? (t.ifTop + t.ifBot) / 2 : NA, ifC: t.ifvg ? t.ifBot : NA, ifXHL: t.ifvg ? t.ixL : NA, ifXC: t.ifvg ? t.ixC : NA,
        brHL: t.brk ? t.brTop : NA, brC: t.brk ? t.brC : NA, brXHL: t.brk ? t.bxL : NA, brXC: t.brk ? t.bxC : NA, uni: uni ? uTop : NA,
      };
      const e = entries[o.entryAt];
      if (na(e)) { t.why = "Waiting: " + familyName[entryFam]; return null; }
      const xl = entryFam === "ifvg" ? (t.ifvg ? t.ixL : NA) : entryFam === "brk" ? (t.brk ? t.bxL : NA) : (t.obX ? t.xL : NA);
      const stops: Record<StopAt, number> = { piv: t.ext, ob: t.obX ? t.kLow : NA, cross: xl, fvg: t.fvg ? t.fvgBot : NA, ifvg: t.ifvg ? t.ifBot : NA, brk: t.brk ? t.brBot : NA };
      let s = stops[o.stopAt], stopSource = o.stopAt === "piv" ? "Sweep extreme" : o.stopAt;
      if (na(s)) { s = t.ext; stopSource = "Sweep extreme (fallback)"; }
      s -= o.stopBuffer * a;
      const cb = entryFam === "ob" ? t.obBar : entryFam === "fvg" ? (t.fvg ? t.fvgBar + 1 : NA) : entryFam === "ifvg" ? t.ifXBar : entryFam === "brk" ? t.brXBar : (t.brk && t.fvg ? Math.max(t.brXBar, t.fvgBar + 1) : NA);
      if (o.skipStale && o.entryMode === "Limit" && !na(cb)) {
        const nb = Math.min(i - cb - 1, 400);
        for (let q = 1; q <= nb; q++) if ((d === 1 ? L[i - q] : -H[i - q]) <= e) { t.why = "Skipped: entry already traded"; return null; }
      }
      if (o.slMode === "Structure" && !(!na(s) && e > s && cT > s)) { t.why = "Blocked: price beyond structure stop"; return null; }
      const market = o.entryMode === "Market" || cT <= e, en0 = market ? cT : e;
      const sl0 = o.slMode === "Wick-Anchored" ? Math.min(lT - a * 0.25, en0 - a * 0.5) : o.slMode === "ATR" ? en0 - a * slMult : s;
      const risk = en0 - sl0, riskA = safeDiv(risk, a);
      if (!(risk > 0 && cT > sl0) || a <= 0 || (o.minRiskAtr > 0 && riskA < o.minRiskAtr) || (o.maxRiskAtr > 0 && riskA > o.maxRiskAtr)) {
        t.why = !(risk > 0 && cT > sl0) ? "Blocked: price beyond stop" : a <= 0 ? "No data: ATR unavailable"
          : o.minRiskAtr > 0 && riskA < o.minRiskAtr ? "Blocked: risk " + (Math.round(riskA * 100) / 100) + " ATR < min " + o.minRiskAtr : "Blocked: risk " + (Math.round(riskA * 100) / 100) + " ATR > max " + o.maxRiskAtr;
        return null;
      }
      let tp1 = en0 + risk * tp1m, tp2 = en0 + risk * tp2m, tp3 = en0 + risk * tp3m, tp3Source = tp3m + "R", tags = "";
      let rH = NA, rL = NA;
      if (o.pdMode === "Previous day") { rH = pdH; rL = pdL; }
      else if (cur) { rH = cur.h; rL = cur.l; const m = Math.min(o.pdCandles - 1, htfs.length); for (let q = htfs.length - m; q < htfs.length; q++) { rH = Math.max(rH, htfs[q].h); rL = Math.min(rL, htfs[q].l); } }
      let pdGood = false;
      if (!na(rH) && !na(rL)) { pdGood = en0 < d * (rH + rL) / 2; if (pdGood) tags = d === 1 ? "Discount" : "Premium"; }
      if (o.pdMode !== "Off" && !pdGood) { t.why = "Blocked: entry not in " + (d === 1 ? "discount" : "premium"); return null; }
      if (o.tpMode !== "Fixed R") {
        const cands: [number, string][] = [];
        for (const q of d === 1 ? liqH : liqL) { const v = d * q.p; if (v > en0) cands.push([v, d === 1 ? "HTF high" : "HTF low"]); }
        if (o.pdLiq) { const pv = d === 1 ? (dayHi <= pdH ? pdH : NA) : (dayLo >= pdL ? -pdL : NA); if (!na(pv) && pv > en0) cands.push([pv, d === 1 ? "PDH" : "PDL"]); }
        cands.sort((x, y) => x[0] - y[0]);
        const pick = cands.find(([v]) => o.tpMode === "Nearest HTF liquidity" || (safeDiv(v - en0, risk) >= o.minRR && v > tp1));
        const rr = pick ? safeDiv(pick[0] - en0, risk) : NA;
        if (pick && rr >= o.minRR && pick[0] > tp1) { tp3 = pick[0]; tp2 = (tp1 + tp3) / 2; tp3Source = `${pick[1]} ${rr.toFixed(1)}R`; tags += (tags ? " · " : "") + `DOL ${rr.toFixed(1)}R`; }
        else if (cands.length === 0 && o.noLiqFallback) tp3Source = `${tp3m}R (no liquidity)`;
        else { t.why = !pick ? "Blocked: no liquidity ≥ " + o.minRR + "R beyond TP1" : "Blocked: DOL " + rr.toFixed(1) + "R < min " + o.minRR + "R or inside TP1"; return null; }
      }
      if (t.truncated) tags += (tags ? " · " : "") + "partial history";
      const en = roundT(en0, en0), sl = roundT(sl0, en0);
      tp1 = roundT(tp1, en0); tp2 = roundT(tp2, en0); tp3 = roundT(tp3, en0);
      if (!(sl < en && en < tp1 && tp1 < tp2 && tp2 < tp3)) { t.why = "Blocked: levels collapse after tick rounding"; return null; }
      const score = (t.obX ? 15 : 0) + (t.fvg ? 15 : 0) + (t.ifvg ? 15 : 0) + (t.brk ? 15 : 0) + (uni ? 10 : 0) + (bias === d ? 10 : 0) + (pdGood ? 10 : 0);
      const fresh = tr.dir === -d && tr.bar === i, acc = d !== tr.dir && d !== pendDir && !fresh;
      t.why = acc ? "" : fresh ? "Ignored: opposite trade opened this bar" : "Ignored: same-direction trade or order open";
      t.active = false;
      const real = (v: number) => d * v;
      const box = (top: number, bot: number, from: number, kind: string): Zone | null => na(top) || na(bot) || na(from) ? null : { top: Math.max(real(top), real(bot)), bottom: Math.min(real(top), real(bot)), from, kind };
      const zone = entryFam === "ob" ? (t.obX ? box(t.kHigh, t.kLow, t.kStart, "Order Block") : null) : entryFam === "fvg" ? (t.fvg ? box(t.fvgTop, t.fvgBot, t.fvgBar - 1, "FVG") : null)
        : entryFam === "ifvg" ? (t.ifvg ? box(t.ifTop, t.ifBot, t.ifBar, "IFVG") : null) : entryFam === "brk" ? (t.brk ? box(t.brTop, t.brBot, t.brBar, "Breaker") : null)
        : (uni ? box(uTop, Math.max(t.brBot, t.fvgBot), Math.min(t.brBar, t.fvgBar - 1), "Unicorn") : null);
      const place = { swept: { price: real(t.level), bar: t.levelBar }, extreme: { price: real(t.ext), bar: t.extBar }, zone, cisd: !na(t.kOpen) && !na(t.kStart) ? { price: real(t.kOpen), bar: t.kStart } : null };
      return { d, en: d * en, sl: d * sl, tp1: d * tp1, tp2: d * tp2, tp3: d * tp3, score, tags, market, acc, entrySource: market ? (o.entryMode === "Market" ? "Market" : "Market (limit already traded)") : entryNames[o.entryAt], stopSource, tp3Source, place };
    };
    const bp = tryCtx(bull), sp = tryCtx(bear);
    if (bp?.acc && sp?.acc) {
      if (o.conflict === "Follow HTF bias" && bias === 1) sp.acc = false; else if (o.conflict === "Follow HTF bias" && bias === -1) bp.acc = false; else { bp.acc = false; sp.acc = false; bull.why = bear.why = "Skipped: long & short on the same bar"; }
    }
    const sig = bp?.acc ? bp : sp?.acc ? sp : null;
    if (sig) {
      setupsDay++;
      const d = sig.d as 1 | -1;
      if (tr.dir !== 0 && sig.d === -tr.dir) {
        const r = safeDiv(tr.dir * (C[i] - tr.entry), tr.risk) - o.costR;
        emit("reversal", i, tr.dir as 1 | -1, tr.id, C[i], "Closed on an opposite signal", r); record(tr.hit1, r); clear();
      }
      if (pendDir === -d) { emit("cancel", i, d === 1 ? -1 : 1, pendId, pendEntry, "Opposite signal"); pendDir = 0; }
      if (tr.dir === 0) {
        const id = ++orderSeq; last = { dir: d, index: i, score: sig.score };
        const risk = d * (sig.en - sig.sl);
        const setup: Setup = { id, dir: d, index: i, entry: sig.en, stop: sig.sl, tp1: sig.tp1, tp2: sig.tp2, tp3: sig.tp3, score: sig.score, tags: sig.tags, market: sig.market, entrySource: sig.entrySource, stopSource: sig.stopSource, tp3Source: sig.tp3Source, ...sig.place };
        if (sig.market && risk > 0) {
          tr.dir = d; tr.entry = sig.en; tr.sl = sig.sl; tr.tp1 = sig.tp1; tr.tp2 = sig.tp2; tr.tp3 = sig.tp3; tr.risk = Math.abs(sig.en - sig.sl); tr.bar = i; tr.id = id; tr.hit1 = tr.hit2 = tr.hit3 = tr.be = false;
          emit(d === 1 ? "buy" : "sell", i, d, id, sig.en, sig.entrySource); setups.push(setup);
        } else if (risk > 0) {
          pendDir = d; pendEntry = sig.en; pendSL = sig.sl; pendTP1 = sig.tp1; pendTP2 = sig.tp2; pendTP3 = sig.tp3; pendBar = i; pendId = id;
          emit("order", i, d, id, sig.en, `${d === 1 ? "Buy" : "Sell"} limit placed @ ${entryNames[o.entryAt]}`); setups.push(setup);
        }
      }
    }
  }

  const wins = closed.filter(c => c.win).length, gw = closed.reduce((s, c) => s + Math.max(c.r, 0), 0), gl = closed.reduce((s, c) => s + Math.max(-c.r, 0), 0), netR = closed.reduce((s, c) => s + c.r, 0);
  const active = bull.active || bear.active;
  const stage: Stage = tr.dir !== 0 ? "Position open" : pendDir !== 0 ? "Limit order waiting" : active ? "Building a setup" : "Waiting for an HTF trigger";
  const c0 = bull.active ? bull : bear.active ? bear : null;
  const fmtP = (p: number) => (Math.abs(p) < 1 ? p.toFixed(4) : p.toFixed(2));
  const htfLabel = typeof htfSpec === "number" ? (htfSpec >= 60 ? htfSpec / 60 + "h" : htfSpec + "m") : htfSpec;
  const ltfLabel = seconds < 60 ? seconds + "s" : seconds < 3600 ? seconds / 60 + "m" : seconds < 86400 ? seconds / 3600 + "h" : seconds < 604800 ? "D" : seconds < 2592000 ? "W" : "M";
  // HTF candles (closed + forming) with sweep flags, and the latest HTF CISD across them.
  const all: Htf[] = cur ? [...htfs, cur] : [...htfs];
  const htfCandles: HtfCandle[] = all.slice(-9).map((q, k, arr) => {
    const gi = all.length - arr.length + k, prev = all[gi - 1];
    return { o: q.o, h: q.h, l: q.l, c: q.c, start: q.b, startTime: bars[q.b]?.timestamp ?? "", sweptHigh: !!prev && q.h > prev.h, sweptLow: !!prev && q.l < prev.l, live: q === cur };
  });
  let htfCisd: Result["htfCisd"] = null, downOpen = NA, upOpen = NA;
  all.forEach((q, k) => {
    if (q.c < q.o) { if (k === 0 || !(all[k - 1].c < all[k - 1].o)) downOpen = q.o; }
    else if (q.c > q.o) { if (k === 0 || !(all[k - 1].c > all[k - 1].o)) upOpen = q.o; }
    if (!na(downOpen) && q.c > downOpen && q.c > q.o) { htfCisd = { dir: 1, price: downOpen, candle: k - all.length }; downOpen = NA; }
    else if (!na(upOpen) && q.c < upOpen && q.c < q.o) { htfCisd = { dir: -1, price: upOpen, candle: k - all.length }; upOpen = NA; }
  });
  const lastTs = n ? ts[n - 1] : NaN;
  const htfCloseAt = !n ? null : typeof htfSpec === "number" ? (bucket(lastTs, htfSpec) + 1) * htfSpec * 60_000 : htfSpec === "D" ? (Math.floor(lastTs / DAY) + 1) * DAY : null;
  const prevHtfC = htfs.at(-1);
  // Last event, worded as the original's dashboard (TP1 / TP2 / break-even moves are not "last events" there).
  const evName = (e: SignalEvent) => e.type === "order" ? (e.dir === 1 ? "Long" : "Short") + " limit placed @ " + fmtP(e.price)
    : e.type === "buy" || e.type === "sell" ? (e.note.startsWith("Limit") ? "Limit filled @ " + fmtP(e.price) : (e.dir === 1 ? "Long" : "Short") + " market @ " + fmtP(e.price))
    : e.type === "tp3" ? "TP3 " + fmtR(e.r ?? 0) : e.type === "stop" ? (e.note === "Stopped on the fill bar" ? "Stopped on the fill bar " : e.note === "Stopped at break-even" ? "BE stop " : "SL ") + fmtR(e.r ?? 0)
    : e.type === "cancel" ? "Order cancelled · " + e.note : e.type === "reversal" ? "Reversal close " + fmtR(e.r ?? 0) : "";
  const lastE = [...events].reverse().find(e => e.type !== "tp1" && e.type !== "tp2" && e.type !== "breakeven");
  const waitingFor = familyName[entryFam];
  const cc = bull.active && (!bear.active || bull.trigBar >= bear.trigBar) ? bull : bear.active ? bear : null;
  const stageText = tr.dir !== 0 ? (tr.dir === 1 ? "LONG" : "SHORT") + " · position open" + (tr.hit2 ? " · TP2 ✓" : tr.hit1 ? " · TP1 ✓" : "")
    : pendDir !== 0 ? (pendDir === 1 ? "LONG" : "SHORT") + " LIMIT · waiting for entry"
    : cc ? (cc.dir === 1 ? "Sell-side swept @ " : "Buy-side swept @ ") + fmtP(cc.dir * cc.level) + " → " + (cc.dir === 1 ? "long" : "short") + " setup"
    : "Waiting for HTF trigger";
  const filterState = "Open";
  const nextText = tr.dir !== 0 ? "Next: " + (!tr.hit1 ? "TP1 " + fmtP(tr.tp1) + (o.breakEven ? " (then stop → entry)" : "") : !tr.hit2 ? "TP2 " + fmtP(tr.tp2) : "TP3 " + fmtP(tr.tp3)) + " · stop " + fmtP(tr.sl) + (tr.be ? " (BE)" : "")
    : pendDir !== 0 ? "Entry " + fmtP(pendEntry) + " · " + Math.max(0, o.pendExpiry - (n - 1 - pendBar)) + " bars left · cancels at TP1 " + fmtP(pendTP1)
    : cc ? (cc.why === "" ? "Tracking structure" : cc.why) : "Filters: " + filterState;
  const sweptExtremes: Result["sweptExtremes"] = [];
  for (const st of setups.slice(-30)) {
    if (!st.extreme || na(st.extreme.price) || na(st.extreme.bar)) continue;
    let to: number | null = null;
    for (let q = st.extreme.bar + 1; q < n; q++) if (st.dir === 1 ? L[q] < st.extreme.price : H[q] > st.extreme.price) { to = q; break; }
    sweptExtremes.push({ price: st.extreme.price, from: st.extreme.bar, to, dir: st.dir });
  }
  return {
    size: n, sweptExtremes,
    liquidity: [...liqH.map(q => ({ price: q.p, bar: q.b, side: "buy" as const })), ...liqL.map(q => ({ price: q.p, bar: q.b, side: "sell" as const }))],
    htfCandles, htfCisd, htfCloseAt,
    prevHtf: prevHtfC ? { h: prevHtfC.h, l: prevHtfC.l, hb: prevHtfC.hb, lb: prevHtfC.lb } : null,
    detail: { stage: stageText, next: nextText, lastEvent: lastE ? evName(lastE) + " (" + (n - 1 - lastE.index) + ")" : "—" },
    config: {
      model: waitingFor + " · " + entryNames[o.entryAt], entry: o.entryMode, stop: o.slMode === "Structure" ? "Structure · " + stopName[o.stopAt] : o.slMode,
      filters: filterState, pair: ltfLabel + " → " + htfLabel,
    },
    trade: tr.dir === 0 ? null : { dir: tr.dir, entry: tr.entry, stop: tr.sl, tp1: tr.tp1, tp2: tr.tp2, tp3: tr.tp3, be: tr.be, hit1: tr.hit1, hit2: tr.hit2, rr1: safeDiv(Math.abs(tr.tp1 - tr.entry), tr.risk), slPct: safeDiv(Math.abs(tr.entry - tr.sl), tr.entry) * 100 },
    pendingDetail: pendDir === 0 ? null : { dir: pendDir, entry: pendEntry, stop: pendSL, tp1: pendTP1, barsLeft: Math.max(0, o.pendExpiry - (n - 1 - pendBar)), since: n - 1 - pendBar },
    events, setups, htfMinutes: htfSpec, bias, stage, last,
    next: stage === "Position open" ? "Manage the open trade (TP1, stop, break-even)" : stage === "Limit order waiting" ? "Wait for the limit to fill or cancel" : c0 ? (c0.dir === 1 ? "Sell-side swept: looking for a long setup" : "Buy-side swept: looking for a short setup") : "Wait for a sweep of an HTF high or low",
    levels: { highs: liqH.map(q => q.p), lows: liqL.map(q => q.p) },
    open: tr.dir === 0 ? null : { dir: tr.dir, entry: tr.entry, stop: tr.sl, tp1: tr.tp1, tp2: tr.tp2, tp3: tr.tp3, be: tr.be },
    pending: pendDir === 0 ? null : { dir: pendDir, entry: pendEntry, stop: pendSL },
    stats: { trades: closed.length, wins, losses: closed.length - wins, netR, avgR: closed.length ? netR / closed.length : 0, profitFactor: gl > 0 ? gw / gl : null, last10: closed.slice(-10).map(c => c.win) },
  };
}

/** Higher-timeframe choices offered on the chart, in minutes. Fast stocks: 5. Calm stocks: 15. Anything
 * shorter mostly shows noise. A choice is only offered when it is at least 3x the chart candle. */
export const htfChoices = [
  { minutes: 5, label: "Fast stock · 5m" },
  { minutes: 15, label: "Calm stock · 15m" },
] as const;
export function htfChoicesFor(seconds: number) {
  return htfChoices.filter(choice => choice.minutes * 60 >= seconds * 3);
}
/** The saved choice if it still fits this chart, otherwise null (automatic). */
export function validHtfChoice(minutes: number | null, seconds: number): number | null {
  return minutes !== null && htfChoicesFor(seconds).some(choice => choice.minutes === minutes) ? minutes : null;
}
