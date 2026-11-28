import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecSubmissionPayload } from "./types";
export type SecFetch = (url: string, init?: RequestInit) => Promise<Response>;
const SEC_ORIGIN = "https://data.sec.gov";
const SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";

export function assertSecUserAgent(value: string | undefined): string {
  const userAgent = value?.trim() ?? "";
  if (userAgent.length < 10 || !userAgent.includes("@") || /example\.com|your.?email/i.test(userAgent)) {
    throw new Error("SEC_USER_AGENT must identify Stock Research Radar and include a monitored contact email.");
  }
  return userAgent;
}

async function requestJson<T>(url: string, userAgent: string, fetcher: SecFetch): Promise<T> {
  const response = await fetcher(url, { headers: { "User-Agent": userAgent, Accept: "application/json" } });
  if (!response.ok) throw new Error("SEC request failed (" + response.status + ") for " + new URL(url).pathname);
  return response.json() as Promise<T>;
}

export function createSecClient(userAgent: string, fetcher: SecFetch = fetch) {
  const contact = assertSecUserAgent(userAgent);
  return {
    getTickers: () => requestJson<SecCompanyTickersPayload>(SEC_TICKERS_URL, contact, fetcher),
    getCompanyFacts: (cik: string) => requestJson<SecCompanyFactsPayload>(SEC_ORIGIN + "/api/xbrl/companyfacts/CIK" + cik + ".json", contact, fetcher),
    getSubmissions: (cik: string) => requestJson<SecSubmissionPayload>(SEC_ORIGIN + "/submissions/CIK" + cik + ".json", contact, fetcher),
  };
}
