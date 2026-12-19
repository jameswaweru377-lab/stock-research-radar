import { createSharedSecLimiter, sharedSecLimiterConfigured } from "./shared-limiter";
import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecSubmissionPayload } from "./types";
export type SecFetch = (url: string, init?: RequestInit) => Promise<Response>;
const SEC_ORIGIN = "https://data.sec.gov";
const SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
const spacingMs = 250;
const maxQueueMs = 6_000;
const maxRetryDelayMs = 5_000;
let nextRequestAt = 0;

export function assertSecUserAgent(value: string | undefined): string {
  const userAgent = value?.trim() ?? "";
  const contact = userAgent.match(/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
  const domain = contact?.[1].toLowerCase();
  if (userAgent.length < 10 || !contact || !domain || contact.index === 0 ||
    /(?:^|\.)example\.(?:com|org|net)$|\.(?:example|invalid|test|localhost)$/.test(domain) || /your.?email/i.test(userAgent) ||
    /[\r\n]/.test(userAgent)) {
    throw new Error("SEC_USER_AGENT must identify Stock Research Radar and include a monitored contact email.");
  }
  return userAgent;
}

export function isSecUserAgentConfigured(value: string | undefined): boolean {
  try { assertSecUserAgent(value); return true; } catch { return false; }
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** All SEC clients in this process share one bounded request-start limiter.
 * Multiple serverless instances require an external shared rate limiter before scaling. */
async function reserveRequestSlot() {
  // Production automatic research uses one shared, atomic gate across serverless instances.
  // If configured but inaccessible, never bypass it to the per-process fallback.
  if (process.env.RADAR_SEC_LIMIT_TOKEN || sharedSecLimiterConfigured()) { await createSharedSecLimiter()(); return; }
  const now = Date.now();
  const slot = Math.max(now, nextRequestAt);
  if (slot - now > maxQueueMs) throw new Error("SEC request queue is busy. Try again later.");
  nextRequestAt = slot + spacingMs;
  if (slot > now) await delay(slot - now);
}

function retryDelay(response: Response, attempt: number): number | null {
  const header = response.headers.get("retry-after")?.trim();
  let wait = 500 * 2 ** attempt;
  if (header) {
    const requested = /^\d+$/.test(header) ? Number(header) * 1_000 : Math.max(0, Date.parse(header) - Date.now());
    if (Number.isFinite(requested)) wait = Math.max(wait, requested);
  }
  return wait <= maxRetryDelayMs ? wait : null;
}

async function requestJson<T>(url: string, userAgent: string, fetcher: SecFetch): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await reserveRequestSlot();
    const response = await fetcher(url, { headers: { "User-Agent": userAgent, Accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    if (response.ok) return response.json() as Promise<T>;
    const retryable = response.status === 429 || response.status >= 500 && response.status <= 599;
    const wait = retryable && attempt < 2 ? retryDelay(response, attempt) : null;
    if (wait === null) throw new Error("SEC request failed (" + response.status + ") for " + new URL(url).pathname);
    await response.body?.cancel();
    await delay(wait);
  }
  throw new Error("SEC request retry limit exhausted.");
}

export function createSecClient(userAgent: string, fetcher: SecFetch = fetch) {
  const contact = assertSecUserAgent(userAgent);
  return {
    getTickers: () => requestJson<SecCompanyTickersPayload>(SEC_TICKERS_URL, contact, fetcher),
    getCompanyFacts: (cik: string) => requestJson<SecCompanyFactsPayload>(SEC_ORIGIN + "/api/xbrl/companyfacts/CIK" + cik + ".json", contact, fetcher),
    getSubmissions: (cik: string) => requestJson<SecSubmissionPayload>(SEC_ORIGIN + "/submissions/CIK" + cik + ".json", contact, fetcher),
    /** EDGAR full-text search: filings of the given forms filed between two dates (inclusive). */
    searchFilings: (forms: string, start: string, end: string) => requestJson<unknown>("https://efts.sec.gov/LATEST/search-index?" + new URLSearchParams({ forms, dateRange: "custom", startdt: start, enddt: end }), contact, fetcher),
  };
}
