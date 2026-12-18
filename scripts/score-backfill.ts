/** Reconstructed Durable v2.2 month-end scores, 2019 onward, for the 13 stocks in src/data/long-history.json.
 * Bundled with esbuild and run by .github/workflows/score-backfill.yml. Usage: node score-backfill.mjs <out.json>
 * SEC: 1 ticker file + 1 companyfacts request per company, one at a time, 500 ms apart, with SEC_USER_AGENT. */
import { writeFileSync } from "node:fs";
import longHistory from "../src/data/long-history.json";
import { researchProfiles } from "../src/lib/data/seed";
import { createSecClient } from "../src/lib/sec/client";
import { findSecTicker, normalizeCik } from "../src/lib/sec/normalize";
import { BACKFILL_MODEL, BACKFILL_PRICE_SOURCE, mergeCompanyFacts, monthEndSessions, scoreSession, type BackfillProfile } from "../src/lib/studio/score-backfill";
import { patchFacts } from "../src/lib/studio/score-backfill-patch";
import { backfillOutcomes, summarizeBackfill, type BackfillFile } from "../src/lib/studio/score-backfill-audit";
import type { DailyBar } from "../src/lib/studio/performance";
import type { SecCompanyFactsPayload } from "../src/lib/sec/types";

// Labels for symbols not in the curated seed list. Only the bank rule and peer grouping read them.
const extra: BackfillProfile[] = [
  { symbol: "GOOGL", name: "Alphabet", sector: "Communication services", industry: "Internet services" },
  { symbol: "AMZN", name: "Amazon", sector: "Consumer discretionary", industry: "Broadline retail" },
  { symbol: "META", name: "Meta Platforms", sector: "Communication services", industry: "Internet services" },
  { symbol: "TSLA", name: "Tesla", sector: "Consumer discretionary", industry: "Automobiles" },
  { symbol: "AVGO", name: "Broadcom", sector: "Technology", industry: "Semiconductors" },
  { symbol: "JNJ", name: "Johnson & Johnson", sector: "Healthcare", industry: "Pharmaceuticals" },
  { symbol: "NFLX", name: "Netflix", sector: "Communication services", industry: "Streaming" },
  { symbol: "MU", name: "Micron Technology", sector: "Technology", industry: "Semiconductors" },
  { symbol: "ORCL", name: "Oracle", sector: "Technology", industry: "Enterprise software" },
];
// Old SEC numbers for companies that changed registrant. Exxon Mobil Corp (34088) became ExxonMobil Holdings on 1 July 2026.
const predecessors: Record<string, string> = { XOM: "0000034088" };
const raw = (longHistory as { bars: Record<string, [string, number, number, number, number][]> }).bars;
const bars: Record<string, DailyBar[]> = Object.fromEntries(Object.entries(raw).map(([s, rows]) =>
  [s, rows.map(([date, open, high, low, close]) => ({ date, open, high, low, close, volume: 0 }))]));
// Operating companies only. The price file also holds ETFs, which have no SEC fundamentals to score.
const STOCKS = ["NVDA", "AAPL", "MSFT", "AMD", "GOOGL", "AMZN", "META", "TSLA", "AVGO", "JPM", "XOM", "JNJ", "WMT", "NFLX", "MU", "ORCL"];
const symbols = STOCKS.filter(s => bars[s]);
const profiles = symbols.map(s => {
  const p = researchProfiles.find(r => r.symbol === s) ?? extra.find(r => r.symbol === s);
  if (!p) throw Error("No profile for " + s);
  return { symbol: p.symbol, name: p.name, sector: p.sector, industry: p.industry };
});

const out = process.argv[2];
const agent = process.env.SEC_USER_AGENT;
if (!out || !agent) throw Error("Usage: SEC_USER_AGENT=... node score-backfill.mjs <out.json>");
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const client = createSecClient(agent);
const tickers = await client.getTickers();
const facts: Record<string, SecCompanyFactsPayload> = {};
const derivations: Record<string, string[]> = {};
for (const s of symbols) {
  await sleep(500);
  const cik = normalizeCik(findSecTicker(tickers, s)?.cik_str ?? "");
  if (!cik) { console.warn("No CIK for", s); continue; }
  facts[s] = await client.getCompanyFacts(cik);
  console.log("SEC facts", s, cik);
  const old = predecessors[s];
  if (old) { await sleep(500); facts[s] = mergeCompanyFacts(facts[s], await client.getCompanyFacts(old)); console.log("SEC facts", s, "predecessor", old); }
  const patched = patchFacts(facts[s]);
  facts[s] = patched.payload;
  if (patched.derived.length) derivations[s] = patched.derived;
}

const spy = bars.SPY;
const sessions = monthEndSessions(spy, "2019-01-01", spy.at(-1)!.date).map(d => scoreSession(d, profiles, bars, facts));
const file: BackfillFile = {
  version: 1, model: BACKFILL_MODEL, reconstructed: true, generatedAt: new Date().toISOString(), priceSource: BACKFILL_PRICE_SOURCE,
  sessions, derivations, outcomes: backfillOutcomes(sessions, bars),
};
const summary = summarizeBackfill(file);
if (!summary) throw Error("Backfill file failed its own validation");
writeFileSync(out, JSON.stringify(file));
const why: Record<string, Record<string, number>> = {};
for (const { companies } of sessions) for (const c of companies) {
  const row = why[c.symbol] ??= { scored: 0 };
  if (c.score !== null) row.scored++;
  else for (const m of c.missing?.length ? c.missing : [c.status]) row[m] = (row[m] ?? 0) + 1;
}
console.log("Per stock (scored months, and how often each input was missing):");
for (const [symbol, row] of Object.entries(why)) console.log(symbol, JSON.stringify(row));
console.log(JSON.stringify({ ...summary, horizons: summary.horizons.map(h => ({ sessions: h.sessions, count: h.count, coverageMet: h.coverageMet, bands: h.bands.map(b => b.count) })) }, null, 1));
