/** Context for a small tracked sample, not a market-wide sector index or peer valuation model. */
import { researchProfiles } from "../data/seed";
import type { CompanyResearch } from "./types";

type RiskCategory =
  | "Biotechnology and clinical financing"
  | "Financial regulation and funding"
  | "Cyclical demand and margins"
  | "Technology and competitive execution"
  | "Regulation and market access"
  | "Business quality and concentration";

export type SectorContext = {
  sector: string;
  industry: string;
  /** Distinct tracked names excluding the focal company, with known matching classifications. */
  sectorPeerCount: number;
  industryPeerCount: number;
  returnComparison: {
    /** Split-adjusted price return, not total return. Relative difference is in percentage points. */
    period: "1y"; asOf: string | null; source: string | null; sampleCount: number;
    companyReturn: number | null; medianReturn: number | null; relativeDifference: number | null;
  };
  valuationComparison: {
    /** Reported fiscal-year P/E proxy, not a TTM or forward multiple. */
    asOf: string | null; priceAsOf: string | null; source: string | null; sampleCount: number;
    companyPe: number | null; medianPe: number | null;
  };
  growthComparison: {
    /** Consecutive annual revenue changes from matched fiscal-year end dates. */
    asOf: string | null; source: string | null; sampleCount: number;
    companyRevenueGrowth: number | null; medianRevenueGrowth: number | null;
  };
  riskCategory: RiskCategory;
  diligencePrompts: string[];
  limitations: string[];
};

const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const known = (value: string) => {
  const label = normalized(value);
  return label && !["unknown", "unavailable", "other", "unclassified", "n/a", "-", "not available"].includes(label) ? label : null;
};
const finite = (value: number | null): value is number => typeof value === "number" && Number.isFinite(value);
const positive = (value: number | null): value is number => finite(value) && value > 0;
const dateValid = (value: string | null): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const retrievedAfter = (retrievedAt: string | null, asOf: string) =>
  retrievedAt !== null && /^\d{4}-\d{2}-\d{2}T/.test(retrievedAt) &&
  Number.isFinite(Date.parse(retrievedAt)) && Date.parse(retrievedAt) >= Date.parse(asOf + "T00:00:00Z");

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
}

function hasCurrentPrice(company: CompanyResearch): boolean {
  const p = company.performance;
  return normalized(p.symbol) === normalized(company.symbol) && p.status === "ok" && p.adjustmentMethod === "split" &&
    Boolean(p.source.trim()) && dateValid(p.asOf) && retrievedAfter(p.retrievedAt, p.asOf) && positive(p.latestClose);
}
function priceReturn(company: CompanyResearch): number | null {
  const value = company.performance.returns["1y"];
  return hasCurrentPrice(company) && finite(value) && value > -100 ? value : null;
}
function matchingPrice(a: CompanyResearch, b: CompanyResearch): boolean {
  return hasCurrentPrice(a) && hasCurrentPrice(b) && a.performance.asOf === b.performance.asOf &&
    a.performance.source === b.performance.source && a.performance.adjustmentMethod === b.performance.adjustmentMethod;
}
function hasFiscalEvidence(company: CompanyResearch): boolean {
  const f = company.fundamentals;
  return normalized(f.symbol) === normalized(company.symbol) && (f.status === "ok" || f.status === "partial") &&
    Boolean(f.source.trim()) && dateValid(f.asOf) && retrievedAfter(f.retrievedAt, f.asOf) &&
    Number.isFinite(f.coverage) && f.coverage > 0 && f.coverage <= 1;
}
function matchingFiscal(a: CompanyResearch, b: CompanyResearch): boolean {
  return hasFiscalEvidence(a) && hasFiscalEvidence(b) &&
    a.fundamentals.asOf === b.fundamentals.asOf && a.fundamentals.source === b.fundamentals.source;
}
function revenueGrowth(company: CompanyResearch): number | null {
  const value = company.fundamentals.revenueGrowth;
  return hasFiscalEvidence(company) && finite(value) && value >= -100 ? value : null;
}
function measuredPe(company: CompanyResearch): number | null {
  const f = company.fundamentals;
  const p = company.performance;
  return hasFiscalEvidence(company) && hasCurrentPrice(company) &&
    dateValid(f.asOf) && dateValid(p.asOf) && f.asOf <= p.asOf &&
    f.valuation !== "Not meaningful" && f.valuation !== "Unassessed" && positive(f.pe) ? f.pe : null;
}

/** Diligence topics are questions for research, not claims about any issuer. */
function businessRisk(sector: string | null, industry: string | null): { riskCategory: RiskCategory; diligencePrompts: string[] } {
  if (industry && /biotech|biopharma|biological therapeutics/.test(industry)) return {
    riskCategory: "Biotechnology and clinical financing",
    diligencePrompts: ["Is evidence from clinical trials, regulators and commercial products sufficient to assess the business?", "How much cash is available, what are the cash flow and financing needs, and could future share issuance dilute existing holders?", "What are the trial, regulatory and product-concentration risks?"],
  };
  if (sector && /financial/.test(sector) || industry && /bank|insurance|financial services|brokerage|asset management|capital markets/.test(industry)) return {
    riskCategory: "Financial regulation and funding",
    diligencePrompts: ["Are funding, capital and liquidity adequate under the relevant regulatory requirements?", "How sensitive are earnings to credit losses, market rates and funding costs?", "Which financial-sector-specific metrics should be used instead of a generic debt or cash-flow comparison?"],
  };
  if (sector && /consumer discretionary|industrial|material|energy|real estate/.test(sector) || industry && /semiconductor|storage|retail|appliances|manufacturing|automotive/.test(industry)) return {
    riskCategory: "Cyclical demand and margins",
    diligencePrompts: ["How sensitive are sales and margins to weaker demand, pricing changes and inventory cycles?", "What debt maturities, capital spending and customer concentration could matter in a downturn?"],
  };
  if (sector && /technology|communication/.test(sector)) return {
    riskCategory: "Technology and competitive execution",
    diligencePrompts: ["How durable are recurring revenue, customer retention and product differentiation?", "Can growth support cash-flow conversion after investment, and how concentrated are customers or critical suppliers?"],
  };
  if (sector && /health|utility/.test(sector)) return {
    riskCategory: "Regulation and market access",
    diligencePrompts: ["Which regulatory decisions, reimbursement, pricing or approvals could change the business case?", "How dependent is profitability on a small number of products, customers or suppliers?"],
  };
  return {
    riskCategory: "Business quality and concentration",
    diligencePrompts: ["What drives repeat demand, cash generation and financing needs?", "Which customers, products, suppliers or external developments could materially change the business case?"],
  };
}

export function deriveSectorContext(company: CompanyResearch, companies: CompanyResearch[]): SectorContext {
  const sector = known(company.sector);
  const industry = known(company.industry);
  const focalSymbol = normalized(company.symbol);
  const occurrences = new Map<string, number>();
  for (const peer of companies) {
    const symbol = normalized(peer.symbol);
    if (symbol && symbol !== focalSymbol) occurrences.set(symbol, (occurrences.get(symbol) ?? 0) + 1);
  }
  const sectorPeers = sector ? companies.filter(peer => {
    const symbol = normalized(peer.symbol);
    return symbol && symbol !== focalSymbol && occurrences.get(symbol) === 1 && known(peer.sector) === sector;
  }) : [];
  const industryPeers = industry ? sectorPeers.filter(peer => known(peer.industry) === industry) : [];

  const companyReturn = priceReturn(company);
  const returns = companyReturn === null ? [] : sectorPeers
    .filter(peer => matchingPrice(company, peer)).map(priceReturn).filter(finite);
  const medianReturn = median(returns);
  const difference = medianReturn !== null && companyReturn !== null ? companyReturn - medianReturn : null;

  const companyRevenueGrowth = revenueGrowth(company);
  const growth = companyRevenueGrowth === null ? [] : industryPeers
    .filter(peer => matchingFiscal(company, peer)).map(revenueGrowth).filter(finite);

  const { riskCategory, diligencePrompts } = businessRisk(sector, industry);
  const profile = researchProfiles.find(entry => normalized(entry.symbol) === focalSymbol);
  if (profile) {
    diligencePrompts.push("Curated research question: " + profile.question);
    diligencePrompts.push("Curated diligence prompt: " + profile.risk);
  }
  if (riskCategory === "Biotechnology and clinical financing" && hasFiscalEvidence(company) &&
      finite(company.fundamentals.freeCashFlow) && company.fundamentals.freeCashFlow < 0) {
    diligencePrompts.push("Reported annual free cash flow is negative. Check cash runway, financing needs, potential dilution and recent filings.");
  }
  // A broad biotechnology label cannot establish whether a clinical-stage
  // business is comparable to a profitable commercial franchise.
  const biotech = riskCategory === "Biotechnology and clinical financing";
  const companyPe = measuredPe(company);
  const multiples = biotech || companyPe === null ? [] : industryPeers
    .filter(peer => matchingFiscal(company, peer) && matchingPrice(company, peer)).map(measuredPe).filter(positive);

  const limitations = [
    "This is a tracked sample, not sector-wide or industry-wide coverage. The focal company is excluded from all peer counts.",
    "Same-sector returns are broad context, not evidence that companies are direct competitors. They are split-adjusted price returns without dividends.",
    "Annual revenue growth and P/E comparisons require a matching industry label, fiscal date and SEC source. P/E also requires a matching price source and session; it is an annual earnings-multiple proxy, not a fair-value estimate.",
    "Industry labels alone do not establish comparable business models, growth, risk or capital structure.",
  ];
  if (biotech) limitations.push("Biotechnology P/E peer comparisons are withheld because clinical and commercial business stages are not established by a shared industry label.");
  if (returns.length < 2 || growth.length < 2 || multiples.length < 2) limitations.push("A small or missing comparable sample cannot establish a reliable sector norm. Unavailable comparisons are left blank.");
  if (riskCategory === "Financial regulation and funding") limitations.push("Banks, insurers and other finance businesses may require specialist metrics and should not be evaluated solely with general-company accounting ratios.");

  return {
    sector: company.sector,
    industry: company.industry,
    sectorPeerCount: sectorPeers.length,
    industryPeerCount: industryPeers.length,
    returnComparison: {
      period: "1y", asOf: companyReturn !== null ? company.performance.asOf : null,
      source: companyReturn !== null ? company.performance.source : null,
      sampleCount: returns.length, companyReturn, medianReturn,
      relativeDifference: finite(difference) ? difference : null,
    },
    valuationComparison: {
      asOf: companyPe !== null ? company.fundamentals.asOf : null,
      priceAsOf: companyPe !== null ? company.performance.asOf : null,
      source: companyPe !== null ? company.fundamentals.source : null,
      sampleCount: multiples.length, companyPe, medianPe: median(multiples),
    },
    growthComparison: {
      asOf: companyRevenueGrowth !== null ? company.fundamentals.asOf : null,
      source: companyRevenueGrowth !== null ? company.fundamentals.source : null,
      sampleCount: growth.length, companyRevenueGrowth, medianRevenueGrowth: median(growth),
    },
    riskCategory, diligencePrompts, limitations,
  };
}
