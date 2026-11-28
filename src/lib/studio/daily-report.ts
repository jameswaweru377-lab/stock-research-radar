import type { MarketResearch, PerformanceEvidence, StudioSnapshot } from "./types";

const nyDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const regimes = ["Bullish trend", "Bearish trend", "Sideways market", "High volatility", "Crisis conditions", "Unavailable"] as const;
const marketStatuses = ["ok", "partial", "stale", "unavailable"] as const;
const maximumCompanies = 100;
const maximumArticles = 500;
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const validTime = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"));
const nullableTime = (value: unknown) => value === null || validTime(value);
const nullableDate = (value: unknown) => value === null || validDate(value);
const count = (value: unknown, bound: number): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= bound;
const keys = (value: unknown, expected: string[]): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
const belongs = <T extends string>(value: unknown, options: readonly T[]): value is T => typeof value === "string" && options.includes(value as T);
const boundedReturn = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= -100 && value <= 1000;

/** Fixed schema: no names, raw prices, headlines, reports, private lists, or arbitrary text. */
export type DailyReport = {
  version: 1;
  session: string | null;
  generatedAt: string;
  status: "ready" | "partial";
  market: { benchmark: "SPY"; status: PerformanceEvidence["status"]; asOf: string | null; retrievedAt: string | null; regime: MarketResearch["regime"]; return1d: number | null };
  coverage: { requested: number; researched: number; underReview: number; insufficient: number };
  news: { status: "ok" | "unavailable"; retrievedAt: string | null; materialCount: number | null };
};

/** A UTC date is not a market session. Confirm the prior New York date against actual benchmark evidence. */
export function priorNySessionCandidate(now: Date): string | null {
  if (!Number.isFinite(now.getTime())) return null;
  const previous = new Date(nyDate.format(now) + "T00:00:00.000Z");
  previous.setUTCDate(previous.getUTCDate() - 1);
  return [0, 6].includes(previous.getUTCDay()) ? null : previous.toISOString().slice(0, 10);
}

export function reportSessionDecision(snapshot: StudioSnapshot, now: Date): { status: "eligible"; session: string } | { status: "skipped"; reason: "weekend" | "benchmark-unconfirmed" } {
  const candidate = priorNySessionCandidate(now);
  if (!candidate) return { status: "skipped", reason: "weekend" };
  const p = snapshot.market.performance;
  if (snapshot.market.benchmark !== "SPY" || p.asOf !== candidate || !["ok", "partial"].includes(p.status) || !validTime(p.retrievedAt) || Date.parse(p.retrievedAt) > now.getTime() || p.latestClose === null || p.latestClose <= 0 || !Number.isFinite(p.latestClose) || p.adjustmentMethod !== "split" || !p.points.some(point => point.date === candidate && point.close === p.latestClose)) return { status: "skipped", reason: "benchmark-unconfirmed" };
  return { status: "eligible", session: candidate };
}

export function buildDailyReport(snapshot: StudioSnapshot): DailyReport {
  const p = snapshot.market.performance;
  const asOf = validDate(p.asOf) ? p.asOf : null;
  const confirmed = (p.status === "ok" || p.status === "partial") && snapshot.market.benchmark === "SPY" && asOf !== null && validTime(p.retrievedAt) && p.latestClose !== null && Number.isFinite(p.latestClose) && p.latestClose > 0 && p.adjustmentMethod === "split" && p.points.some(point => point.date === asOf && point.close === p.latestClose);
  const companies = snapshot.companies.slice(0, maximumCompanies);
  const coverage = { requested: companies.length, researched: 0, underReview: 0, insufficient: 0 };
  for (const company of companies) {
    if (company.status === "researched") coverage.researched++;
    else if (company.status === "under-review") coverage.underReview++;
    else coverage.insufficient++;
  }
  const status = p.status === "ok" || p.status === "partial" ? (confirmed ? p.status : "unavailable") : p.status;
  const return1d = confirmed && boundedReturn(p.returns["1d"]) ? p.returns["1d"] : null;
  const regime = confirmed && belongs(snapshot.market.regime, regimes) ? snapshot.market.regime : "Unavailable";
  const newsAvailable = snapshot.news.status === "ok" && validTime(snapshot.news.retrievedAt);
  const news = { status: newsAvailable ? "ok" as const : "unavailable" as const, retrievedAt: validTime(snapshot.news.retrievedAt) ? snapshot.news.retrievedAt : null, materialCount: newsAvailable ? snapshot.news.items.slice(0, maximumArticles).filter(item => item.material).length : null };
  const ready = snapshot.report.status === "ready" && status === "ok" && return1d !== null && regime !== "Unavailable" && newsAvailable && coverage.requested > 0 && coverage.insufficient === 0;
  return { version: 1, session: confirmed ? asOf : null, generatedAt: snapshot.generatedAt, status: ready ? "ready" : "partial", market: { benchmark: "SPY", status, asOf, retrievedAt: validTime(p.retrievedAt) ? p.retrievedAt : null, regime, return1d }, coverage, news };
}

/** Reject unknown fields and fabricated or inconsistent coverage; validate every persisted/read value. */
export function validateDailyReport(value: unknown): DailyReport | null {
  if (!keys(value, ["version", "session", "generatedAt", "status", "market", "coverage", "news"]) || value.version !== 1 || !nullableDate(value.session) || !validTime(value.generatedAt) || !belongs(value.status, ["ready", "partial"] as const)) return null;
  const { market:m, coverage:c, news:n } = value;
  if (!keys(m, ["benchmark", "status", "asOf", "retrievedAt", "regime", "return1d"]) || m.benchmark !== "SPY" || !belongs(m.status, marketStatuses) || !nullableDate(m.asOf) || !nullableTime(m.retrievedAt) || !belongs(m.regime, regimes) || !(m.return1d === null || boundedReturn(m.return1d))) return null;
  if (!keys(c, ["requested", "researched", "underReview", "insufficient"]) || !count(c.requested, maximumCompanies) || !count(c.researched, c.requested) || !count(c.underReview, c.requested) || !count(c.insufficient, c.requested) || c.researched + c.underReview + c.insufficient !== c.requested) return null;
  if (!keys(n, ["status", "retrievedAt", "materialCount"]) || !belongs(n.status, ["ok", "unavailable"] as const) || !nullableTime(n.retrievedAt) || !(n.materialCount === null || count(n.materialCount, maximumArticles))) return null;
  if ((m.asOf !== null && m.asOf > nyDate.format(new Date(value.generatedAt))) || (m.retrievedAt !== null && Date.parse(m.retrievedAt as string) > Date.parse(value.generatedAt)) || (n.retrievedAt !== null && Date.parse(n.retrievedAt as string) > Date.parse(value.generatedAt))) return null;
  if (value.session !== null && (m.asOf !== value.session || !["ok", "partial"].includes(m.status) || m.retrievedAt === null)) return null;
  if (value.session === null && (m.return1d !== null || m.regime !== "Unavailable")) return null;
  if (n.status === "ok" ? n.retrievedAt === null || n.materialCount === null : n.materialCount !== null) return null;
  if (value.status === "ready" && (value.session === null || m.status !== "ok" || m.regime === "Unavailable" || m.return1d === null || n.status !== "ok" || c.requested === 0 || c.insufficient !== 0)) return null;
  return value as DailyReport;
}
