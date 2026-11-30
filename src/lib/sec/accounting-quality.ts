import type { SecFinancialFact } from "./types";

const SOURCE = "SEC EDGAR Company Facts";
const DAY = 86_400_000;
const ANNUAL_FORMS = new Set(["10-K", "20-F", "40-F"]);
const PERIODIC_FORMS = new Set([...ANNUAL_FORMS, "10-Q"]);
const SEC_URL = /^https:\/\/www\.sec\.gov\/(?:Archives\/edgar\/data\/\d{1,10}\/\d{18}\/|edgar\/browse\/\?CIK=\d{1,10})$/;

export type AccountingQualityObservation = {
  metric: string;
  label: string;
  value: number;
  unit: "percent" | "x" | "days";
  periodStart: string | null;
  periodEnd: string;
  filed: string;
  basis: string;
  sourceUrls: string[];
};
export type AccountingQualityEvidence = {
  status: "ok" | "partial" | "unavailable";
  source: string;
  retrievedAt: string;
  observations: AccountingQualityObservation[];
  unavailable: { metric: string; label: string; reason: string }[];
  cautions: string[];
};

const definitions = {
  freeCashFlowMargin: ["Annual free cash flow margin", "Operating cash flow less reported property and equipment purchases / revenue", "percent"],
  returnOnEquity: ["Annual return on equity", "Net income / average opening and closing stockholders' equity", "percent"],
  returnOnAssets: ["Annual return on assets", "Net income / average opening and closing assets", "percent"],
  operatingCashConversion: ["Annual operating cash conversion", "Operating cash flow / positive net income", "x"],
  annualBasicEpsGrowth: ["Annual basic EPS growth", "Consecutive reported annual basic EPS; no independent split adjustment", "percent"],
  annualDilutedEpsGrowth: ["Annual diluted EPS growth", "Consecutive reported annual diluted EPS; no independent split adjustment", "percent"],
  quarterlyDilutedEpsGrowth: ["Quarterly diluted EPS growth", "Same-length standalone reported quarters approximately one year apart; no independent split adjustment", "percent"],
  weightedBasicShareGrowth: ["Annual weighted-average basic share change", "Consecutive annual weighted-average basic share counts; not an outstanding-share comparison", "percent"],
  weightedDilutedShareGrowth: ["Annual weighted-average diluted share change", "Consecutive annual weighted-average diluted share counts; not an outstanding-share comparison", "percent"],
  weightedShareDilutionSpread: ["Annual weighted diluted/basic share spread", "Additional diluted weighted-average shares / basic weighted-average shares", "percent"],
  researchIntensity: ["Annual R&D / revenue", "Research and development expense / revenue", "percent"],
  stockCompensationIntensity: ["Annual share-based compensation / revenue", "Reported share-based compensation / revenue", "percent"],
  capexIntensity: ["Annual capital expenditure / revenue", "Property and equipment purchases / revenue", "percent"],
  dividendPayoutRatio: ["Annual cash dividends / net income", "Reported cash dividend payments / positive net income", "percent"],
  buybackIntensity: ["Annual common stock repurchases / revenue", "Reported cash payments for common-stock repurchases / revenue", "percent"],
  shareIssuanceIntensity: ["Annual common stock issue proceeds / revenue", "Reported common-stock issuance proceeds / revenue", "percent"],
  interestCoverage: ["Annual operating income / interest expense", "Operating income / explicitly reported non-operating interest expense", "x"],
  inventoryTurnover: ["Annual inventory turnover", "Cost of revenue / average opening and closing net inventory", "x"],
  receivablesTurnover: ["Annual revenue / net current receivables", "Revenue / average opening and closing net current accounts receivable; revenue is not necessarily credit sales", "x"],
  inventoryDays: ["Annual inventory days", "Actual fiscal-year days / inventory turnover", "days"],
  receivableDays: ["Annual receivable days proxy", "Actual fiscal-year days / revenue-to-current-receivables ratio; not actual collection time", "days"],
  cashRatio: ["Reported cash / current liabilities", "Cash and cash equivalents only / current liabilities at the same balance-sheet date", "x"],
} as const;
type Metric = keyof typeof definitions;
type History = Record<string, SecFinancialFact[]>;

function day(value: string | null): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : null;
}

function baseForm(f: SecFinancialFact) {
  return f.form.replace(/\/A$/, "");
}

function eligible(f: SecFinancialFact, unit: string, cutoff: number) {
  const end = day(f.end), filed = day(f.filed);
  return f.taxonomy === "us-gaap" && f.unit === unit && Number.isFinite(f.value) &&
    end !== null && filed !== null && end <= filed && filed <= cutoff &&
    PERIODIC_FORMS.has(baseForm(f)) && SEC_URL.test(f.sourceUrl);
}

// A later periodic report may restate earlier values. Reject conflicting
// observations at the most recent filing date instead of selecting one arbitrarily.
function uniquePeriods(rows: SecFinancialFact[]): SecFinancialFact[] {
  const periods = new Map<string, SecFinancialFact[]>();
  for (const fact of rows) {
    const key = (fact.start ?? "instant") + "|" + fact.end;
    const prior = periods.get(key);
    if (!prior || fact.filed > prior[0].filed) periods.set(key, [fact]);
    else if (fact.filed === prior[0].filed) prior.push(fact);
  }
  return [...periods.values()].flatMap(group => group.some(f =>
    f.value !== group[0].value || f.tag !== group[0].tag) ? [] : [group[0]])
    .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed) ||
      (b.start ?? "").localeCompare(a.start ?? ""));
}

function periodDays(f: SecFinancialFact): number | null {
  const start = day(f.start), end = day(f.end);
  return start === null || end === null || end < start ? null : (end - start) / DAY + 1;
}

function samePeriod(a: SecFinancialFact, b: SecFinancialFact): boolean {
  return a.start === b.start && a.end === b.end && a.unit === b.unit;
}

function sameSeries(a: SecFinancialFact, b: SecFinancialFact) {
  return a.tag === b.tag && a.taxonomy === b.taxonomy && a.unit === b.unit;
}

/** Additional dated industrial accounting observations, not score inputs,
 * forward estimates, or proof of a corporate action. USD-only for consistent
 * comparability with existing fundamental research, preserving non-USD raw facts. */
export function assessAccountingQuality(history: History, retrievedAt: string, now = new Date()): AccountingQualityEvidence {
  const observations: AccountingQualityObservation[] = [], cautions: string[] = [];
  const retrieved = Date.parse(retrievedAt), checked = +now;
  const fresh = Number.isFinite(retrieved) && Number.isFinite(checked) &&
    retrieved <= checked && checked - retrieved <= 2 * DAY;
  const metricRows = (metric: string, unit = "USD") => fresh ?
    (history[metric] ?? []).filter(f => eligible(f, unit, retrieved)) : [];

  const annual = (metric: string, unit = "USD") => uniquePeriods(metricRows(metric, unit).filter(f => {
    const n = periodDays(f);
    return ANNUAL_FORMS.has(baseForm(f)) && n !== null && n >= 330 && n <= 400;
  }));
  const quarterly = (metric: string, unit = "USD") => uniquePeriods(metricRows(metric, unit).filter(f => {
    const n = periodDays(f);
    return baseForm(f) === "10-Q" && n !== null && n >= 75 && n <= 105;
  }));
  const recent = (facts: SecFinancialFact[], maxAge: number) => {
    const f = facts[0];
    return f && checked - day(f.end)! <= maxAge * DAY ? f : undefined;
  };
  const recentAnnual = (metric: string, unit = "USD") => recent(annual(metric, unit), 500);
  const balanceAt = (metric: string, date: string) =>
    uniquePeriods(metricRows(metric).filter(f => f.start === null && f.end === date))[0];

  function record(metric: Metric, value: number, anchor: SecFinancialFact, rows: SecFinancialFact[], detail = "") {
    if (!Number.isFinite(value)) return;
    const [label, basis, unit] = definitions[metric];
    observations.push({ metric, label, value, unit, periodStart: anchor.start, periodEnd: anchor.end,
      filed: rows.reduce((latest, fact) => fact.filed > latest ? fact.filed : latest, anchor.filed),
      basis: basis + detail,
      sourceUrls: [...new Set(rows.map(f => f.sourceUrl))],
    });
  }

  const alignAnnual = (metric: string, anchor: SecFinancialFact, unit = "USD") =>
    annual(metric, unit).find(f => samePeriod(f, anchor));
  const revenue = recentAnnual("revenue");
  const income = recentAnnual("netIncome");
  const cashFlow = recentAnnual("operatingCashFlow");
  const capex = cashFlow && alignAnnual("capitalExpenditures", cashFlow);
  if (revenue && revenue.value > 0) {
    if (cashFlow && capex && capex.value >= 0 && samePeriod(cashFlow, revenue)) {
      record("freeCashFlowMargin", (cashFlow.value - capex.value) / revenue.value * 100, revenue, [cashFlow, capex, revenue]);
    }
    const intensity = (metric: Metric, factMetric: string) => {
      const amount = alignAnnual(factMetric, revenue);
      if (amount && amount.value >= 0) record(metric, amount.value / revenue.value * 100, revenue, [amount, revenue]);
    };
    intensity("researchIntensity", "researchAndDevelopment");
    intensity("stockCompensationIntensity", "stockBasedCompensation");
    intensity("capexIntensity", "capitalExpenditures");
    intensity("buybackIntensity", "commonStockRepurchases");
    intensity("shareIssuanceIntensity", "commonStockIssuanceProceeds");
  }
  if (income && income.value > 0) {
    const cf = alignAnnual("operatingCashFlow", income);
    if (cf) record("operatingCashConversion", cf.value / income.value, income, [cf, income]);
    const dividends = alignAnnual("dividendsPaid", income);
    if (dividends && dividends.value >= 0) record("dividendPayoutRatio", dividends.value / income.value * 100, income, [dividends, income]);
  }

  // Opening and closing balance values must bracket the exact reported year.
  // End-of-period assets or equity alone are not average capital.
  function averageBalance(metric: string, anchor: SecFinancialFact, allowZero = false) {
    const start = day(anchor.start);
    if (start === null) return;
    const from = balanceAt(metric, new Date(start - DAY).toISOString().slice(0, 10));
    const to = balanceAt(metric, anchor.end);
    if (!from || !to || !sameSeries(from, to) || from.value < 0 || to.value < 0 ||
        (!allowZero && (from.value === 0 || to.value === 0))) return;
    const mean = from.value / 2 + to.value / 2;
    return mean > 0 && Number.isFinite(mean) ? { mean, rows: [from, to] } : undefined;
  }

  if (income) {
    const equity = averageBalance("stockholdersEquity", income);
    const assets = averageBalance("totalAssets", income);
    if (equity) record("returnOnEquity", income.value / equity.mean * 100, income, [income, ...equity.rows]);
    if (assets) record("returnOnAssets", income.value / assets.mean * 100, income, [income, ...assets.rows]);
  }

  if (revenue && revenue.value > 0) {
    const receivables = averageBalance("accountsReceivable", revenue, true);
    if (receivables) {
      const turnover = revenue.value / receivables.mean;
      const rows = [revenue, ...receivables.rows];
      record("receivablesTurnover", turnover, revenue, rows);
      record("receivableDays", periodDays(revenue)! / turnover, revenue, rows);
    }
  }
  const cost = recentAnnual("costOfRevenue");
  if (cost && cost.value > 0) {
    const inventory = averageBalance("inventory", cost, true);
    if (inventory) {
      const turnover = cost.value / inventory.mean;
      const rows = [cost, ...inventory.rows];
      record("inventoryTurnover", turnover, cost, rows);
      record("inventoryDays", periodDays(cost)! / turnover, cost, rows);
    }
  }
  const operating = recentAnnual("operatingIncome");
  if (operating) {
    const interest = alignAnnual("nonoperatingInterestExpense", operating);
    if (interest && interest.value > 0) record("interestCoverage", operating.value / interest.value, operating, [operating, interest]);
  }
  const currentLiabilities = recent(uniquePeriods(metricRows("currentLiabilities").filter(f => f.start === null)), 500);
  if (currentLiabilities && currentLiabilities.value > 0) {
    const cash = balanceAt("cashAndEquivalents", currentLiabilities.end);
    if (cash && cash.value >= 0) record("cashRatio", cash.value / currentLiabilities.value, currentLiabilities, [cash, currentLiabilities]);
  }

  function yearGrowth(metric: Metric, factMetric: string, unit: string, quarter = false) {
    const rows = (quarter ? quarterly : annual)(factMetric, unit);
    const latest = recent(rows, quarter ? 180 : 500);
    if (!latest) return;
    const earlier = rows.find(prior => {
      const endGap = (day(latest.end)! - day(prior.end)!) / DAY;
      const startGap = (day(latest.start)! - day(prior.start)!) / DAY;
      const gap = (day(latest.start)! - day(prior.end)!) / DAY;
      if (!sameSeries(latest, prior)) return false;
      return quarter ? endGap >= 350 && endGap <= 380 && startGap >= 350 && startGap <= 380 &&
        Math.abs(periodDays(latest)! - periodDays(prior)!) <= 7 :
        endGap >= 330 && endGap <= 400 && gap >= 1 && gap <= 7;
    });
    if (earlier && earlier.value > 0 && (unit !== "shares" || latest.value > 0)) {
      record(metric, (latest.value / earlier.value - 1) * 100, latest, [latest, earlier], "; prior period ended " + earlier.end);
    }
  }
  yearGrowth("annualBasicEpsGrowth", "basicEps", "USD/shares");
  yearGrowth("annualDilutedEpsGrowth", "dilutedEps", "USD/shares");
  yearGrowth("quarterlyDilutedEpsGrowth", "dilutedEps", "USD/shares", true);
  yearGrowth("weightedBasicShareGrowth", "weightedBasicShares", "shares");
  yearGrowth("weightedDilutedShareGrowth", "weightedDilutedShares", "shares");
  const basic = recentAnnual("weightedBasicShares", "shares");
  if (basic && basic.value > 0) {
    const diluted = alignAnnual("weightedDilutedShares", basic, "shares");
    if (diluted && diluted.value >= basic.value) record("weightedShareDilutionSpread", (diluted.value / basic.value - 1) * 100, basic, [basic, diluted]);
  }

  const value = (metric: Metric) => observations.find(row => row.metric === metric);
  const conversion = value("operatingCashConversion");
  const margin = value("freeCashFlowMargin");
  const shareGrowth = value("weightedBasicShareGrowth");
  const shareSpread = value("weightedShareDilutionSpread");
  if (conversion && conversion.value < 1) cautions.push("Annual operating cash flow was below positive reported net income for the year ended " + conversion.periodEnd + "; review accruals and working capital.");
  if (margin && margin.value < 0) cautions.push("Reported annual free cash flow margin was negative for the year ended " + margin.periodEnd + ".");
  if (shareGrowth && shareGrowth.value > 0) cautions.push("Reported weighted-average basic shares rose " + shareGrowth.value.toFixed(1) + "% versus the prior annual period; review issuance, buybacks and corporate actions.");
  if (shareSpread && shareSpread.value > 0) cautions.push("Reported annual diluted weighted-average shares exceeded basic shares; this is not proof of executed dilution.");
  if (observations.some(o => /EpsGrowth|ShareGrowth|ShareDilution/.test(o.metric))) cautions.push("Reported EPS and weighted-share comparisons have no independent split adjustment and do not establish current shares outstanding or future dilution.");

  const byId = new Map(observations.map(o => [o.metric, o]));
  const missingReason = fresh ? "Comparable, recent reported inputs are missing, unaligned, non-USD, conflicting or not meaningful." : "SEC retrieval is unavailable, undated or stale.";
  const metrics = Object.keys(definitions) as Metric[];
  const unavailable = metrics.filter(metric => !byId.has(metric)).map(metric => ({ metric, label: definitions[metric][0], reason: missingReason }));
  return {
    status: observations.length === metrics.length ? "ok" : observations.length ? "partial" : "unavailable",
    source: SOURCE, retrievedAt, observations: metrics.flatMap(metric => {
      const row = byId.get(metric);
      return row ? [row] : [];
    }), unavailable, cautions,
  };
}
