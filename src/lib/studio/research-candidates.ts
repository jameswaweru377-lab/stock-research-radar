import { MARKET_DISCOVERY_SOURCE, MAX_DISCOVERY_ASSOCIATIONS, type MarketDiscoveryResult, type MarketDiscoveryRow } from "./market-discovery";
import type { SecResearchResult } from "../sec/service";
import type { CompanyResearch, PerformanceEvidence } from "./types";
import { researchSymbols } from "../data/seed";

import { DISCOVERED_RESEARCH_LIMIT } from "./research-capacity";
import { financialScreenPriority, validateIssuerScreenRecord, ISSUER_SCREEN_NOMINATION_DAYS, type IssuerScreenCoverage, type IssuerScreenRecord } from "./market-wide-research";
const known = new Set<string>([...researchSymbols, "SPY"]);
const dayFormat = new Intl.DateTimeFormat("en-CA", {timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const validDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
const validTime = (s: unknown): s is string => typeof s === "string" && Number.isFinite(Date.parse(s));
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const exchange = (s:string) => s.toUpperCase();
export type CandidatePool = { sampleDate:string; asOf:string|null; sampled:number; candidates:MarketDiscoveryRow[]; reason:string|null; issuerScreen?:IssuerScreenCoverage };
export type DiscoveryProfile = Pick<CompanyResearch,"symbol"|"name"|"sector"|"industry"|"discovery">;
export function emptyCandidatePool(now = new Date(), reason = "Daily discovery evidence unavailable."): CandidatePool {
  return {sampleDate:dayFormat.format(now),asOf:null,sampled:0,candidates:[],reason};
}
/** Price movement only prioritizes research work; it never supplies an overall score. */
export function selectResearchCandidates(result: MarketDiscoveryResult, now = new Date(), screen:readonly IssuerScreenRecord[]=[]): CandidatePool {
  const base = emptyCandidatePool(now);
  if (result.sampleDate !== base.sampleDate || !["ok","partial"].includes(result.status) || !validDay(result.asOf) ||
      result.asOf >= result.sampleDate || !validDay(result.previousSession) || result.previousSession >= result.asOf ||
      Date.parse(result.sampleDate)-Date.parse(result.asOf)>4*86400000 || !validTime(result.retrievedAt) ||
      Date.parse(result.retrievedAt)>now.valueOf() || now.valueOf()-Date.parse(result.retrievedAt)>36*3600000 ||
      result.source!==MARKET_DISCOVERY_SOURCE || result.adjustmentMethod!=="split" || result.currency!=="USD" || result.benchmark!=="SPY" ||
      !finite(result.benchmarkReturn) || result.rows.length>MAX_DISCOVERY_ASSOCIATIONS) return {...base,reason:result.reason??"Daily discovery has no current comparable consolidated market scan."};
  const seenSymbols=new Set<string>(), seenIssuers=new Set<string>();
  // Recently confirmed funds/unsupported issuer types cannot produce a
  // valid industrial research score. Preserve exploration for unknowns.
  const unsupported=new Set(screen.filter(row=>validateIssuerScreenRecord(row,now)&&row.status==="unsupported"&&now.valueOf()-Date.parse(row.attemptedAt)<=ISSUER_SCREEN_NOMINATION_DAYS*86400000).map(row=>row.cik));
  const eligible=result.rows.filter(row=>!unsupported.has(row.cik) && row.status==="ok" && /^[A-Z][A-Z0-9]{0,9}$/.test(row.symbol) && !known.has(row.symbol) &&
    /^\d{10}$/.test(row.cik) && row.cik!=="0000000000" && ["NYSE","NASDAQ","NYSE AMERICAN","NYSE MKT","AMEX","NYSE ARCA","CBOE","CBOE BZX","CBOE EDGX"].includes(exchange(row.exchange)) &&
    finite(row.latestClose) && row.latestClose>=5 && finite(row.returnPercent) && Math.abs(row.returnPercent)<=20 && finite(row.relativePercentPoints) &&
    Math.abs(row.relativePercentPoints-(row.returnPercent-result.benchmarkReturn!))<1e-7 && validTime(row.retrievedAt) &&
    Date.parse(row.retrievedAt)<=now.valueOf() && now.valueOf()-Date.parse(row.retrievedAt)<=36*3600000 && typeof row.name==="string" && row.name.length>0 && row.name.length<=240)
    ;
  const trending=eligible.filter(row=>finite(row.trend?.weekRelative)&&finite(row.trend?.monthRelative)&&Math.abs(row.trend!.weekRelative!)<=35&&Math.abs(row.trend!.monthRelative!)<=80)
    .sort((a,b)=>b.trend!.monthRelative!-a.trend!.monthRelative! || b.trend!.weekRelative!-a.trend!.weekRelative! || a.symbol.localeCompare(b.symbol));
  const candidates:MarketDiscoveryRow[]=[];
  const add=(rows:MarketDiscoveryRow[],limit:number)=>{
    let added=0;
    for(const row of rows){
      if(added>=limit||candidates.length>=DISCOVERED_RESEARCH_LIMIT)break;
      if(seenSymbols.has(row.symbol)||seenIssuers.has(row.cik))continue;
      seenSymbols.add(row.symbol);seenIssuers.add(row.cik);candidates.push(row);added++;
    }
  };
  // Diversify the work queue: steady leaders, improving laggards, and
  // a deterministic daily exploration cohort independent of daily winners.
  const stable=trending.filter(r=>r.trend!.weekRelative!>=0&&r.trend!.monthRelative!>=0);
  const recovery=trending.filter(r=>r.trend!.monthRelative!<0&&r.trend!.weekRelative!>0)
    .sort((a,b)=>b.trend!.weekRelative!-a.trend!.weekRelative!||a.symbol.localeCompare(b.symbol));
  const hash=(symbol:string)=>{let n=2166136261;for(const c of base.sampleDate+symbol)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
  const exploration=[...trending].sort((a,b)=>hash(a.symbol)-hash(b.symbol)||a.symbol.localeCompare(b.symbol));
  const priorities=financialScreenPriority(screen,now);
  const financial=eligible.filter(row=>priorities.has(row.cik)).sort((a,b)=>priorities.get(b.cik)!-priorities.get(a.cik)!||a.symbol.localeCompare(b.symbol));
  add(financial,Math.floor(DISCOVERED_RESEARCH_LIMIT*.75));
  // Keep room for price-led discovery and independent exploration.
  const remaining=DISCOVERED_RESEARCH_LIMIT-candidates.length;
  add(stable,Math.min(8,Math.floor(remaining*.4)));add(recovery,Math.min(6,Math.floor(remaining*.3)));add(exploration,DISCOVERED_RESEARCH_LIMIT-candidates.length);
  return {sampleDate:result.sampleDate,asOf:result.asOf,sampled:result.rows.length,candidates,reason:candidates.length?(result.status==="partial"?`Partial price coverage: ${result.rows.filter(row=>row.status==="ok").length} of ${result.rows.length} listings comparable.`:null):"No discovery associations met the multi-period price, volatility and exchange screen."};
}
/** SEC SIC divisions, not inferred GICS sectors. Financial institutions require a separate rubric. */
export function discoveredSector(sic:string):string|null {
  if(!/^\d{4}$/.test(sic))return null;
  const n=Number(sic);
  if(n>=100&&n<=999)return "Agriculture";
  if(n>=1000&&n<=1499)return "Mining";
  if(n>=1500&&n<=1799)return "Construction";
  if(n>=2000&&n<=3999)return "Manufacturing";
  if(n>=4000&&n<=4799)return "Transportation";
  if(n>=4800&&n<=4899)return "Communications";
  if(n>=4900&&n<=4999)return "Utilities";
  if(n>=5000&&n<=5199)return "Wholesale trade";
  if(n>=5200&&n<=5999)return "Retail trade";
  if(n>=7000&&n<=8999)return "Services";
  return null;
}
export function discoveryProfile(row:MarketDiscoveryRow,pool:CandidatePool,sec?:SecResearchResult): DiscoveryProfile {
  const verified=sec?.status==="ok"&&sec.cik===row.cik&&sec.symbol===row.symbol&&sec.identity?.entityType==="operating"&&
    sec.identity.listings.some(item=>item.symbol===row.symbol&&exchange(item.exchange)===exchange(row.exchange));
  const sector=verified&&sec?.status==="ok"&&sec.identity?discoveredSector(sec.identity.sic):null;
  return {symbol:row.symbol,name:row.name,sector:sector??"Unclassified",industry:sector&&sec?.status==="ok"&&sec.identity?sec.identity.sicDescription:"SEC discovery candidate",discovery:{sampleDate:pool.sampleDate,cik:row.cik,exchange:row.exchange}};
}
export function candidateBenchmarkMatches(reference:PerformanceEvidence|undefined,market:PerformanceEvidence):boolean{
  return !!reference&&reference.symbol==="SPY"&&reference.status==="ok"&&market.status==="ok"&&reference.asOf!==null&&reference.asOf===market.asOf&&
    reference.latestClose!==null&&reference.latestClose===market.latestClose&&reference.source===market.source&&reference.adjustmentMethod===market.adjustmentMethod&&
    finite(reference.returns["1y"])&&reference.returns["1y"]===market.returns["1y"];
}

