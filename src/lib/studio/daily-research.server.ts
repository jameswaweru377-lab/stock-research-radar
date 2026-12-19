import { unstable_cache } from "next/cache";
import { getDailyMarketDiscovery } from "./market-discovery";
import { getIssuerScreen } from "./market-wide-research.server";
import { selectResearchCandidates, emptyCandidatePool, discoveryProfile, candidateBenchmarkMatches, type CandidatePool } from "./research-candidates";
import { discoveryCohorts } from "./research-capacity";
import { getPerformanceBundle } from "./performance";
import { getUniverseNews, mergeNewsEvidence, assessUniverseNewsFreshness } from "./universe";
import { getNewsEvidence } from "./news";
import { baselineNewsSymbols } from "./news-scope";
import { getSecResearchByAssociation } from "../sec/service";
import { summarizeIssuerScreen } from "./market-wide-research";
import { reusableFinancialEvidence } from "./refresh-policy";
import { assessFundamentals } from "./fundamentals";
import { unavailableFundamentals, unavailablePerformance } from "./snapshot-logic";
import type { FundamentalEvidence, NewsEvidence, PerformanceEvidence } from "./types";

export async function getDailyResearchPool():Promise<CandidatePool>{
  try{
    const [market,screen]=await Promise.all([getDailyMarketDiscovery(),getIssuerScreen()]);
    const now=new Date();
    const pool=selectResearchCandidates(market,now,screen.records);
    return screen.status==="ok"&&market.rows.length?{...pool,issuerScreen:summarizeIssuerScreen(market.rows,screen.records,now)}:pool;
  }
  catch{return emptyCandidatePool();}
}
const candidateNews=unstable_cache(async (symbols:string[],names:Record<string,string>)=>getNewsEvidence(symbols,new Date(),names),["rotating-research-news-v2"],{revalidate:60});
/** No caller-controlled scope: cache keys originate only from the daily discovery engine. */
export async function getResearchNews(poolPromise:Promise<CandidatePool>=getDailyResearchPool()):Promise<NewsEvidence>{
  const baselinePromise=getUniverseNews().then(base=>({base}),()=>({base:null}));
  const pool=await poolPromise;
  const groups=discoveryCohorts(pool.candidates.map(c=>c.symbol)),names=Object.fromEntries(pool.candidates.map(c=>[c.symbol,c.name]));
  const resultsPromise=Promise.all(groups.map(async symbols=>{
    try {
      const news=assessUniverseNewsFreshness(await (process.env.NODE_ENV==="test"?getNewsEvidence(symbols):candidateNews(symbols,Object.fromEntries(symbols.map(s=>[s,names[s]??""])))));
      return {symbols,news};
    } catch {return {symbols,news:null};}
  }));
  const [{base},results]=await Promise.all([baselinePromise,resultsPromise]);
  if(!base)throw Error("Baseline news unavailable");
  const covered=[...baselineNewsSymbols];
  const sources=[base];
  for(const {symbols,news} of results){
    if(news?.status==="ok"){covered.push(...symbols);sources.push(news);}
  }
  const merged=sources.length===1?base:mergeNewsEvidence(sources);
  return {...merged,coveredSymbols:covered,reason:results.some(r=>r.news?.status!=="ok")?(merged.reason??"")+" Some discovery news cohorts could not be verified; affected candidates are unscored.":merged.reason};
}
export async function getCandidateHistory(pool:CandidatePool,chart=false,onlySymbol?:string):Promise<Record<string,PerformanceEvidence>>{
  const groups=discoveryCohorts(pool.candidates.map(c=>c.symbol)).filter(group=>!onlySymbol||group.includes(onlySymbol));
  const now=new Date();
  const bundles=await Promise.all(groups.map(async group=>{
    try{return {group,history:await getPerformanceBundle([...group,"SPY"],now,chart)};}
    catch{return {group,history:{} as Record<string,PerformanceEvidence>};}
  }));
  const reference=bundles.map(b=>b.history.SPY).find(p=>p?.status==="ok");
  if(!reference)return {};
  const combined:Record<string,PerformanceEvidence>={SPY:reference};
  for(const {group,history} of bundles){
    if(!candidateBenchmarkMatches(history.SPY,reference))continue;
    for(const symbol of group)if(history[symbol])combined[symbol]=history[symbol];
  }
  return combined;
}
export async function getActiveCandidate(symbol:string){
  const pool=await getDailyResearchPool();
  const candidate=pool.candidates.find(c=>c.symbol===symbol);
  return candidate?{pool,candidate}:null;
}
export async function getDiscoveredChart(symbol:string):Promise<PerformanceEvidence|null>{
  const active=await getActiveCandidate(symbol);
  if(!active)return null;
  const history=await getCandidateHistory(active.pool,true,symbol);
  return history[symbol]??unavailablePerformance(symbol,"Daily discovery cohort did not return validated history.");
}
export type DiscoveredFinancials={profile:ReturnType<typeof discoveryProfile>;fundamentals:FundamentalEvidence};
export async function assessDiscoveredFinancials(pool:CandidatePool,symbol:string,price:number|null):Promise<DiscoveredFinancials>{
  const candidate=pool.candidates.find(c=>c.symbol===symbol);
  if(!candidate)throw Error("Unknown daily discovery candidate");
  const sec=await getSecResearchByAssociation(candidate);
  const profile=discoveryProfile(candidate,pool,sec);
  if(profile.sector==="Unclassified")return {profile,fundamentals:{...unavailableFundamentals(symbol,"SEC operating issuer, ticker/exchange association or eligible industry could not be verified. A specialised financial-sector rubric is required for financial issuers."),retrievedAt:sec.status==="ok"?sec.retrievedAt:null}};
  const fundamentals=assessFundamentals(symbol,sec,price);
  return {profile,fundamentals};
}
// Only daily cohort members can use this cache; never expose caller-supplied symbols.
const cachedDiscoveredFinancials=unstable_cache(async (pool:CandidatePool,symbol:string,price:number|null)=>{
  const result=await assessDiscoveredFinancials(pool,symbol,price);
  if(!reusableFinancialEvidence(result.fundamentals))throw Error("SEC evidence not retrieved; retry on a later refresh.");
  return result;
},["rotating-research-financials-v4"],{revalidate:3600});
export function getDiscoveredFinancials(pool:CandidatePool,symbol:string,price:number|null){
  const {issuerScreen,...scope}=pool;
  void issuerScreen;
  return (process.env.NODE_ENV==="test"?assessDiscoveredFinancials:cachedDiscoveredFinancials)(scope,symbol,price);
}

