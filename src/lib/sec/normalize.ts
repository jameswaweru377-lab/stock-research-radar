import { bankFacts, isBankFactId } from "./bank-facts";
import type { SecCompanyFactsPayload, SecCompanyTickersPayload, SecFinancialFact, SecFiling, SecSubmissionPayload, SecTickerRecord } from "./types";

const SEC_FORMS = new Set(["10-K", "10-K/A", "10-Q", "10-Q/A", "20-F", "20-F/A", "40-F", "40-F/A"]);
/** `fallbackTags` fill only the periods that none of `tags` reports, so two names for one figure never conflict. */
type MetricDefinition = { label: string; tags: readonly string[]; fallbackTags?: readonly string[]; kind: "duration" | "instant"; unit?: string; nonnegative?: boolean };
const METRICS: Record<string, MetricDefinition> = {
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
  // NVIDIA, Amazon and others file capital spending as "productive assets" instead.
  capitalExpenditures: { label: "Capital expenditures", tags: ["PaymentsToAcquirePropertyPlantAndEquipment"], fallbackTags: ["PaymentsToAcquireProductiveAssets"], kind: "duration" },
  debt: { label: "Reported debt and lease obligations", tags: ["DebtAndFinanceLeaseObligations", "DebtAndCapitalLeaseObligations"], kind: "instant" },
  debtCurrent: { label: "Current debt", tags: ["DebtAndFinanceLeaseObligationsCurrent", "DebtCurrent", "DebtAndCapitalLeaseObligationsCurrent", "LongTermDebtAndFinanceLeaseObligationsCurrent", "LongTermDebtCurrent"], kind: "instant" },
  debtNoncurrent: { label: "Noncurrent debt", tags: ["DebtAndFinanceLeaseObligationsNoncurrent", "DebtNoncurrent", "DebtAndCapitalLeaseObligationsNoncurrent", "LongTermDebtAndFinanceLeaseObligationsNoncurrent", "LongTermDebtNoncurrent"], kind: "instant" },
  shortTermBorrowings: { label: "Short-term borrowings", tags: ["ShortTermBorrowings", "ShortTermDebtCurrent"], kind: "instant" },
  sharesOutstanding: { label: "Common shares outstanding", tags: ["EntityCommonStockSharesOutstanding", "CommonStockSharesOutstanding"], kind: "instant" },
  // Preserve different accounting concepts rather than substituting them for each
  // other (for example, weighted-average EPS shares are not shares outstanding).
  basicEps: { label: "Basic earnings per share", tags: ["EarningsPerShareBasic"], kind: "duration", unit: "currency/shares" },
  dilutedEps: { label: "Diluted earnings per share", tags: ["EarningsPerShareDiluted"], kind: "duration", unit: "currency/shares" },
  weightedBasicShares: { label: "Weighted-average basic shares", tags: ["WeightedAverageNumberOfSharesOutstandingBasic"], kind: "duration", unit: "shares", nonnegative: true },
  weightedDilutedShares: { label: "Weighted-average diluted shares", tags: ["WeightedAverageNumberOfDilutedSharesOutstanding"], kind: "duration", unit: "shares", nonnegative: true },
  sharesIssued: { label: "Common shares issued", tags: ["CommonStockSharesIssued"], kind: "instant", unit: "shares", nonnegative: true },
  incomeToCommon: { label: "Net income available to common stockholders", tags: ["NetIncomeLossAvailableToCommonStockholdersBasic"], kind: "duration" },
  pretaxIncome: { label: "Income before tax", tags: ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"], kind: "duration" },
  incomeTaxExpense: { label: "Income tax expense or benefit", tags: ["IncomeTaxExpenseBenefit"], kind: "duration" },
  costOfRevenue: { label: "Cost of revenue", tags: ["CostOfRevenue", "CostOfGoodsAndServicesSold"], kind: "duration", nonnegative: true },
  operatingExpenses: { label: "Operating expenses", tags: ["OperatingExpenses"], kind: "duration", nonnegative: true },
  researchAndDevelopment: { label: "Research and development expense", tags: ["ResearchAndDevelopmentExpense"], kind: "duration", nonnegative: true },
  sellingGeneralAdministrative: { label: "Selling, general and administrative expense", tags: ["SellingGeneralAndAdministrativeExpense"], kind: "duration", nonnegative: true },
  interestExpense: { label: "Interest expense", tags: ["InterestExpense"], kind: "duration", nonnegative: true },
  nonoperatingInterestExpense: { label: "Non-operating interest expense", tags: ["InterestExpenseNonOperating"], kind: "duration", nonnegative: true },
  depreciationAmortization: { label: "Depreciation, depletion and amortization", tags: ["DepreciationDepletionAndAmortization"], kind: "duration", nonnegative: true },
  stockBasedCompensation: { label: "Share-based compensation", tags: ["ShareBasedCompensation"], kind: "duration", nonnegative: true },
  dividendsPaid: { label: "Cash dividends paid", tags: ["PaymentsOfDividends"], kind: "duration", nonnegative: true },
  commonDividendsPaid: { label: "Common stock dividends paid", tags: ["PaymentsOfDividendsCommonStock"], kind: "duration", nonnegative: true },
  dividendsPerShareDeclared: { label: "Common dividends declared per share", tags: ["CommonStockDividendsPerShareDeclared"], kind: "duration", unit: "currency/shares", nonnegative: true },
  commonStockRepurchases: { label: "Cash paid to repurchase common stock", tags: ["PaymentsForRepurchaseOfCommonStock"], kind: "duration", nonnegative: true },
  commonStockIssuanceProceeds: { label: "Proceeds from issuing common stock", tags: ["ProceedsFromIssuanceOfCommonStock"], kind: "duration", nonnegative: true },
  stockOptionExerciseProceeds: { label: "Proceeds from exercising stock options", tags: ["ProceedsFromStockOptionsExercised"], kind: "duration", nonnegative: true },
  investingCashFlow: { label: "Investing cash flow", tags: ["NetCashProvidedByUsedInInvestingActivities"], kind: "duration" },
  financingCashFlow: { label: "Financing cash flow", tags: ["NetCashProvidedByUsedInFinancingActivities"], kind: "duration" },
  debtIssuanceProceeds: { label: "Long-term debt issuance proceeds", tags: ["ProceedsFromIssuanceOfLongTermDebt"], kind: "duration", nonnegative: true },
  debtRepayments: { label: "Long-term debt repayments", tags: ["RepaymentsOfLongTermDebt"], kind: "duration", nonnegative: true },
  acquisitionCashPayments: { label: "Acquisition payments, net of cash acquired", tags: ["PaymentsToAcquireBusinessesNetOfCashAcquired"], kind: "duration" },
  intangibleAcquisitionPayments: { label: "Payments to acquire intangible assets", tags: ["PaymentsToAcquireIntangibleAssets"], kind: "duration", nonnegative: true },
  propertyDisposalProceeds: { label: "Proceeds from sales of property and equipment", tags: ["ProceedsFromSaleOfPropertyPlantAndEquipment"], kind: "duration", nonnegative: true },
  inventory: { label: "Net inventory", tags: ["InventoryNet"], kind: "instant", nonnegative: true },
  accountsReceivable: { label: "Net current accounts receivable", tags: ["AccountsReceivableNetCurrent"], kind: "instant", nonnegative: true },
  accountsPayable: { label: "Current accounts payable", tags: ["AccountsPayableCurrent"], kind: "instant", nonnegative: true },
  shortTermInvestments: { label: "Short-term investments", tags: ["ShortTermInvestments"], kind: "instant", nonnegative: true },
  restrictedAndEquivalentsCash: { label: "Cash, equivalents and restricted cash", tags: ["CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"], kind: "instant", nonnegative: true },
  propertyPlantEquipment: { label: "Net property, plant and equipment", tags: ["PropertyPlantAndEquipmentNet"], kind: "instant", nonnegative: true },
  goodwill: { label: "Goodwill", tags: ["Goodwill"], kind: "instant", nonnegative: true },
  intangibleAssets: { label: "Net intangible assets excluding goodwill", tags: ["IntangibleAssetsNetExcludingGoodwill"], kind: "instant", nonnegative: true },
  retainedEarnings: { label: "Retained earnings or accumulated deficit", tags: ["RetainedEarningsAccumulatedDeficit"], kind: "instant" },
  deferredRevenueCurrent: { label: "Current contract liabilities", tags: ["ContractWithCustomerLiabilityCurrent"], kind: "instant", nonnegative: true },
  operatingLeaseLiabilityCurrent: { label: "Current operating lease liability", tags: ["OperatingLeaseLiabilityCurrent"], kind: "instant", nonnegative: true },
  operatingLeaseLiabilityNoncurrent: { label: "Noncurrent operating lease liability", tags: ["OperatingLeaseLiabilityNoncurrent"], kind: "instant", nonnegative: true },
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
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

const currencies = new Set(Intl.supportedValuesOf("currency"));
function validMetricUnit(metric: string, config: MetricDefinition, taxonomy: string, tag: string, unit: string): boolean {
  if (isBankFactId(metric)) return taxonomy === "us-gaap" && unit === bankFacts[metric].unit;
  if (taxonomy === "dei") return metric === "sharesOutstanding" && tag === "EntityCommonStockSharesOutstanding" && unit === "shares";
  if (taxonomy !== "us-gaap" && taxonomy !== "ifrs-full") return false;
  if (tag === "EntityCommonStockSharesOutstanding") return false;
  if (metric === "sharesOutstanding" || config.unit === "shares") return unit === "shares";
  if (["debt", "debtCurrent", "debtNoncurrent", "shortTermBorrowings"].includes(metric)) return unit === "USD";
  if (config.unit === "currency/shares") return unit.endsWith("/shares") && currencies.has(unit.slice(0, -7));
  return currencies.has(unit);
}

/** `longer` lets a caller keep more rows for a few metrics (for example five fiscal years of
 * revenue) without growing every metric's history. */
/** `only` limits the work to some metrics (for example the lifecycle phase as of a past date). */
export function extractFinancialFactHistory(payload: SecCompanyFactsPayload, limit = 20, now = new Date(), longer: Readonly<Record<string, number>> = {}, only?: ReadonlySet<string>): Record<string, SecFinancialFact[]> {
  const history: Record<string, SecFinancialFact[]> = {};
  const cutoff = Number.isFinite(+now) ? now.toISOString().slice(0, 10) : null;
  const cik = normalizeCik(payload.cik);
  if (!cutoff || !cik || cik === "0000000000") return history;
  for (const [metric, config] of Object.entries(METRICS)) {
    if (only && !only.has(metric)) continue;
    const byPeriod = new Map<string, { fact: SecFinancialFact; conflict: boolean }>();
    const newestComparable = new Map<string, { fact: SecFinancialFact; conflict: boolean }>();
    const primaryPeriods = new Set<string>();
    for (const [taxonomy, tags] of Object.entries(payload.facts ?? {})) {
      for (const tag of [...config.tags, ...(config.fallbackTags ?? [])]) {
        const fallback = !config.tags.includes(tag);
        const fact = tags[tag];
        if (!fact?.units) continue;
        for (const [unit, observations] of Object.entries(fact.units)) {
          if (!validMetricUnit(metric, config, taxonomy, tag, unit) || !Array.isArray(observations)) continue;
          for (const observation of observations) {
            if (!observation || !SEC_FORMS.has(observation.form ?? "") || !isValidDate(observation.end) ||
                !isValidDate(observation.filed) || observation.end > observation.filed || observation.filed > cutoff ||
                !Number.isFinite(observation.val) || (config.nonnegative && observation.val < 0) ||
                (unit === "shares" && (observation.val < 0 || observation.val > Number.MAX_SAFE_INTEGER)) ||
                (observation.accn !== undefined && (typeof observation.accn !== "string" || !/^\d{10}-\d{2}-\d{6}$/.test(observation.accn)))) continue;
            const start = isValidDate(observation.start) ? observation.start : null;
            if ((config.kind === "instant" && observation.start !== undefined) ||
                (config.kind === "duration" && (start === null || start > observation.end))) continue;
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
            const comparableKey = [start ?? "instant", candidate.end, unit, componentTag].join("|");
            if (fallback && primaryPeriods.has(comparableKey)) continue;
            if (!fallback) primaryPeriods.add(comparableKey);
            const key = comparableKey + "|" + candidate.form.replace(/\/A$/, "");
            const newest = newestComparable.get(comparableKey);
            if (!newest || candidate.filed > newest.fact.filed) newestComparable.set(comparableKey, {fact:candidate,conflict:false});
            else if (candidate.filed === newest.fact.filed && candidate.value !== newest.fact.value) newest.conflict = true;
            const previous = byPeriod.get(key);
            if (!previous || candidate.filed > previous.fact.filed) byPeriod.set(key, { fact: candidate, conflict: false });
            else if (candidate.filed === previous.fact.filed && candidate.value !== previous.fact.value) previous.conflict = true;
          }
        }
      }
    }
    history[metric] = [...byPeriod].filter(([key,row]) => !row.conflict && !newestComparable.get(key.slice(0,key.lastIndexOf("|")))?.conflict).map(([,row]) => row.fact)
      .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed) || Number(b.unit === "USD") - Number(a.unit === "USD"))
      .slice(0, Math.max(0, Object.hasOwn(longer, metric) ? longer[metric] : limit));
  }
  return history;
}

export function extractFinancialFacts(payload: SecCompanyFactsPayload, now = new Date()): SecFinancialFact[] {
  return Object.values(extractFinancialFactHistory(payload, 20, now)).flatMap((rows) => rows.slice(0, 1));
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
        numerator.unit !== revenue.unit || revenue.value <= 0) return;
    ratios.push({ metric, label, value: numerator.value / revenue.value * 100, unit: "percent",
      periodEnd: revenue.end, periodStart: revenue.start, basis: "Same reported period; " + revenue.form });
  };
  addMargin("grossMargin", "Gross margin", gross);
  addMargin("operatingMargin", "Operating margin", operating);
  addMargin("netMargin", "Net margin", income);
  const addBalanceRatio = (metric: string, label: string, numerator?: SecFinancialFact, denominator?: SecFinancialFact) => {
    if (!numerator || !denominator || numerator.end !== denominator.end || numerator.unit !== denominator.unit || denominator.value <= 0) return;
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
