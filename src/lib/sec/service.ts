import { normalizeIssuerEvents, assessShareCounts, type IssuerEventEvidence, type ShareCountEvidence } from "./events";
import { createSecClient, isSecUserAgentConfigured } from "./client";
import { calculateFinancialRatios, extractFinancialFactHistory, extractFinancialFacts, findSecTicker, normalizeCik, normalizeRecentFilings, type FinancialRatio } from "./normalize";
import type { SecFinancialFact, SecFiling } from "./types";

export type SecIssuerIdentity = { entityType:string; sic:string; sicDescription:string; listings:{symbol:string;exchange:string}[] };
/** Preserve only verified-shape SEC submission metadata; do not invent a sector or listing. */
export function readSecIssuerIdentity(submissions: import("./types").SecSubmissionPayload): SecIssuerIdentity | undefined {
  const {entityType,sic,sicDescription,tickers,exchanges}=submissions;
  if(typeof entityType!=="string"||entityType.length>40||typeof sic!=="string"||!/^\d{4}$/.test(sic)||typeof sicDescription!=="string"||!sicDescription.trim()||sicDescription.length>240||
    !Array.isArray(tickers)||!Array.isArray(exchanges)||tickers.length!==exchanges.length||tickers.length>100)return undefined;
  const listings=tickers.flatMap((symbol,i)=>typeof symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)&&typeof exchanges[i]==="string"&&exchanges[i].length<=40?[{symbol,exchange:exchanges[i] as string}]:[]);
  return {entityType,sic,sicDescription,listings};
}

export type SecResearchResult =
  | { status: "ok"; source: string; symbol: string; company: string; cik: string; retrievedAt: string;
      facts: SecFinancialFact[]; history: Record<string, SecFinancialFact[]>; ratios: FinancialRatio[]; filings: SecFiling[]; events?: IssuerEventEvidence; ownership?: ShareCountEvidence; identity?: SecIssuerIdentity }
  | { status: "unavailable" | "error"; reason: string };

const cachedSecFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, cache: "force-cache", next: { revalidate: 21600 },
});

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
    if (normalizeCik(companyFacts.cik) !== cik || normalizeCik(submissions.cik) !== cik) {
      return { status: "error", reason: "SEC response issuer did not match the requested CIK." };
    }
    const now = new Date();
    const retrievedAt = now.toISOString();
    const history = extractFinancialFactHistory(companyFacts);
    return {
      status: "ok", source: "SEC EDGAR Company Facts and Submissions",
      symbol: issuer.ticker, company: issuer.title, cik, retrievedAt,
      facts: extractFinancialFacts(companyFacts), history, ratios: calculateFinancialRatios(history),
      filings: normalizeRecentFilings(submissions),
      events: normalizeIssuerEvents(submissions, cik, retrievedAt, now),
      ownership: assessShareCounts(companyFacts, cik, retrievedAt, now),
      identity: readSecIssuerIdentity(submissions),
    };
  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : "SEC data request failed." };
  }
}
