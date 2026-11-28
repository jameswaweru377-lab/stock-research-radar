import { createSecClient, isSecUserAgentConfigured } from "./client";
import { calculateFinancialRatios, extractFinancialFactHistory, extractFinancialFacts, findSecTicker, normalizeCik, normalizeRecentFilings, type FinancialRatio } from "./normalize";
import type { SecFinancialFact, SecFiling } from "./types";

export type SecResearchResult =
  | { status: "ok"; source: string; symbol: string; company: string; cik: string; retrievedAt: string;
      facts: SecFinancialFact[]; history: Record<string, SecFinancialFact[]>; ratios: FinancialRatio[]; filings: SecFiling[] }
  | { status: "unavailable" | "error"; reason: string };

export type SecCompanySummary = { symbol: string; name: string; cik: string };
export type SecCompanyListResult =
  | { status: "ok"; retrievedAt: string; total: number; companies: SecCompanySummary[] }
  | { status: "unavailable" | "error"; reason: string; companies: [] };

const cachedSecFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, cache: "force-cache", next: { revalidate: 21600 },
});

/**
 * Looks up companies in SEC EDGAR's full company ticker file by symbol or name
 * substring. This is every SEC-registered filer with a listed ticker (several
 * thousand), not a hand-picked shortlist, so an empty query intentionally
 * returns the entire file for the caller to sample or page through.
 */
export async function listSecCompanies(query = ""): Promise<SecCompanyListResult> {
  const userAgent = process.env.SEC_USER_AGENT;
  if (!userAgent || !isSecUserAgentConfigured(userAgent)) {
    return { status: "unavailable", reason: "SEC contact details are not configured. Add a monitored SEC_USER_AGENT on the server.", companies: [] };
  }
  try {
    const client = createSecClient(userAgent, cachedSecFetch);
    const payload = await client.getTickers();
    const all = Object.values(payload).map(row => ({ symbol: row.ticker.toUpperCase(), name: row.title, cik: String(row.cik_str) }));
    const needle = query.trim().toLowerCase();
    const companies = needle
      ? all.filter(company => company.symbol.toLowerCase().includes(needle) || company.name.toLowerCase().includes(needle))
      : all;
    return { status: "ok", retrievedAt: new Date().toISOString(), total: companies.length, companies };
  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : "SEC data request failed.", companies: [] };
  }
}

export async function getSecResearch(symbol: string): Promise<SecResearchResult> {
  const userAgent = process.env.SEC_USER_AGENT;
  if (!userAgent || !isSecUserAgentConfigured(userAgent)) return { status: "unavailable", reason: "SEC contact details are not configured. Add a monitored SEC_USER_AGENT on the server." };
  try {
    const client = createSecClient(userAgent, cachedSecFetch);
    const issuer = findSecTicker(await client.getTickers(), symbol);
    if (!issuer) return { status: "unavailable", reason: "Ticker is not present in the SEC company ticker file." };
    const cik = normalizeCik(issuer.cik_str);
    if (!cik) return { status: "error", reason: "SEC returned an invalid CIK." };
    const [companyFacts, submissions] = await Promise.all([
      client.getCompanyFacts(cik), client.getSubmissions(cik),
    ]);
    const history = extractFinancialFactHistory(companyFacts);
    return {
      status: "ok", source: "SEC EDGAR Company Facts and Submissions",
      symbol: issuer.ticker, company: issuer.title, cik, retrievedAt: new Date().toISOString(),
      facts: extractFinancialFacts(companyFacts), history, ratios: calculateFinancialRatios(history),
      filings: normalizeRecentFilings(submissions),
    };
  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : "SEC data request failed." };
  }
}
