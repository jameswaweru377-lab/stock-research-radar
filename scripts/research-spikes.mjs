// Small-stock 20%+ one-day jumps: what happens next? Pre-registered in docs/SMALL_STOCK_SPIKES_PREREGISTRATION.md.
//   ALPACA_API_KEY=… ALPACA_API_SECRET=… node --experimental-strip-types scripts/research-spikes.mjs [outDir]
// Prints SPIKES_JSON and writes <outDir>/small-stock-spikes.json. No secrets are printed.
import fs from "node:fs/promises";
import path from "node:path";
import {scanSymbol,summarize,verdict} from "../src/lib/research/spikes.ts";

const START = "2016-01-01", END = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const PERIODS = {development: ["2016-01-01", "2021-12-31"], test: ["2022-01-01", "2025-12-31"], forward: ["2026-01-01", END], all: ["2016-01-01", END]};  // all = every year together: reported, never deciding
const SYMBOL = /^[A-Z]{1,5}(\.[A-Z])?$/;
const NOT_COMMON = /\b(warrants?|rights?|units?|notes?|preferred|debentures?|acquisition corp)\b/i;
const FUND = /\b(ETF|ETN|ETP|fund|index|proshares|ishares|spdr|direxion|vanguard|wisdomtree|vaneck|invesco qqq|global x|leveraged|inverse|2x|3x|bull|bear)\b/i;
const EXCHANGES = new Set(["NYSE", "NASDAQ", "AMEX", "ARCA", "BATS"]);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJson(url, headers, tries = 6) {
  for (let a = 0; a < tries; a++) {
    try {
      const r = await fetch(url, {headers, signal: AbortSignal.timeout(60000)});
      if (r.status === 429 || r.status >= 500) { await sleep(2000 * (a + 1)); continue; }
      if (!r.ok) { const e = Error("HTTP " + r.status + " " + new URL(url).pathname); e.status = r.status; throw e; }
      return await r.json();
    } catch (e) { if (e.status && e.status < 500 && e.status !== 429) throw e; await sleep(2000 * (a + 1)); }
  }
  throw Error("Gave up " + new URL(url).pathname);
}

async function loadAssets(headers) {
  for (const host of ["https://paper-api.alpaca.markets", "https://api.alpaca.markets"]) {
    try {
      const all = [], seen = new Set(), counts = {};
      for (const status of ["active", "inactive"]) {
        const list = await getJson(host + "/v2/assets?" + new URLSearchParams({status, asset_class: "us_equity"}), headers);
        for (const a of list ?? []) if (EXCHANGES.has(a.exchange) && SYMBOL.test(a.symbol) && !NOT_COMMON.test(a.name ?? "") && !FUND.test(a.name ?? "") && !seen.has(a.symbol)) {
          seen.add(a.symbol); all.push(a.symbol); counts[status] = (counts[status] ?? 0) + 1;
        }
      }
      return {source: "Alpaca assets via " + new URL(host).hostname, symbols: all.sort(), counts};
    } catch (e) { console.error("assets via " + new URL(host).hostname + " unavailable: " + e.message); }
  }
  throw Error("No asset list available");
}

async function scanAll(symbols, headers) {
  const events = [], baseline = new Map(); let requests = 0, rejected = 0, withBars = 0;
  const fetchBatch = async batch => {
    const out = new Map(); let token = null;
    do {
      const url = "https://data.alpaca.markets/v2/stocks/bars?" + new URLSearchParams({symbols: batch.join(","), timeframe: "1Day", feed: "sip", adjustment: "all", sort: "asc", limit: "10000", start: START, end: END, ...(token ? {page_token: token} : {})});
      await sleep(310); requests++;
      const data = await getJson(url, headers);
      for (const [s, rows] of Object.entries(data?.bars ?? {})) { const l = out.get(s) ?? []; for (const b of rows) l.push(b); out.set(s, l); }
      token = data?.next_page_token ?? null;
    } while (token);
    return out;
  };
  const safeBatch = async batch => {
    try { return await fetchBatch(batch); }
    catch (e) {
      if (e.status !== 400) throw e;
      if (batch.length === 1) { rejected++; return new Map(); }
      const h = batch.length >> 1; return new Map([...(await safeBatch(batch.slice(0, h))), ...(await safeBatch(batch.slice(h)))]);
    }
  };
  for (let i = 0; i < symbols.length; i += 100) {
    const bars = await safeBatch(symbols.slice(i, i + 100));
    for (const [s, list] of bars) { if (list.length) withBars++; for (const e of scanSymbol(s, list, baseline)) events.push(e); }
    if (i % 1000 === 0) console.error(JSON.stringify({progress: "bars", done: Math.min(i + 100, symbols.length), of: symbols.length, requests, events: events.length}));
  }
  return {events, baseline, requests, rejected, withBars};
}

function bands(events, baseline, from, to) {
  const pick = f => summarize(events.filter(f), baseline, from, to);
  const brief = s => ({events: s.events, days: s.days, r1Excess: s.r1Excess, r1ExcessNet: s.r1ExcessNet, r5Excess: s.r5Excess, shareDownNextDay: s.shareDownNextDay});
  return {
    jump20to50: brief(pick(e => e.jump < 0.5)), jump50to100: brief(pick(e => e.jump >= 0.5 && e.jump < 1)), jump100plus: brief(pick(e => e.jump >= 1)),
    afterFall30: brief(pick(e => e.drop20 !== null && e.drop20 <= -0.3)), under5: brief(pick(e => e.prevClose < 5)), atLeast5: brief(pick(e => e.prevClose >= 5)),
  };
}

const key = process.env.ALPACA_API_KEY, secret = process.env.ALPACA_API_SECRET;
if (!key || !secret) { console.error("Set ALPACA_API_KEY and ALPACA_API_SECRET"); process.exit(2); }
const headers = {"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json"};
const started = Date.now();
const assets = await loadAssets(headers);
console.error(JSON.stringify({stage: "assets", source: assets.source, counts: assets.counts, symbols: assets.symbols.length}));
const scan = await scanAll(assets.symbols, headers);
const report = {preregistration: "docs/SMALL_STOCK_SPIKES_PREREGISTRATION.md", source: assets.source, assetCounts: assets.counts, symbolsWithBars: scan.withBars,
  rejectedSymbols: scan.rejected, requests: scan.requests, range: [START, END], periods: {}, bands: {}};
for (const [name, [from, to]] of Object.entries(PERIODS)) {
  report.periods[name] = summarize(scan.events, scan.baseline, from, to);
  report.bands[name] = bands(scan.events, scan.baseline, from, to);
}
report.verdict = verdict(report.periods.test, report.periods.forward);
report.examples = scan.events.filter(e => e.day >= PERIODS.forward[0]).sort((a, b) => b.jump - a.jump).slice(0, 15).map(e => ({symbol: e.symbol, day: e.day, jump: e.jump, r1: e.r1, r5: e.r5}));
report.minutes = Math.round((Date.now() - started) / 6000) / 10;
const outDir = process.argv[2] ?? ".";
await fs.mkdir(outDir, {recursive: true});
await fs.writeFile(path.join(outDir, "small-stock-spikes.json"), JSON.stringify(report, null, 1));
console.log("VERDICT " + report.verdict);
console.log("SPIKES_JSON " + JSON.stringify(report));
