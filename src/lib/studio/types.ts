import type { AccountingQualityEvidence } from "../sec/accounting-quality";
import type { OfficialReview } from "../sec/events";

import type { TechnicalBar, TechnicalEvidence } from "./technical";

/** Shared, read-only research dashboard contract. Missing evidence is never a zero. */
export type ReturnPeriod = "1d" | "1w" | "1m" | "3m" | "6m" | "1y";
export type LongReturnPeriod = "2y" | "3y" | "5y";
export type LongReturnEvidence = {percent:number;from:string;to:string;retrievedAt:string};
export type ClosePoint = { date: string; close: number };
export type PerformanceEvidence = {
  symbol: string;
  status: "ok" | "partial" | "stale" | "unavailable";
  source: string;
  asOf: string | null;
  retrievedAt: string | null;
  adjustmentMethod: "split";
  reason: string | null;
  latestClose: number | null;
  returns: Record<ReturnPeriod, number | null>;
  longReturns?: Partial<Record<LongReturnPeriod, LongReturnEvidence | null>>;
  points: ClosePoint[];
  /** One-symbol chart response only; same validated daily bars, never synthetic. */
  chartBars?: TechnicalBar[];
  yearToDate?: number | null;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  volatility: number | null;
  relativeVolume: number | null;
  technicals?: TechnicalEvidence;
};
export type NewsItem = {
  id: string; headline: string; summary: string; publishedAt: string; source: string; url: string | null;
  symbols: string[]; unconfirmedSymbols?: string[]; category: "earnings" | "leadership" | "regulatory" | "corporate" | "market" | "other";
  material: boolean;
};
export type NewsEvidence = { status: "ok" | "unavailable"; source: string; retrievedAt: string | null; reason: string | null; items: NewsItem[]; /** Explicit checked scope for rotating research. */ coveredSymbols?: string[]; };
export type FundamentalEvidence = {
  symbol: string; status: "ok" | "partial" | "unavailable"; source: string; asOf: string | null; retrievedAt: string | null;
  financialHealth: "Strong" | "Healthy" | "Mixed" | "Weak" | "Unassessed";
  valuation: "Lower multiple" | "Mid-range multiple" | "Higher multiple" | "Not meaningful" | "Unassessed";
  financialScore: number | null; growthScore: number | null; valuationScore: number | null;
  revenueGrowth: number | null; profitGrowth: number | null; freeCashFlow: number | null; debtToAssets: number | null; pe: number | null;
  reasons: string[]; cautions: string[]; coverage: number;
  /** Additional accounting context; excluded from score inputs. */
  accountingQuality?: AccountingQualityEvidence;
  issuerSic?:string;
  /** Lifecycle phase (lifecycle-v1, docs/LIFECYCLE_PHASE_SPEC.md). Display and shadow score only; the live score does not read it. */
  lifecycle?: import("../sec/lifecycle-phase").LifecycleResult;
  /** Price × common shares outstanding, only when both are valid. Used by the lifecycle shadow score. */
  marketCapEstimate?: number|null;
  biotechValuation?: {cash:number|null;cashAsOf:string|null;annualOperatingCashFlow:number|null;cashFlowAsOf:string|null;cashRunwayMonths:number|null;marketCapToCash:number|null;marketCapToAnnualRevenue:number|null;revenueAsOf:string|null;shareCountAsOf:string|null};
  priceToBook?: {multiple:number;equityAsOf:string;sharesAsOf:string};
  officialReview?: OfficialReview;
  quarterlyGrowth?: {revenue:number|null;earnings:number|null;asOf:string|null};
  shareCountChange?: {percent:number;asOf:string;sourceUrl:string}|null;
  businessFilings?: {title:string;filed:string;url:string}[];
};
export type CompanyResearch = {
  symbol: string; name: string; sector: string; industry: string;
  discovery?: {sampleDate:string;cik:string;exchange:string};
  performance: PerformanceEvidence; fundamentals: FundamentalEvidence;
  peerValuation?: {medianPe:number|null;sampleCount:number;score:number;basis:"industry"|"neutral"};
  verifiedPeerEvidence?: {symbols:string[];financialAsOf:string|null;priceAsOf:string|null;beforeScore:number;afterScore:number;beforeRank:number;afterRank:number};
  methodology?: {version:"durable-v2"|"durable-v2.1"|"durable-v2.2";components:{financialHealth:number;growth:number;valuation:number;trend:number;risk:number};forwardEvidence:"unassessed";catalysts:{title:string;scheduledAt:string;url:string}[];confidence:"limited"|"moderate"};
  status: "researched" | "under-review" | "insufficient";
  score: number | null; reasons: string[]; cautions: string[];
};
export type MarketResearch = {
  benchmark: string; performance: PerformanceEvidence;
  regime: "Bullish trend" | "Bearish trend" | "Sideways market" | "High volatility" | "Crisis conditions" | "Unavailable";
  summary: string; breadth: number | null;
};
export type PeerVerificationRow = {
  symbol:string;status:"pending"|"skipped"|"rejected"|"verified";reason:string;
  issuerSic?:string;peerSic?:string;focalFiscal?:string|null;peerFiscal?:string|null;priceAsOf?:string|null;peerPe?:number|null;
};
export type PeerVerificationRun = {checkedAt:string;status:string;companies:{symbol:string;reason:string;peers:PeerVerificationRow[]}[]};
export type StudioSnapshot = {
  peerVerification?:PeerVerificationRun;
  modelVersion?: "durable-v2" | "durable-v2.1" | "durable-v2.2";
  generatedAt: string; market: MarketResearch; companies: CompanyResearch[]; news: NewsEvidence;
  discovery?: {sampleDate:string;asOf:string|null;sampled:number;selected:number;reason:string|null;issuerScreen?:import("./market-wide-research").IssuerScreenCoverage};
  summary: string; report: { title: string; bullets: string[]; status: "ready" | "partial"; }; liveExecution: false;
};
