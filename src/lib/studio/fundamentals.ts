import { assessAccountingQuality } from "../sec/accounting-quality";
import { deriveOfficialReview } from "../sec/events";
import { getSecResearch, type SecResearchResult } from "../sec/service";
import { classifyLifecycle, lifecycleYearsFromHistory } from "../sec/lifecycle-phase";
import type { SecFinancialFact } from "../sec/types";
import type { FundamentalEvidence } from "./types";

const SOURCE = "SEC EDGAR Company Facts";
const DAY_MS = 86_400_000;
const ANNUAL_MAX_AGE_DAYS = 500;
const BALANCE_MAX_AGE_DAYS = 500;
const SHARES_MAX_AGE_DAYS = 180;
const ANNUAL_FORMS = new Set(["10-K", "20-F", "40-F"]);
const PERIODIC_FORMS = new Set([...ANNUAL_FORMS, "10-Q"]);
type History = Record<string, SecFinancialFact[]>;

function day(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
}

function ageDays(date: string, now: Date): number {
  const ms = day(date);
  return ms === null ? Infinity : (now.getTime() - ms) / DAY_MS;
}

function baseForm(fact: SecFinancialFact): string {
  return fact.form.replace(/\/A$/, "");
}

function eligible(fact: SecFinancialFact, now: Date, unit: string) {
  const end = day(fact.end);
  const filed = day(fact.filed);
  return fact.unit === unit && Number.isFinite(fact.value) && end !== null && filed !== null &&
    end <= filed && filed <= now.getTime() && PERIODIC_FORMS.has(baseForm(fact));
}

function annualFacts(history: History, metric: string, now: Date): SecFinancialFact[] {
  const periods = new Map<string, SecFinancialFact>();
  for (const fact of history[metric] ?? []) {
    if (!eligible(fact, now, "USD") || !ANNUAL_FORMS.has(baseForm(fact))) continue;
    const from = day(fact.start), to = day(fact.end);
    if (from === null || to === null || (to - from) / DAY_MS + 1 < 330 || (to - from) / DAY_MS + 1 > 400) continue;
    const key = fact.start + "|" + fact.end;
    const prior = periods.get(key);
    if (!prior || fact.filed > prior.filed) periods.set(key, fact);
  }
  return [...periods.values()].sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
}

/** Same-length, stand-alone reported quarters, approximately one year apart. */
function quarterlyGrowth(history:History,metric:string,now:Date){
 const rows=(history[metric]??[]).filter(f=>eligible(f,now,"USD")&&baseForm(f)==="10-Q"&&f.start!==null&&day(f.start)!==null&&day(f.end)!==null&&day(f.end)!-day(f.start)!>=75*DAY_MS&&day(f.end)!-day(f.start)!<=105*DAY_MS)
  .sort((a,b)=>b.end.localeCompare(a.end)||b.filed.localeCompare(a.filed));
 const latest=rows[0];
 if(!latest||ageDays(latest.end,now)>180)return {rate:null,asOf:null};
 const prior=rows.find(f=>{const age=(day(latest.end)!-day(f.end)!)/DAY_MS;return age>=350&&age<=380&&f.tag===latest.tag&&f.taxonomy===latest.taxonomy;});
 return {rate:growth(latest,prior??null),asOf:latest.end};
}
function recentAnnual(rows: SecFinancialFact[], now: Date): SecFinancialFact | null {
  const latest = rows[0];
  return latest && ageDays(latest.end, now) <= ANNUAL_MAX_AGE_DAYS ? latest : null;
}

function samePeriod(a: SecFinancialFact | null, b: SecFinancialFact | null): boolean {
  return a !== null && b !== null && a.start === b.start && a.end === b.end && a.unit === b.unit;
}

function previousAnnual(latest: SecFinancialFact, rows: SecFinancialFact[]): SecFinancialFact | null {
  const start = day(latest.start), end = day(latest.end);
  if (start === null || end === null) return null;
  // Require an adjacent reported annual period. A missing year is not treated as
  // a one-year change and quarterly/cumulative observations are never annualized.
  return rows.find(prior => {
    const priorEnd = day(prior.end);
    if (priorEnd === null) return false;
    const spacing = (end - priorEnd) / DAY_MS;
    const gap = (start - priorEnd) / DAY_MS;
    return spacing >= 330 && spacing <= 400 && gap >= 1 && gap <= 7;
  }) ?? null;
}

function growth(latest: SecFinancialFact | null, prior: SecFinancialFact | null): number | null {
  if (!latest || !prior || prior.value <= 0) return null;
  const rate = (latest.value / prior.value - 1) * 100;
  return Number.isFinite(rate) ? rate : null;
}

function instantFacts(history: History, metric: string, now: Date, unit = "USD", maxAge = BALANCE_MAX_AGE_DAYS): SecFinancialFact[] {
  return (history[metric] ?? []).filter(fact => fact.start === null && eligible(fact, now, unit) &&
    ageDays(fact.end, now) <= maxAge && fact.value >= 0)
    .sort((a, b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed));
}

function matchedBalance(history: History, now: Date) {
  const asset = instantFacts(history, "totalAssets", now)[0];
  const liability = instantFacts(history, "totalLiabilities", now)[0];
  if (!asset || asset.value <= 0 || !liability || liability.end !== asset.end) return null;
  const percent = liability.value / asset.value * 100;
  return Number.isFinite(percent) ? { asset, liability, percent } : null;
}

type DebtEvidence = { percent: number; basis: string };
function reportedDebt(history: History, now: Date, asset: SecFinancialFact, liability?: SecFinancialFact): DebtEvidence | null {
  const date = asset.end;
  const atDate = (metric: string) => instantFacts(history, metric, now).filter(fact => fact.end === date);
  const validated = (value: number, basis: string) => {
    if (!Number.isFinite(value) || value < 0 || (liability && value > liability.value)) return null;
    const percent = value / asset.value * 100;
    return Number.isFinite(percent) ? { percent, basis } : null;
  };
  const direct = atDate("debt")[0];
  if (direct) {
    const evidence = validated(direct.value, "reported debt and lease obligations");
    if (evidence) return evidence;
  }
  const current = atDate("debtCurrent"), noncurrent = atDate("debtNoncurrent");
  // Only add like-for-like, non-overlapping tagged components. Long-term debt
  // alone is not total debt; require separately reported short-term borrowings
  // for a long-term current/noncurrent split. Unknown values are never zeros.
  const families = [
    ["DebtAndFinanceLeaseObligationsCurrent", "DebtAndFinanceLeaseObligationsNoncurrent", false],
    ["DebtAndCapitalLeaseObligationsCurrent", "DebtAndCapitalLeaseObligationsNoncurrent", false],
    ["DebtCurrent", "DebtNoncurrent", false],
    ["LongTermDebtAndFinanceLeaseObligationsCurrent", "LongTermDebtAndFinanceLeaseObligationsNoncurrent", true],
    ["LongTermDebtCurrent", "LongTermDebtNoncurrent", true],
  ] as const;
  for (const [currentTag, noncurrentTag, needsShort] of families) {
    const a = current.find(fact => fact.tag === currentTag);
    const b = noncurrent.find(fact => fact.tag === noncurrentTag);
    const short = needsShort ? atDate("shortTermBorrowings")[0] : null;
    if (!a || !b || (needsShort && !short)) continue;
    const evidence = validated(a.value + b.value + (short?.value ?? 0),
      needsShort ? "reported long-term debt plus short-term borrowings" : "reported current and noncurrent debt");
    if (evidence) return evidence;
  }
  return null;
}

function initialEvidence(symbol: string, reason: string, source = SOURCE, retrievedAt: string | null = null): FundamentalEvidence {
  return {
    symbol, status: "unavailable", source, asOf: null, retrievedAt, financialHealth: "Unassessed",
    valuation: "Unassessed", financialScore: null, growthScore: null, valuationScore: null,
    revenueGrowth: null, profitGrowth: null, freeCashFlow: null, debtToAssets: null, pe: null,
    reasons: [], cautions: [reason], coverage: 0,
  };
}

const clamp = (value: number) => Math.max(0, Math.min(100, value));
const formatPercent = (value: number) => value.toFixed(1) + "%";
const formatUsd = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(value);

/**
 * Provisional, non-sector-adjusted screening evidence. Growth compares consecutive
 * completed fiscal years; quality uses annual profit and FCF margins plus latest
 * period-end liabilities/assets. Valuation is an FY earnings-multiple proxy,
 * not a TTM multiple. Caller supplies only a validated, recent USD price.
 */
export function assessFundamentals(symbol: string, sec: SecResearchResult, price: number | null, now = new Date()): FundamentalEvidence {
  const normalized = symbol.trim().toUpperCase();
  if (sec.status !== "ok" || sec.symbol.toUpperCase() !== normalized ||
      !Number.isFinite(now.getTime())) {
    return initialEvidence(normalized, "SEC financial statements are currently unavailable for this company.");
  }
  const retrievedMs = Date.parse(sec.retrievedAt);
  if (!Number.isFinite(retrievedMs) || retrievedMs > now.getTime() || now.getTime() - retrievedMs > 2 * DAY_MS) {
    return initialEvidence(normalized, "SEC evidence retrieval is undated or stale.", sec.source);
  }
  const history = sec.history;
  const result = initialEvidence(normalized, "", sec.source, sec.retrievedAt);
  result.accountingQuality = assessAccountingQuality(history, sec.retrievedAt, now);
  result.cautions = [...result.accountingQuality.cautions];
  if(sec.identity?.entityType==="operating")result.issuerSic=sec.identity.sic;
  result.lifecycle=classifyLifecycle({years:lifecycleYearsFromHistory(history,now),sic:sec.identity?.sic??null,entityType:sec.identity?.entityType??null});
  const officialReview = deriveOfficialReview(sec.events, sec.cik, now);
  if (officialReview) result.officialReview = officialReview;
  const qr=quarterlyGrowth(history,"revenue",now),qe=quarterlyGrowth(history,"netIncome",now);
  result.quarterlyGrowth={revenue:qr.rate,earnings:qe.asOf===qr.asOf?qe.rate:null,asOf:qr.asOf};
  result.businessFilings=(sec.events?.events??[]).filter(event=>event.topics.some(t=>["1.01","1.02","2.01","2.02","2.03","2.05","2.06","3.02"].includes(t.code))).slice(0,5)
    .map(event=>({title:event.topics.filter(t=>["1.01","1.02","2.01","2.02","2.03","2.05","2.06","3.02"].includes(t.code)).map(t=>t.label).join("; "),filed:event.filed,url:event.url}));
  const sharesEvidence=sec.ownership;
  result.shareCountChange=sharesEvidence?.status==="ok"&&sharesEvidence.latest&&sharesEvidence.comparison&&Number.isFinite(sharesEvidence.comparison.changePercent)
    ?{percent:sharesEvidence.comparison.changePercent,asOf:sharesEvidence.latest.asOf,sourceUrl:sharesEvidence.latest.url}:null;
  const { reasons, cautions } = result;
  if(result.quarterlyGrowth.revenue!==null)reasons.push("Latest comparable quarterly revenue growth "+formatPercent(result.quarterlyGrowth.revenue)+".");
  if(result.quarterlyGrowth.earnings!==null)reasons.push("Latest comparable quarterly earnings growth "+formatPercent(result.quarterlyGrowth.earnings)+".");
  if(result.shareCountChange)cautions.push("Reported year-over-year share count changed "+formatPercent(result.shareCountChange.percent)+"; not split-adjusted or proof of dilution. Verify corporate actions.");
  else cautions.push("Comparable share-count change unavailable; dilution remains unassessed.");
  const revenueRows = annualFacts(history, "revenue", now), incomeRows = annualFacts(history, "netIncome", now);
  const revenue = recentAnnual(revenueRows, now), income = recentAnnual(incomeRows, now);
  const incomeAligned = samePeriod(revenue, income);
  const priorRevenue = revenue ? previousAnnual(revenue, revenueRows) : null;
  const priorIncome = income ? previousAnnual(income, incomeRows) : null;
  result.asOf = revenue?.end ?? income?.end ?? null;
  result.revenueGrowth = growth(revenue, priorRevenue);
  const priorIncomeAligned = priorRevenue ? samePeriod(priorRevenue, priorIncome) : !revenue;
  result.profitGrowth = (!revenue || incomeAligned) && priorIncomeAligned ? growth(income, priorIncome) : null;
  if (result.revenueGrowth !== null && revenue && priorRevenue) {
    reasons.push("Reported annual revenue changed " + formatPercent(result.revenueGrowth) + " from " + priorRevenue.end + " to " + revenue.end + ".");
  } else cautions.push("Comparable consecutive annual revenue is unavailable.");
  if (result.profitGrowth !== null && income && priorIncome) {
    reasons.push("Reported annual net income changed " + formatPercent(result.profitGrowth) + " from " + priorIncome.end + " to " + income.end + ".");
  } else cautions.push("Annual earnings growth is unavailable: periods are missing, unaligned or the prior base is not positive.");
  if (income && income.value <= 0) cautions.push(income.value < 0 ? "The latest reported fiscal year recorded a net loss." : "The latest reported fiscal year has no positive net income.");

  const cfo = recentAnnual(annualFacts(history, "operatingCashFlow", now), now);
  const capex = recentAnnual(annualFacts(history, "capitalExpenditures", now), now);
  if (cfo && capex && samePeriod(cfo, capex) && capex.value >= 0 && Number.isFinite(cfo.value - capex.value)) {
    result.freeCashFlow = cfo.value - capex.value;
    result.asOf ??= cfo.end;
    reasons.push("Annual free cash flow was " + formatUsd(result.freeCashFlow) + " (operating cash flow less reported property and equipment purchases; fiscal year ended " + cfo.end + ").");
    if (result.freeCashFlow <= 0) cautions.push("Reported annual free cash flow is non-positive.");
  } else cautions.push("Aligned annual cash flow and capital expenditures are unavailable.");

  const balance = matchedBalance(history, now);
  const assets = balance?.asset ?? instantFacts(history, "totalAssets", now)[0];
  const debt = assets && assets.value > 0 ? reportedDebt(history, now, assets, balance?.liability) : null;
  if (balance) {
    reasons.push("Total liabilities were " + formatPercent(balance.percent) + " of assets at " + balance.asset.end + "; this leverage measure includes non-borrowing obligations.");
    result.asOf ??= balance.asset.end;
    if (balance.percent >= 80) cautions.push("Reported liabilities are high relative to assets.");
  } else cautions.push("A comparable latest assets and liabilities balance-sheet pair is unavailable.");
  if (debt && assets) {
    result.debtToAssets = debt.percent;
    reasons.push("Debt-to-assets was " + formatPercent(debt.percent) + " using " + debt.basis + " at " + assets.end + ".");
  } else cautions.push("Complete, aligned reported debt-to-assets is unavailable; liabilities are not treated as debt.");

  const profitMargin = revenue && revenue.value > 0 && income && incomeAligned ? income.value / revenue.value * 100 : null;
  const fcfMargin = revenue && revenue.value > 0 && cfo && samePeriod(cfo, revenue) && result.freeCashFlow !== null
    ? result.freeCashFlow / revenue.value * 100 : null;
  const leverage = balance?.percent ?? null;
  const validProfitMargin = profitMargin !== null && Number.isFinite(profitMargin) ? profitMargin : null;
  const validFcfMargin = fcfMargin !== null && Number.isFinite(fcfMargin) ? fcfMargin : null;
  if (validProfitMargin !== null && validFcfMargin !== null && leverage !== null) {
    const score = clamp(validProfitMargin * 5) * 0.4 +
      clamp(validFcfMargin / 15 * 100) * 0.35 + clamp(100 - leverage) * 0.25;
    const cap = validProfitMargin <= 0 && validFcfMargin <= 0 ? 39 :
      validProfitMargin <= 0 || validFcfMargin <= 0 ? 59 : 100;
    result.financialScore = Math.round(Math.min(score, cap));
    result.financialHealth = result.financialScore >= 80 ? "Strong" : result.financialScore >= 60 ? "Healthy" :
      result.financialScore >= 40 ? "Mixed" : "Weak";
    reasons.push("Financial health is a provisional 0–100 score: 40% net margin, 35% free-cash-flow margin and 25% liabilities/assets. Net margin " +
      formatPercent(validProfitMargin) + "; free-cash-flow margin " + formatPercent(validFcfMargin) + ".");
  } else cautions.push("Financial health is unassessed without aligned profit and cash-flow margins and comparable leverage.");

  if (result.revenueGrowth !== null && result.profitGrowth !== null) {
    result.growthScore = Math.round((clamp(50 + result.revenueGrowth * 2) + clamp(50 + result.profitGrowth * 2)) / 2);
    reasons.push("Growth score equally weights annual revenue and earnings change (0% = 50 points; ±25% or beyond = 0 or 100).");
  }

  // Use outstanding shares, not issued shares or weighted-average EPS shares.
  // Only a recent, same-currency share count and positive annual earnings can
  // support an approximate (FY, not TTM) price-to-earnings multiple.
  const shares = instantFacts(history, "sharesOutstanding", now, "shares", SHARES_MAX_AGE_DAYS)
    .find(fact => Number.isSafeInteger(fact.value) && fact.value > 0 &&
      ["EntityCommonStockSharesOutstanding", "CommonStockSharesOutstanding"].includes(fact.tag));
  const cash = instantFacts(history, "cashAndEquivalents", now, "USD", 180)[0];
  const marketCap=shares&&price!==null&&Number.isFinite(price)&&price>0?price*shares.value:null;
  result.marketCapEstimate=marketCap!==null&&Number.isFinite(marketCap)?marketCap:null;
  const ratio=(n:number|null,d:number|null)=>n!==null&&d!==null&&d>0&&Number.isFinite(n/d)?n/d:null;
  // Cash runway is a historical operating-burn proxy, not a cash forecast.
  // Cash-only balance excludes marketable securities and restricted cash.
  const burn=cfo&&cfo.value<0&&cash&&day(cash.end)!>=day(cfo.end)!&&ageDays(cfo.end,now)<=365?-cfo.value:null;
  result.biotechValuation={cash:cash?.value??null,cashAsOf:cash?.end??null,annualOperatingCashFlow:cfo?.value??null,cashFlowAsOf:cfo?.end??null,
    cashRunwayMonths:ratio(cash?.value??null,burn===null?null:burn/12),marketCapToCash:ratio(marketCap,cash?.value??null),
    marketCapToAnnualRevenue:ratio(marketCap,revenue?.value??null),revenueAsOf:revenue?.end??null,shareCountAsOf:shares?.end??null};
  const equity = instantFacts(history, "stockholdersEquity", now)[0];
  if(equity && equity.value>0 && shares && Math.abs(day(equity.end)!-day(shares.end)!)<=45*DAY_MS && price!==null && Number.isFinite(price) && price>0){
    const multiple=price*shares.value/equity.value;
    if(Number.isFinite(multiple)&&multiple>0)result.priceToBook={multiple,equityAsOf:equity.end,sharesAsOf:shares.end};
  }
  if (income && income.value <= 0) {
    result.valuation = "Not meaningful";
    cautions.push("A P/E multiple is not meaningful without positive annual net income.");
  } else if (income && (!revenue || incomeAligned) && shares && price !== null && Number.isFinite(price) && price > 0) {
    const multiple = price * shares.value / income.value;
    if (Number.isFinite(multiple) && multiple > 0) {
      result.pe = multiple;
      result.valuation = multiple <= 15 ? "Lower multiple" : multiple <= 30 ? "Mid-range multiple" : "Higher multiple";
      result.valuationScore = multiple <= 15 ? 100 : multiple <= 30 ? 65 : 30;
      reasons.push("Approximate P/E is " + multiple.toFixed(1) + "× using supplied USD price, " +
        shares.value.toLocaleString("en-US") + " reported common shares outstanding at " + shares.end +
        " and annual net income for the fiscal year ended " + income.end + ".");
      cautions.push("P/E uses annual net income, not trailing twelve months (TTM). Lower multiples do not prove undervaluation; sector, share classes and corporate actions may affect comparability.");
    }
  }
  if (result.pe === null && result.valuation !== "Not meaningful") cautions.push("Valuation is unassessed without aligned positive annual net income, a recent common-share count and a valid recent USD price.");

  // Six required, directly evidenced inputs. Debt components are useful context
  // but the score's consistent leverage metric is liabilities/assets.
  const inputs = [validProfitMargin, validFcfMargin, leverage, result.revenueGrowth, result.profitGrowth, result.pe];
  result.coverage = inputs.filter(value => value !== null).length / inputs.length;
  result.status = result.coverage === 1 ? "ok" : result.coverage > 0 || result.freeCashFlow !== null || result.debtToAssets !== null ? "partial" : "unavailable";
  if (result.status === "unavailable") result.asOf = null;
  return result;
}

export async function getFundamentalEvidence(symbol: string, price: number | null): Promise<FundamentalEvidence> {
  try {
    const facts = await getSecResearch(symbol);
    return assessFundamentals(symbol, facts, price);
  } catch {
    return initialEvidence(symbol.trim().toUpperCase(), "SEC financial statements could not be retrieved.");
  }
}
