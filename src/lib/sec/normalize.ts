import { bankFacts, isBankFactId } from "./bank-facts";
import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecFinancialFact, SecFiling, SecSubmissionPayload, SecTickerRecord } from "./types";

const SEC_FORMS = new Set(["10-K", "10-K/A", "10-Q", "10-Q/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
const METRICS: Record<string, { label: string; tags: readonly string[]; kind: "duration" | "instant" }> = {
  revenue: { label: "Revenue", tags: ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"], kind: "duration" },
  grossProfit: { label: "Gross profit", tags: ["GrossProfit"], kind: "duration" },
  operatingIncome: { label: "Operating income", tags: ["OperatingIncomeLoss"], kind: "duration" },
  netIncome: { label: "Net income", tags: ["NetIncomeLoss"], kind: "duration" },
  totalAssets: { label: "Total assets", tags: ["Assets"], kind: "instant" },
  currentAssets: { label: "Current assets", tags: ["AssetsCurrent"], kind: "instant" },
  totalLiabilities: { label: "Total liabilities", tags: ["Liabilities"], kind: "instant" },
  currentLiabilities: { label: "Current liabilities", tags: ["LiabilitiesCurrent"], kind: "instant" },
  stockholdersEquity: { label: "Stockholders equity", tags: ["StockholdersEquity"], kind: "instant" },
  cashAndEquivalents: { label: "Cash and cash equivalents", tags: ["CashAndCashEquivalentsAtCarryingValue"], kind: "instant" },
  operatingCashFlow: { label: "Operating cash flow", tags: ["NetCashProvidedByUsedInOperatingActivities"], kind: "duration" },
  capitalExpenditures: { label: "Capital expenditures", tags: ["PaymentsToAcquirePropertyPlantAndEquipment"], kind: "duration" },
  debt: { label: "Reported debt and lease obligations", tags: ["DebtAndFinanceLeaseObligations", "DebtAndCapitalLeaseObligations"], kind: "instant" },
  debtCurrent: { label: "Current debt", tags: ["DebtAndFinanceLeaseObligationsCurrent", "DebtCurrent", "DebtAndCapitalLeaseObligationsCurrent", "LongTermDebtAndFinanceLeaseObligationsCurrent", "LongTermDebtCurrent"], kind: "instant" },
  debtNoncurrent: { label: "Noncurrent debt", tags: ["DebtAndFinanceLeaseObligationsNoncurrent", "DebtNoncurrent", "DebtAndCapitalLeaseObligationsNoncurrent", "LongTermDebtAndFinanceLeaseObligationsNoncurrent", "LongTermDebtNoncurrent"], kind: "instant" },
  shortTermBorrowings: { label: "Short-term borrowings", tags: ["ShortTermBorrowings", "ShortTermDebtCurrent"], kind: "instant" },
  sharesOutstanding: { label: "Common shares outstanding", tags: ["EntityCommonStockSharesOutstanding", "CommonStockSharesOutstanding"], kind: "instant" },
  ...bankFacts,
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

export function extractFinancialFactHistory(payload: SecCompanyFactsPayload, limit = 20): Record<string, SecFinancialFact[]> {
  const history: Record<string, SecFinancialFact[]> = {};
  for (const [metric, config] of Object.entries(METRICS)) {
    const byPeriod = new Map<string, SecFinancialFact>();
    for (const [taxonomy, tags] of Object.entries(payload.facts ?? {})) {
      for (const tag of config.tags) {
        const fact = tags[tag];
        if (!fact?.units) continue;
        for (const [unit, observations] of Object.entries(fact.units)) {
          if (isBankFactId(metric) && (taxonomy !== "us-gaap" || unit !== bankFacts[metric].unit)) continue;
          if (metric === "sharesOutstanding" && unit !== "shares") continue;
          if (["debt", "debtCurrent", "debtNoncurrent", "shortTermBorrowings"].includes(metric) && unit !== "USD") continue;
          for (const observation of observations) {
            if (!SEC_FORMS.has(observation.form ?? "") || !isValidDate(observation.end) ||
                !isValidDate(observation.filed) || !Number.isFinite(observation.val)) continue;
            const start = isValidDate(observation.start) ? observation.start : null;
            if ((config.kind === "instant" && start !== null) || (config.kind === "duration" && start === null)) continue;
            const candidate: SecFinancialFact = {
              metric, label: config.label, taxonomy, tag, unit, value: observation.val, start,
              end: observation.end, filed: observation.filed, form: observation.form!,
              fiscalYear: Number.isInteger(observation.fy) ? observation.fy! : null,
              fiscalPeriod: observation.fp ?? null, accession: observation.accn ?? null,
              frame: observation.frame ?? null,
              sourceUrl: observation.accn
                ? "https://www.sec.gov/Archives/edgar/data/" + payload.cik + "/" + observation.accn.replaceAll("-", "") + "/"
                : "https://www.sec.gov/edgar/browse/?CIK=" + payload.cik,
            };
            // Alternative debt or share-count tags can denote genuinely different components;
            // preserve the specific tag until the assessment can reconcile a matching family.
            const componentTag = ["debt", "debtCurrent", "debtNoncurrent", "shortTermBorrowings", "sharesOutstanding"].includes(metric) ? tag : "";
            const key = [start ?? "instant", candidate.end, candidate.form.replace(/\/A$/, ""), unit, componentTag].join("|");
            const previous = byPeriod.get(key);
            if (!previous || candidate.filed > previous.filed) byPeriod.set(key, candidate);
          }
        }
      }
    }
    history[metric] = [...byPeriod.values()]
      .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed))
      .slice(0, Math.max(0, limit));
  }
  return history;
}

export function extractFinancialFacts(payload: SecCompanyFactsPayload): SecFinancialFact[] {
  return Object.values(extractFinancialFactHistory(payload)).flatMap((rows) => rows.slice(0, 1));
}

export type FinancialRatio = { metric: string; label: string; value: number; unit: "percent" | "x"; periodEnd: string; periodStart: string | null; basis: string };
export function calculateFinancialRatios(history: Record<string, SecFinancialFact[]>): FinancialRatio[] {
  const latest = (metric: string) => history[metric]?.[0];
  const revenue = latest("revenue");
  const gross = latest("grossProfit");
  const operating = latest("operatingIncome");
  const income = latest("netIncome");
  const assets = latest("totalAssets");
  const currentAssets = latest("currentAssets");
  const liabilities = latest("totalLiabilities");
  const currentLiabilities = latest("currentLiabilities");
  const equity = latest("stockholdersEquity");
  const ratios: FinancialRatio[] = [];
  const addMargin = (metric: string, label: string, numerator?: SecFinancialFact) => {
    if (!revenue || !numerator || numerator.end !== revenue.end || numerator.start !== revenue.start ||
        numerator.unit !== revenue.unit || revenue.value === 0) return;
    ratios.push({ metric, label, value: numerator.value / revenue.value * 100, unit: "percent",
      periodEnd: revenue.end, periodStart: revenue.start, basis: "Same reported period; " + revenue.form });
  };
  addMargin("grossMargin", "Gross margin", gross);
  addMargin("operatingMargin", "Operating margin", operating);
  addMargin("netMargin", "Net margin", income);
  const addBalanceRatio = (metric: string, label: string, numerator?: SecFinancialFact, denominator?: SecFinancialFact) => {
    if (!numerator || !denominator || numerator.end !== denominator.end || numerator.unit !== denominator.unit || denominator.value === 0) return;
    ratios.push({ metric, label, value: numerator.value / denominator.value, unit: "x",
      periodEnd: numerator.end, periodStart: null, basis: "Reported balance-sheet values at period end" });
  };
  addBalanceRatio("currentRatio", "Current ratio", currentAssets, currentLiabilities);
  addBalanceRatio("debtToEquity", "Liabilities to equity", liabilities, equity);
  addBalanceRatio("assetCoverage", "Assets to liabilities", assets, liabilities);
  return ratios.filter((ratio) => Number.isFinite(ratio.value));
}

export function normalizeRecentFilings(payload: SecSubmissionPayload, limit = 12): SecFiling[] {
  const recent = payload.filings?.recent;
  if (!recent) return [];
  const rows: SecFiling[] = [];
  const length = Math.min(recent.form?.length ?? 0, recent.accessionNumber?.length ?? 0,
    recent.filingDate?.length ?? 0, recent.primaryDocument?.length ?? 0);
  for (let index = 0; index < length && rows.length < Math.max(0, limit); index += 1) {
    const form = recent.form?.[index] ?? "", filed = recent.filingDate?.[index] ?? "";
    const accession = recent.accessionNumber?.[index] ?? "", document = recent.primaryDocument?.[index] ?? "";
    if (!SEC_FORMS.has(form) || !isValidDate(filed) || !/^\d{10}-\d{2}-\d{6}$/.test(accession) ||
        document.includes("..") || document.includes("/") || !/^[a-zA-Z0-9_.-]+$/.test(document)) continue;
    rows.push({ form, filed, reportDate: isValidDate(recent.reportDate?.[index]) ? recent.reportDate![index] : null,
      accession, description: recent.primaryDocDescription?.[index] ?? null,
      url: "https://www.sec.gov/Archives/edgar/data/" + payload.cik + "/" + accession.replaceAll("-", "") + "/" + document });
  }
  return rows;
}
