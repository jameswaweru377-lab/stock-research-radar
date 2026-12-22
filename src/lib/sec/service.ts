import {isLatestTwelveMonths,latestTwelveMonths,type LatestTwelveMonths} from "./latest-twelve-months";
import {annualFilingGrowth,annualFilingHealth,annualFilingProfitability,annualFilingValue,isAnnualFilingEvidence,isAnnualFilingValue,type AnnualFilingGrowth,type AnnualFilingHealth,type AnnualFilingProfitability,type AnnualFilingValue} from "./annual-growth";
import {savedAnnualResult,type SavedResultStore} from "./saved-annual-results";
import { normalizeOwnershipDisclosures, type OwnershipDisclosureEvidence } from "./ownership-disclosures";
import { assessAccountingQuality, type AccountingQualityEvidence } from "./accounting-quality";
import { normalizeIssuerEvents, assessShareCounts, type IssuerEventEvidence, type ShareCountEvidence } from "./events";
import { createSecClient, isSecUserAgentConfigured } from "./client";
import { calculateFinancialRatios, extractFinancialFactHistory, findSecTicker, normalizeCik, normalizeRecentFilings, type FinancialRatio } from "./normalize";
import type { SecFinancialFact, SecFiling } from "./types";
import { latestSecArchiveRows, type SecArchiveRows } from "./historical-archive";
import { LIFECYCLE_METRICS, lifecyclePhaseHistory, type LifecycleHistoryPoint } from "./lifecycle-phase";
import type { SecListingAssociation } from "./discovery-catalog";

export type SecIssuerIdentity = { entityType:string; sic:string; sicDescription:string; listings:{symbol:string;exchange:string}[] };
/** Preserve only verified-shape SEC submission metadata; do not invent a sector or listing. */
export function readSecIssuerIdentity(submissions: import("./types").SecSubmissionPayload): SecIssuerIdentity | undefined {
  const {entityType,sic,sicDescription,tickers,exchanges}=submissions;
  if(typeof entityType!=="string"||entityType.length>40||typeof sic!=="string"||!/^\d{4}$/.test(sic)||typeof sicDescription!=="string"||!sicDescription.trim()||sicDescription.length>240||
    !Array.isArray(tickers)||!Array.isArray(exchanges)||tickers.length!==exchanges.length||tickers.length>100)return undefined;
  const listings=tickers.flatMap((symbol,i)=>typeof symbol==="string"&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)&&typeof exchanges[i]==="string"&&exchanges[i].length<=40?[{symbol,exchange:exchanges[i] as string}]:[]);
  return {entityType,sic,sicDescription,listings};
}

export type SecResearchResult =
  | { status: "ok"; source: string; symbol: string; company: string; cik: string; retrievedAt: string;
      facts: SecFinancialFact[]; history: Record<string, SecFinancialFact[]>; ratios: FinancialRatio[]; accountingQuality?: AccountingQualityEvidence; filings: SecFiling[]; events?: IssuerEventEvidence; ownership?: ShareCountEvidence; disclosures?: OwnershipDisclosureEvidence; identity?: SecIssuerIdentity; lifecycleHistory?: LifecycleHistoryPoint[]; archive?: SecArchiveRows }
  | { status: "unavailable" | "error"; reason: string };

const cachedSecFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, cache: "force-cache", next: { revalidate: 21600 },
});

/** Bounded callers can reuse the normal SEC limiter and six-hour public-facts cache. */
async function loadVerifiedAnnualInputs(cik:string,symbol:string){
 const agent=process.env.SEC_USER_AGENT;
 if(!agent||!isSecUserAgentConfigured(agent)||!/^\d{10}$/.test(cik)||cik==="0000000000"||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))return null;
 const client=createSecClient(agent,cachedSecFetch);
 const [facts,submissions]=await Promise.all([client.getCompanyFacts(cik),client.getSubmissions(cik)]);
 return {facts,submissions};
}

export type SecAnnualFilingEvidence={growth:AnnualFilingGrowth|null;profitability:AnnualFilingProfitability|null;health:AnnualFilingHealth|null};

/** Same verified annual result as a fresh SEC read, saved for the current UTC day (see saved-annual-results). */
export async function getSecAnnualFilingEvidence(cik:string,symbol:string,now=Date.now(),store?:SavedResultStore):Promise<SecAnnualFilingEvidence|null>{
 return savedAnnualResult("filing",cik,symbol,new Date(now).toISOString().slice(0,10),async()=>{
  const data=await loadVerifiedAnnualInputs(cik,symbol);
  if(!data)return undefined;
  const {facts,submissions}=data;
  return {growth:annualFilingGrowth(facts,submissions,cik,symbol,now),profitability:annualFilingProfitability(facts,submissions,cik,symbol,now),
   health:annualFilingHealth(facts,submissions,cik,symbol,now)};
 },isAnnualFilingEvidence,store);
}

/** The latest twelve months of company figures, saved per week (Monday, UTC): new quarterly reports arrive at most quarterly. */
export async function getSecLatestTwelveMonths(cik:string,symbol:string,now=Date.now(),store?:SavedResultStore):Promise<LatestTwelveMonths|null>{
 const day=new Date(now),monday=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth(),day.getUTCDate()-((day.getUTCDay()+6)%7)));
 return savedAnnualResult("ttm",cik,symbol,monday.toISOString().slice(0,10),async()=>{
  const data=await loadVerifiedAnnualInputs(cik,symbol);
  return data?latestTwelveMonths(data.facts,data.submissions,cik,symbol,now):undefined;
 },isLatestTwelveMonths,store);
}

/** Filing EPS accepted before the session (cutoff), saved per session day. */
export async function getSecAnnualValueEvidence(cik:string,symbol:string,cutoff:number,store?:SavedResultStore):Promise<AnnualFilingValue|null>{
 if(!Number.isFinite(cutoff))return null;
 return savedAnnualResult("value",cik,symbol,new Date(cutoff).toISOString().slice(0,10),async()=>{
  const data=await loadVerifiedAnnualInputs(cik,symbol);
  return data?annualFilingValue(data.facts,data.submissions,cik,symbol,cutoff):undefined;
 },isAnnualFilingValue,store);
}

export async function getSecResearch(symbol: string): Promise<SecResearchResult> {
  const userAgent = process.env.SEC_USER_AGENT;
  if (!userAgent || !isSecUserAgentConfigured(userAgent)) return { status: "unavailable", reason: "SEC contact details are not configured. Add a monitored SEC_USER_AGENT on the server." };
  try {
    const client = createSecClient(userAgent, cachedSecFetch);
    const issuer = findSecTicker(await client.getTickers(), symbol);
    if (!issuer) return { status: "unavailable", reason: "Ticker is not present in the SEC company ticker file." };
    const cik = normalizeCik(issuer.cik_str);
    if (!cik) return { status: "error", reason: "SEC returned an invalid CIK." };
    return await researchByCik(client,cik,issuer.ticker,issuer.title,false,true);

  } catch (error) {
    return { status: "error", reason: error instanceof Error ? error.message : "SEC data request failed." };
  }
}


async function researchByCik(client:ReturnType<typeof createSecClient>,cik:string,symbol:string,name:string,includeArchive=false,includePhaseHistory=false):Promise<SecResearchResult>{
  const [companyFacts, submissions] = await Promise.all([
      client.getCompanyFacts(cik), client.getSubmissions(cik),
    ]);
    if (normalizeCik(companyFacts.cik) !== cik || normalizeCik(submissions.cik) !== cik) {
      return { status: "error", reason: "SEC response issuer did not match the requested CIK." };
    }
    const now = new Date();
    const retrievedAt = now.toISOString();
    // Quarterly filings repeat each period several ways, so 20 rows is only about three years.
    // Keep 40 for the figures stock pages chart and use for trailing earnings (about five fiscal years).
    const history = extractFinancialFactHistory(companyFacts, 20, now, { revenue: 40, netIncome: 40, dilutedEps: 40, operatingIncome: 40, operatingCashFlow: 40, capitalExpenditures: 40, dividendsPaid: 40, commonDividendsPaid: 40, commonStockRepurchases: 40, acquisitionCashPayments: 40 });
    return {
      status: "ok", source: "SEC EDGAR Company Facts and Submissions",
      symbol, company: name, cik, retrievedAt,
      facts: Object.values(history).flatMap(rows => rows.slice(0, 1)), history, ratios: calculateFinancialRatios(history),
      accountingQuality: assessAccountingQuality(history, retrievedAt, now),
      filings: normalizeRecentFilings(submissions),
      events: normalizeIssuerEvents(submissions, cik, retrievedAt, now),
      ownership: assessShareCounts(companyFacts, cik, retrievedAt, now),
      disclosures: normalizeOwnershipDisclosures(submissions, cik, retrievedAt, now),
      identity: readSecIssuerIdentity(submissions),
      ...(includeArchive ? { archive: latestSecArchiveRows(cik, companyFacts, submissions, now) } : {}),
      // Each past year's phase from only the facts filed by then (as filed, before later restatements).
      ...(includePhaseHistory ? { lifecycleHistory: lifecyclePhaseHistory(asOf => extractFinancialFactHistory(companyFacts, 40, asOf, {}, LIFECYCLE_METRICS), history, readSecIssuerIdentity(submissions) ?? null, now) } : {}),
    };
}

/** Only use trusted, normalized SEC directory associations. Verify CIK and listing against submissions.
 * Avoid an extra full ticker-file lookup for each issuer in the market-wide batch. */
export async function getSecResearchByAssociation(row:SecListingAssociation,includeArchive=false,includePhaseHistory=false):Promise<SecResearchResult>{
  const userAgent=process.env.SEC_USER_AGENT;
  if(!userAgent||!isSecUserAgentConfigured(userAgent))return {status:"unavailable",reason:"SEC contact details are not configured."};
  if(!/^\d{10}$/.test(row.cik)||row.cik==="0000000000"||!/^[A-Z][A-Z0-9.-]{0,9}$/.test(row.symbol))return {status:"error",reason:"Invalid SEC association."};
  try{
    const result=await researchByCik(createSecClient(userAgent,cachedSecFetch),row.cik,row.symbol,row.name,includeArchive,includePhaseHistory);
    if(result.status==="ok"&&!result.identity?.listings.some(l=>l.symbol===row.symbol&&l.exchange.toUpperCase()===row.exchange.toUpperCase()))return {status:"error",reason:"SEC listing association did not match submissions."};
    return result;
  }catch{return {status:"error",reason:"SEC issuer evidence unavailable."};}
}
