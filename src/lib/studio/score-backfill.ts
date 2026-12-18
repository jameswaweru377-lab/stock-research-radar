/** Reconstructed ("point-in-time") Durable v2.2 scores for past month-ends. Never mixed with the live archive.
 * Uses the live formulas unchanged. SEC values count only if filed on or before the score date; prices only up to it.
 * Not rebuilt: news freshness and material-news flags (gate skipped), recent 8-K review (none checked). */
import { assessFundamentals } from "./fundamentals";
import { addLongReturn, longReturnPeriods, summarizePerformance, type DailyBar } from "./performance";
import { deriveCompanyResearch, deriveMarketResearch, deriveStudioSnapshot } from "./snapshot-logic";
import { extractFinancialFactHistory } from "../sec/normalize";
import type { SecCompanyFactsPayload } from "../sec/types";
import type { CompanyResearch, NewsEvidence, PerformanceEvidence } from "./types";

export const BACKFILL_MODEL = "durable-v2.2-pit" as const;
export const BACKFILL_PRICE_SOURCE = "Stooq daily (dividend-adjusted)";
export type BackfillProfile = Pick<CompanyResearch, "symbol" | "name" | "sector" | "industry">;
export type BackfillCompany = { symbol: string; status: CompanyResearch["status"]; score: number | null; fundamentalAsOf: string | null; close: number | null; missing?: string[] };
export type BackfillSession = { session: string; companies: BackfillCompany[] };

const notChecked: NewsEvidence = { status: "unavailable", source: "Not checked (reconstructed history)", retrievedAt: null, reason: "Past news cannot be rebuilt honestly; the news gate is skipped.", items: [] };
const DAY = 86_400_000;

/** Last trading day of each month in [from, to], taken from SPY's own bars. */
export function monthEndSessions(spy: DailyBar[], from: string, to: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < spy.length; i++) {
    const d = spy[i].date;
    if (d < from || d > to) continue;
    if (i === spy.length - 1 ? false : spy[i + 1].date.slice(0, 7) !== d.slice(0, 7)) out.push(d);
  }
  return out;
}

function pricesAsOf(symbol: string, rows: DailyBar[], reference: string[], session: string): PerformanceEvidence {
  const now = new Date(Date.parse(session + "T12:00:00Z") + DAY); // next morning, so `session` is the expected last bar
  const p = summarizePerformance(symbol, rows, now, now.toISOString(), reference);
  // Stooq has no volume, so relative volume is always missing. It is not a score input.
  const complete = Object.values(p.returns).every(v => v !== null) && [p.sma20, p.sma50, p.sma200, p.volatility].every(v => v !== null);
  return { ...p, source: BACKFILL_PRICE_SOURCE, status: p.status === "partial" && complete && p.asOf === session ? "ok" : p.status };
}

/** One month-end. `facts` is each company's full SEC companyfacts payload; only values filed on or before `session` are used. */
export function scoreSession(session: string, profiles: BackfillProfile[], bars: Record<string, DailyBar[]>, facts: Record<string, SecCompanyFactsPayload>): BackfillSession {
  const asOf = new Date(session + "T23:59:59Z"); // the SEC filter keeps filed <= this calendar day
  const upTo = (s: string) => (bars[s] ?? []).filter(b => b.date <= session);
  const reference = upTo("SPY").map(b => b.date);
  const symbols = [...profiles.map(p => p.symbol), "SPY"];
  let perf: Record<string, PerformanceEvidence> = Object.fromEntries(symbols.map(s => [s, pricesAsOf(s, upTo(s), reference, session)]));
  const bundle = { retrievedAt: asOf.toISOString(), series: Object.fromEntries(symbols.map(s => [s, upTo(s)])), invalidSymbols: [] };
  for (const period of longReturnPeriods) perf = addLongReturn(perf, period, bundle);
  const market = deriveMarketResearch(perf.SPY, profiles.map(p => perf[p.symbol]));
  const companies = profiles.map(profile => {
    const payload = facts[profile.symbol];
    const history = payload ? extractFinancialFactHistory(payload, 20, asOf, { revenue: 40, netIncome: 40, dilutedEps: 40 }) : {};
    const p = perf[profile.symbol];
    const fundamentals = assessFundamentals(profile.symbol, payload ? { status: "ok", source: "SEC EDGAR Company Facts", symbol: profile.symbol, company: profile.name, cik: String(payload.cik), retrievedAt: asOf.toISOString(), facts: [], history, ratios: [], filings: [] } : { status: "unavailable", reason: "No SEC payload" }, p.latestClose, asOf);
    return deriveCompanyResearch({ ...profile, discovery: undefined }, p, fundamentals, notChecked, market, asOf, false);
  });
  const snapshot = deriveStudioSnapshot(market, companies, notChecked, asOf, true);
  for (const c of snapshot.companies) {
    // P/E uses today's split-adjusted price with as-filed share counts. That is only harmless while valuation stays neutral.
    if (c.status === "researched" && c.peerValuation?.basis !== "neutral") throw Error(`${c.symbol} ${session}: peer P/E used; split-correct prices first`);
  }
  return { session, companies: snapshot.companies.map(c => ({ symbol: c.symbol, status: c.status, score: c.status === "researched" ? c.score : null, fundamentalAsOf: c.fundamentals.asOf, close: c.performance.latestClose, ...(c.status === "researched" ? {} : { missing: missingInputs(c) }) })) };
}

/** Which score inputs were absent, so an unscored month can be explained. */
export function missingInputs(c: CompanyResearch): string[] {
  const f = c.fundamentals;
  return [
    ["price", c.performance.status !== "ok"], ["financialHealth", f.financialScore === null], ["revenueGrowth", f.revenueGrowth === null],
    ["profitGrowth", f.profitGrowth === null], ["pe", f.pe === null],
  ].flatMap(([name, absent]) => absent ? [name as string] : []);
}

/** Joins a predecessor registrant's facts (e.g. Exxon Mobil Corp before ExxonMobil Holdings, 1 July 2026)
 * so filings made under the old SEC number still count. Each value keeps its own filed date. */
export function mergeCompanyFacts(current: SecCompanyFactsPayload, predecessor: SecCompanyFactsPayload): SecCompanyFactsPayload {
  const facts: Record<string, Record<string, { units: Record<string, unknown[]> }>> = {};
  for (const payload of [predecessor, current])
    for (const [taxonomy, tags] of Object.entries(payload.facts ?? {}))
      for (const [tag, fact] of Object.entries(tags as Record<string, { units?: Record<string, unknown[]> }>))
        for (const [unit, rows] of Object.entries(fact.units ?? {})) {
          const units = ((facts[taxonomy] ??= {})[tag] ??= { units: {} }).units;
          units[unit] = [...(units[unit] ?? []), ...rows];
        }
  return { ...current, facts } as unknown as SecCompanyFactsPayload;
}
