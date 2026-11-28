/** Banking-specific standard-tag observations, never a bank health score. */
import { bankFacts, type BankFactId } from "../sec/bank-facts";
import type { SecResearchResult } from "../sec/service";
import type { SecFinancialFact, SecFiling } from "../sec/types";

const day = 86_400_000;
const recentPeriodDays = 500;
const forms = new Set(["10-K", "10-Q", "20-F", "40-F"]);
const annualForms = new Set(["10-K", "20-F", "40-F"]);
const source = "SEC EDGAR Company Facts";
type ValidResearch = Extract<SecResearchResult, { status: "ok" }>;

export type BankMetric = {
  id: BankFactId;
  label: string;
  status: "reported" | "unavailable";
  value: number | null;
  unit: "percent" | "USD";
  periodStart: string | null;
  periodEnd: string | null;
  filed: string | null;
  form: string | null;
  sourceUrl: string | null;
  tag: string | null;
};

export type BankAnalysis = {
  symbol: string;
  status: "available" | "partial" | "unavailable";
  source: string;
  retrievedAt: string | null;
  metrics: BankMetric[];
  assessment: "Not scored";
  reason: string;
  limitations: string[];
};

export type FilingDiligence = {
  status: "available" | "unavailable";
  filings: SecFiling[];
  topics: string[];
  source: string;
  retrievedAt: string | null;
  reason: string;
};

function dateMs(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === value ? ms : null;
}
function freshResearch(sec: SecResearchResult, now: Date): sec is ValidResearch {
  if (sec.status !== "ok" || !Number.isFinite(now.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(sec.retrievedAt) ||
      !/^\d{1,10}$/.test(sec.cik)) return false;
  const retrieval = Date.parse(sec.retrievedAt);
  return Number.isFinite(retrieval) && retrieval <= now.getTime() && now.getTime() - retrieval <= 2 * day;
}

function trustedArchiveUrl(url: string, cik: string, accession: string): boolean {
  if (!/^\d{10}-\d{2}-\d{6}$/.test(accession)) return false;
  try {
    const parsed = new URL(url);
    const prefix = "/Archives/edgar/data/" + Number(cik) + "/" + accession.replaceAll("-", "") + "/";
    const suffix = parsed.pathname.startsWith(prefix) ? parsed.pathname.slice(prefix.length) : null;
    return parsed.protocol === "https:" && parsed.hostname === "www.sec.gov" && !parsed.username && !parsed.password &&
      !parsed.port && !parsed.search && !parsed.hash && suffix !== null && /^[a-zA-Z0-9_.-]*$/.test(suffix) && !suffix.includes("..");
  } catch {
    return false;
  }
}

function validFact(fact: SecFinancialFact, id: BankFactId, sec: ValidResearch, now: Date): boolean {
  const config = bankFacts[id];
  const filed = dateMs(fact.filed), end = dateMs(fact.end), start = dateMs(fact.start);
  return fact.metric === id && fact.taxonomy === "us-gaap" && config.tags.some(tag => tag === fact.tag) &&
    fact.unit === config.unit && Number.isFinite(fact.value) && (!config.nonnegative || fact.value >= 0) &&
    (config.unit !== "pure" || fact.value <= 1) && (config.kind === "instant" ? fact.start === null : start !== null && end !== null && end >= start && end - start <= 400 * day) &&
    filed !== null && end !== null && end <= filed && filed <= now.getTime() &&
    now.getTime() - end <= recentPeriodDays * day && forms.has(fact.form.replace(/\/A$/, "")) &&
    fact.accession !== null && trustedArchiveUrl(fact.sourceUrl, sec.cik, fact.accession);
}

function reportedMetric(id: BankFactId, sec: ValidResearch | null, now: Date): BankMetric {
  const config = bankFacts[id];
  const unit = config.unit === "pure" ? "percent" : "USD";
  // Choose latest period, then latest filed/amended observation. On the same
  // filing date prefer shortest explicitly reported duration (not annualization).
  const fact = sec ? [...(sec.history[id] ?? [])]
    .filter(fact => validFact(fact, id, sec, now))
    .sort((a,b) => b.end.localeCompare(a.end) || b.filed.localeCompare(a.filed) || (b.start ?? "").localeCompare(a.start ?? ""))[0] : undefined;
  if (!fact) return { id, label: config.label, status: "unavailable", value: null, unit, periodStart:null, periodEnd:null, filed:null, form:null, sourceUrl:null, tag:null };
  return { id, label: config.label, status:"reported", value: config.unit === "pure" ? fact.value * 100 : fact.value, unit,
    periodStart:fact.start, periodEnd:fact.end, filed:fact.filed, form:fact.form, sourceUrl:fact.sourceUrl, tag:fact.tag };
}

export function deriveBankAnalysis(symbol: string, sec: SecResearchResult, now = new Date()): BankAnalysis {
  const normalizedSymbol = symbol.trim().toUpperCase();
  const valid = freshResearch(sec, now) && sec.symbol.toUpperCase() === normalizedSymbol ? sec : null;
  const metrics = (Object.keys(bankFacts) as BankFactId[]).map(id => reportedMetric(id, valid, now));
  const count = metrics.filter(metric => metric.status === "reported").length;
  return {
    symbol:normalizedSymbol, status: count === metrics.length ? "available" : count > 0 ? "partial" : "unavailable",
    source, retrievedAt: valid?.retrievedAt ?? null, metrics, assessment:"Not scored",
    reason:valid ? count ? `${count} of ${metrics.length} direct, recent standardized banking observations available.` : "No eligible direct banking observations in the available standardized facts." : "SEC evidence is unavailable, mismatched or stale.",
    limitations:[
      "No validated bank-specific rating model is implemented, so these facts do not produce a score, ranking or capital-adequacy conclusion.",
      "Reported regulatory capital ratios are shown only when the standardized ratio itself is available. Equity/assets and industrial debt/asset or free-cash-flow ratios are not substitutes.",
      "Regulatory reporting scope and approaches may differ. Check the original filing for capital buffers, measurement basis, liquidity, credit quality and funding composition.",
      "Amounts are reported USD; provision and interest income cover their stated periods and are not annualized. Missing tags or data are unavailable, not zero. Company Facts may omit sector-specific or dimensional disclosures.",
    ],
  };
}

function sectorTopics(sector: string, industry: string): string[] {
  const s=sector.trim().toLowerCase(), i=industry.trim().toLowerCase();
  if (/financial/.test(s) && /bank/.test(i)) return [
    "Review regulatory capital requirements and credit quality, including disclosed loan losses and allowance methodology.",
    "Review deposit mix, funding maturities, liquidity and interest-rate sensitivity.",
    "Look for segment profitability, underwriting exposure and material changes to bank risk factors.",
  ];
  if (/biotech|biopharma|pharmaceutical/.test(i)) return [
    "Check clinical-trial evidence, regulatory milestones and approved-product disclosures.",
    "Review cash runway, financing obligations, new share issuance and product concentration.",
    "Check competition, intellectual-property and commercialization risks in the disclosures.",
  ];
  if (/semiconductor|storage/.test(i)) return [
    "Review demand concentration, supply constraints, inventory and capital investment.",
    "Check product competition, design or production cycles and export-control or regulatory exposure.",
    "Check margins, customer dependence and cash-flow conversion.",
  ];
  if (/retail|appliance|consumer/.test(i+" "+s)) return [
    "Review demand, inventory, discounting, channel concentration and category margins.",
    "Check comparable sales or revenue composition, operating costs and competition.",
    "Review working capital, store or production expansion and cash-flow requirements.",
  ];
  if (/energy|material|industrial/.test(s)) return [
    "Review cyclical demand, commodity-price sensitivity, project returns and capital expenditure.",
    "Check financing, contractual commitments and customer or supplier concentration.",
    "Review material risk-factor changes and competitive position.",
  ];
  if (/technology|communication/.test(s)) return [
    "Review recurring revenue, customer concentration, competitive positioning and retention indicators.",
    "Check business-segment growth, operating margins and capital investment.",
    "Review relevant regulatory exposure and changes in material business risks.",
  ];
  return [
    "Review revenue concentration, segment profitability, competitive risks and major customers or suppliers.",
    "Check funding commitments, cash flow, risk-factor updates and management's discussion of material changes.",
  ];
}
function validFiling(filing: SecFiling, sec: ValidResearch, now: Date): boolean {
  const filed = dateMs(filing.filed), period = dateMs(filing.reportDate);
  return forms.has(filing.form.replace(/\/A$/, "")) && filed !== null && filed <= now.getTime() &&
    (filing.reportDate === null || period !== null && period <= filed) &&
    now.getTime() - (period ?? filed) <= recentPeriodDays * day &&
    trustedArchiveUrl(filing.url, sec.cik, filing.accession);
}

/** Filing availability and research prompts only. We do not parse document text. */
export function deriveFilingDiligence(sector: string, industry: string, sec: SecResearchResult, now = new Date()): FilingDiligence {
  const valid = freshResearch(sec, now) ? sec : null;
  const eligible = valid ? valid.filings.filter(filing => validFiling(filing, valid, now))
    .sort((a,b)=>(b.reportDate ?? b.filed).localeCompare(a.reportDate ?? a.filed) || b.filed.localeCompare(a.filed)) : [];
  const annual = eligible.find(filing=>annualForms.has(filing.form.replace(/\/A$/, "")));
  const quarterly = eligible.find(filing=>filing.form.replace(/\/A$/, "")==="10-Q");
  const filings = [annual, quarterly].filter((filing): filing is SecFiling => filing !== undefined);
  return {
    status:filings.length ? "available" : "unavailable", filings, topics:sectorTopics(sector,industry),
    source:"SEC EDGAR Submissions", retrievedAt:valid?.retrievedAt ?? null,
    reason:filings.length ? "Official annual and quarterly filing metadata where available. The documents have not been parsed or reviewed; the questions below identify diligence topics, not findings." : "No eligible recent annual or quarterly filing links available. The questions below identify topics to verify independently.",
  };
}
