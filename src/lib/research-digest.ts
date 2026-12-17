import type { DataResult, StockSummary } from "./data/types";
import { normalizeSymbol } from "./data/symbol";
import { readQuoteSnapshot } from "../components/overview-data";

const maxSymbols = 30;
const maxQuoteAgeMs = 24 * 60 * 60 * 1000;
const clockToleranceMs = 60_000;
const secForms = new Set(["10-K", "10-K/A", "10-Q", "10-Q/A", "20-F", "20-F/A", "40-F", "40-F/A"]);

export type DigestProfiles = DataResult<StockSummary[]>;
type DigestInput = { profiles: DigestProfiles; issuer: string | null; generatedAt: string; market?: unknown; sec?: unknown };
type EvidenceStatus = "ok" | "stale" | "unavailable";
export type DigestQuote = { symbol: string; price: number | null; asOf: string | null; status: EvidenceStatus };
export type DigestFiling = { form: string; filed: string; reportDate: string | null; accession: string; url: string };
export type DigestFigure = { metric: string; label: string; value: number; unit: string; start: string | null; end: string; form: string; filed: string; url: string };
export type DigestRatio = { label: string; value: number; unit: "percent" | "x"; periodEnd: string };
const figureMetrics = ["revenue", "grossProfit", "operatingIncome", "netIncome", "dilutedEps", "operatingCashFlow", "capitalExpenditures", "cashAndEquivalents", "totalLiabilities", "stockholdersEquity"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function validInstant(value: unknown): value is string {
  return typeof value === "string" && validDay(value.slice(0, 10)) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}

export function digestSymbols(profiles: DigestProfiles) {
  return [...new Set((profiles.data ?? []).flatMap(profile => normalizeSymbol(profile.symbol) === profile.symbol ? [profile.symbol] : []))].slice(0, maxSymbols);
}

/** Any valid US ticker may be the report's company; it is checked first, then the starter list fills the rest. */
export function reportSymbols(profiles: DigestProfiles, issuer: string | null) {
  const picked = issuer ? normalizeSymbol(issuer) : null;
  const starter = digestSymbols(profiles);
  return picked ? [picked, ...starter.filter(symbol => symbol !== picked)].slice(0, maxSymbols) : starter;
}

function secArchiveUrl(value: unknown): value is string {
  return typeof value === "string" && value.length <= 300 && /^https:\/\/www\.sec\.gov\/(?:Archives\/edgar\/data\/\d{1,10}\/\d{18}\/|edgar\/browse\/\?CIK=\d{1,10})$/.test(value);
}

function normalizeFigures(facts: unknown, generatedAt: string): DigestFigure[] {
  if (!Array.isArray(facts)) return [];
  const byMetric = new Map<string, DigestFigure>();
  for (const fact of facts.slice(0, 200)) {
    if (!isRecord(fact) || typeof fact.metric !== "string" || !figureMetrics.includes(fact.metric) || byMetric.has(fact.metric) ||
        typeof fact.label !== "string" || fact.label.length > 80 || typeof fact.value !== "number" || !Number.isFinite(fact.value) ||
        typeof fact.unit !== "string" || fact.unit.length > 30 || !validDay(fact.end) || !validDay(fact.filed) || fact.filed > generatedAt.slice(0, 10) ||
        typeof fact.form !== "string" || fact.form.length > 12 || !secArchiveUrl(fact.sourceUrl)) continue;
    byMetric.set(fact.metric, { metric: fact.metric, label: fact.label, value: fact.value, unit: fact.unit,
      start: validDay(fact.start) ? fact.start : null, end: fact.end, form: fact.form, filed: fact.filed, url: fact.sourceUrl });
  }
  return figureMetrics.flatMap(metric => byMetric.get(metric) ?? []);
}

function normalizeRatios(ratios: unknown): DigestRatio[] {
  if (!Array.isArray(ratios)) return [];
  return ratios.slice(0, 20).flatMap(ratio => isRecord(ratio) && typeof ratio.label === "string" && ratio.label.length <= 80 &&
    typeof ratio.value === "number" && Number.isFinite(ratio.value) && (ratio.unit === "percent" || ratio.unit === "x") && validDay(ratio.periodEnd)
    ? [{ label: ratio.label, value: ratio.value, unit: ratio.unit, periodEnd: ratio.periodEnd }] : []);
}

function normalizeFiling(value: unknown, generatedAt: string): DigestFiling | null {
  if (!isRecord(value) || typeof value.form !== "string" || !secForms.has(value.form) ||
      !validDay(value.filed) || value.filed > generatedAt.slice(0, 10) ||
      typeof value.accession !== "string" || !/^\d{10}-\d{2}-\d{6}$/.test(value.accession) ||
      typeof value.url !== "string" || value.url.length > 500) return null;

  const accessionPath = value.accession.replaceAll("-", "");
  const archivePath = new RegExp("^https://www\\.sec\\.gov/Archives/edgar/data/\\d{1,10}/" + accessionPath + "/[a-zA-Z0-9_.-]+$");
  if (!archivePath.test(value.url) || value.url.endsWith("/..") || value.url.endsWith("/.")) return null;
  return {
    form: value.form, filed: value.filed, accession: value.accession, url: value.url,
    reportDate: validDay(value.reportDate) && value.reportDate <= value.filed ? value.reportDate : null,
  };
}

/** Build a point-in-time research summary from explicitly requested evidence; missing sources stay missing. */
export function buildResearchDigest({ profiles, issuer, generatedAt, market, sec }: DigestInput) {
  const symbols = reportSymbols(profiles, issuer);
  const reportTime = Date.parse(generatedAt);
  const snapshot = readQuoteSnapshot(market, symbols);
  const validSnapshot = snapshot && validInstant(snapshot.retrievedAt) &&
    Date.parse(snapshot.retrievedAt) <= reportTime + clockToleranceMs ? snapshot : null;
  const quoteMap = new Map(validSnapshot?.quotes.map(quote => [quote.symbol, quote]));
  const rows: DigestQuote[] = symbols.map(symbol => {
    const quote = quoteMap.get(symbol);
    if (!quote || !validInstant(quote.asOf) || !validSnapshot ||
        Date.parse(quote.asOf) > reportTime + clockToleranceMs ||
        Date.parse(quote.asOf) > Date.parse(validSnapshot.retrievedAt) + clockToleranceMs) {
      return { symbol, price: null, asOf: null, status: "unavailable" };
    }
    const old = reportTime - Date.parse(quote.asOf) > maxQuoteAgeMs;
    return { symbol, price: quote.price, asOf: quote.asOf, status: old ? "stale" : "ok" };
  });
  const covered = rows.filter(row => row.price !== null).length;
  const stale = rows.filter(row => row.status === "stale").length;
  const marketStatus: EvidenceStatus = covered === 0 ? "unavailable" : stale === covered ? "stale" : "ok";
  const filingSymbol = issuer ? normalizeSymbol(issuer) : null;
  const hasSecResponse = filingSymbol !== null && isRecord(sec) && sec.status === "ok" &&
    sec.symbol === filingSymbol && sec.source === "SEC EDGAR Company Facts and Submissions" &&
    validInstant(sec.retrievedAt) && Date.parse(sec.retrievedAt) <= reportTime + clockToleranceMs;
  const seen = new Map<string, DigestFiling>();
  if (hasSecResponse && Array.isArray(sec.filings)) {
    for (const item of sec.filings.slice(0, 50)) {
      const filing = normalizeFiling(item, generatedAt);
      if (filing && !seen.has(filing.accession)) seen.set(filing.accession, filing);
    }
  }
  const figures = hasSecResponse ? normalizeFigures(sec.facts, generatedAt) : [];
  const ratios = hasSecResponse ? normalizeRatios(sec.ratios) : [];
  const company = hasSecResponse && typeof sec.company === "string" && sec.company.length <= 160 ? sec.company : null;
  const filings = [...seen.values()].sort((a, b) => b.filed.localeCompare(a.filed) || b.accession.localeCompare(a.accession)).slice(0, 5);
  return {
    generatedAt,
    profiles: { count: profiles.data?.length ?? 0, status: profiles.status, source: profiles.source, asOf: profiles.asOf, retrievedAt: profiles.retrievedAt },
    market: { status: marketStatus, requested: symbols.length, covered, stale, rows, source: validSnapshot?.source ?? "Alpaca market data", retrievedAt: validSnapshot?.retrievedAt ?? null },
    filings: { status: (filings.length > 0 ? "ok" : "unavailable") as EvidenceStatus, issuer: filingSymbol, company, rows: filings, figures, ratios,
      source: "SEC EDGAR Company Facts and Submissions", retrievedAt: hasSecResponse ? sec.retrievedAt as string : null,
      reason: !filingSymbol || hasSecResponse ? null : isRecord(sec) && typeof sec.reason === "string" && sec.reason.length <= 200 ? sec.reason : "The SEC source did not answer." },
  };
}

export type ResearchDigest = ReturnType<typeof buildResearchDigest>;
