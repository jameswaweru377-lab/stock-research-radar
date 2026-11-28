import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecFinancialFact, SecFiling, SecSubmissionPayload, SecTickerRecord } from "./types";

const SEC_FORMS = new Set(["10-K", "10-K/A", "10-Q", "10-Q/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
const METRICS: Record<string, { label: string; tags: string[] }> = {
  revenue: { label: "Revenue", tags: ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"] },
  operatingIncome: { label: "Operating income", tags: ["OperatingIncomeLoss"] },
  netIncome: { label: "Net income", tags: ["NetIncomeLoss"] },
  totalAssets: { label: "Total assets", tags: ["Assets"] },
  totalLiabilities: { label: "Total liabilities", tags: ["Liabilities"] },
  cashAndEquivalents: { label: "Cash and cash equivalents", tags: ["CashAndCashEquivalentsAtCarryingValue"] },
  operatingCashFlow: { label: "Operating cash flow", tags: ["NetCashProvidedByUsedInOperatingActivities"] },
  capitalExpenditures: { label: "Capital expenditures", tags: ["PaymentsToAcquirePropertyPlantAndEquipment"] },
};

export function normalizeCik(value: string | number): string | null {
  const digits = String(value).trim();
  if (!/^\d{1,10}$/.test(digits)) return null;
  return digits.padStart(10, "0");
}

export function findSecTicker(payload: SecCompanyTickersPayload, symbol: string): SecTickerRecord | null {
  const normalized = symbol.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9.-]{0,9}$/.test(normalized)) return null;
  return Object.values(payload).find((row) => row.ticker.toUpperCase() === normalized) ?? null;
}

function isValidDate(value: string | undefined): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value));
}

export function extractFinancialFacts(payload: SecCompanyFactsPayload): SecFinancialFact[] {
  const output: SecFinancialFact[] = [];
  for (const [metric, config] of Object.entries(METRICS)) {
    let selected: SecFinancialFact | null = null;
    for (const [taxonomy, tags] of Object.entries(payload.facts ?? {})) {
      for (const tag of config.tags) {
        const fact = tags[tag];
        if (!fact?.units) continue;
        for (const [unit, observations] of Object.entries(fact.units)) {
          for (const observation of observations) {
            if (!SEC_FORMS.has(observation.form ?? "") || !isValidDate(observation.end) ||
                !isValidDate(observation.filed) || !Number.isFinite(observation.val)) continue;
            const candidate: SecFinancialFact = {
              metric, label: config.label, taxonomy, tag, unit, value: observation.val,
              start: isValidDate(observation.start) ? observation.start : null,
              end: observation.end, filed: observation.filed, form: observation.form!,
              fiscalYear: Number.isInteger(observation.fy) ? observation.fy! : null,
              fiscalPeriod: observation.fp ?? null, accession: observation.accn ?? null,
              frame: observation.frame ?? null,
              sourceUrl: observation.accn
                ? "https://www.sec.gov/Archives/edgar/data/" + payload.cik + "/" + observation.accn.replaceAll("-", "") + "/"
                : "https://www.sec.gov/edgar/browse/?CIK=" + payload.cik,
            };
            if (!selected || candidate.end > selected.end ||
                (candidate.end === selected.end && candidate.filed > selected.filed)) selected = candidate;
          }
        }
      }
    }
    if (selected) output.push(selected);
  }
  return output;
}

export function normalizeRecentFilings(payload: SecSubmissionPayload, limit = 12): SecFiling[] {
  const recent = payload.filings?.recent;
  if (!recent) return [];
  const rows: SecFiling[] = [];
  const length = Math.min(recent.form?.length ?? 0, recent.accessionNumber?.length ?? 0,
    recent.filingDate?.length ?? 0, recent.primaryDocument?.length ?? 0);
  for (let index = 0; index < length && rows.length < Math.max(0, limit); index += 1) {
    const form = recent.form?.[index] ?? "";
    const filed = recent.filingDate?.[index] ?? "";
    const accession = recent.accessionNumber?.[index] ?? "";
    const document = recent.primaryDocument?.[index] ?? "";
    if (!SEC_FORMS.has(form) || !isValidDate(filed) || !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
        document.includes("..") || document.includes("/")) continue;
    rows.push({
      form, filed, reportDate: isValidDate(recent.reportDate?.[index]) ? recent.reportDate![index] : null,
      accession, description: recent.primaryDocDescription?.[index] ?? null,
      url: "https://www.sec.gov/Archives/edgar/data/" + payload.cik + "/" + accession.replaceAll("-", "") + "/" + document,
    });
  }
  return rows;
}
