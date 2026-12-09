import { dailyReportConfig } from "../studio/daily-report-server";

export const companyEventLabels: Record<string, string> = {
  "1.01": "Material agreement signed", "1.02": "Material agreement terminated",
  "1.03": "Bankruptcy or receivership", "2.01": "Acquisition or disposal completed",
  "2.02": "Financial results", "2.03": "Financial obligation", "2.05": "Exit or disposal costs",
  "2.06": "Material impairment", "3.01": "Listing notice", "3.02": "Unregistered equity sale",
  "4.01": "Auditor change", "4.02": "Financial statements or audit report reliance",
  "foreign-report": "Foreign issuer disclosure", "foreign-annual": "Foreign issuer annual report",
  "5.02": "Leadership or board change", "7.01": "Regulation FD disclosure", "8.01": "Other reported event",
};

const eventForms = new Set(["8-K", "8-K/A", "6-K", "6-K/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
type CompanyEvent = { accession: string; form: string; accepted_at: string; items: string[] };
type Coverage = { status: "ok" | "unavailable"; filings: CompanyEvent[] };

function isEvent(value: unknown): value is CompanyEvent {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<CompanyEvent>;
  return typeof row.accession === "string" && /^\d{10}-\d{2}-\d{6}$/.test(row.accession) &&
    typeof row.form === "string" && eventForms.has(row.form) && typeof row.accepted_at === "string" &&
    Number.isFinite(Date.parse(row.accepted_at)) && Array.isArray(row.items) && row.items.length > 0 &&
    row.items.length <= 15 && row.items.every(item => typeof item === "string" && Object.hasOwn(companyEventLabels,item));
}

export async function getCompanyEventArchive(cik: string, config = dailyReportConfig(), fetcher = fetch): Promise<Coverage> {
  const unavailable: Coverage = { status: "unavailable", filings: [] };
  if (!config || !/^\d{10}$/.test(cik) || config.token === process.env.CRON_SECRET) return unavailable;
  try {
    const response = await fetcher(config.url + "/rest/v1/rpc/radar_historical_company_events", {
      method: "POST",
      headers: { apikey: config.publishableKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ p_token: config.token, p_cik: cik }),
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(4000),
    });
    if (!response.ok || !response.body) return unavailable;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let raw = "";
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 16_384) {
          await reader.cancel();
          return unavailable;
        }
        raw += decoder.decode(chunk.value, { stream: true });
      }
    } finally {
      reader.releaseLock();
    }
    const rows: unknown = JSON.parse(raw + decoder.decode());
    return Array.isArray(rows) && rows.length <= 30 && rows.every(isEvent)
      ? { status: "ok", filings: rows }
      : unavailable;
  } catch {
    return unavailable;
  }
}
