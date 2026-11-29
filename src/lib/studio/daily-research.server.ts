import { unstable_cache } from "next/cache";
import { getDailyMarketDiscovery } from "./market-discovery";
import { selectResearchCandidates, emptyCandidatePool, discoveryProfile, type CandidatePool } from "./research-candidates";
import { getPerformanceBundle } from "./performance";
import { getUniverseNews, mergeNewsEvidence, assessUniverseNewsFreshness } from "./universe";
import { getNewsEvidence } from "./news";
import { baselineNewsSymbols } from "./news-scope";
import { getSecResearch } from "../sec/service";
import { assessFundamentals } from "./fundamentals";
import { unavailableFundamentals, unavailablePerformance } from "./snapshot-logic";
import type { FundamentalEvidence, NewsEvidence, PerformanceEvidence } from "./types";

export async function getDailyResearchPool():Promise<CandidatePool>{
  try{return selectResearchCandidates(await getDailyMarketDiscovery());}
  catch{return emptyCandidatePool();}
}
const candidateNews=unstable_cache(async (symbols:string[])=>getNewsEvidence(symbols),["rotating-research-news-v1"],{revalidate:60});
/** No caller-controlled scope: cache keys originate only from the daily discovery engine. */
export async function getResearchNews(poolPromise:Promise<CandidatePool>=getDailyResearchPool()):Promise<NewsEvidence>{
  const baselinePromise=getUniverseNews().then(base=>({base}),()=>({base:null}));
  const pool=await poolPromise;
  const symbols=pool.candidates.map(c=>c.symbol).sort();
  const candidatePromise=symbols.length?(process.env.NODE_ENV==="test"?getNewsEvidence(symbols):candidateNews(symbols)).then(n=>assessUniverseNewsFreshness(n)).catch(()=>null):Promise.resolve(null);
  const [{base},extra]=await Promise.all([baselinePromise,candidatePromise]);
  if(!base)throw Error("Baseline news unavailable");
  const curated={...base,coveredSymbols:[...baselineNewsSymbols]};
  if(!symbols.length)return curated;
  if(!extra||extra.status!=="ok")return {...curated,reason:(base.reason??"")+" Daily discovery news could not be verified; new candidates are unscored."};
  const merged=mergeNewsEvidence([base,extra]);
  return {...merged,coveredSymbols:[...baselineNewsSymbols,...symbols]};
}
export async function getCandidateHistory(pool:CandidatePool,chart=false):Promise<Record<string,PerformanceEvidence>>{
  if(!pool.candidates.length)return {};
  const symbols=[...pool.candidates.map(c=>c.symbol).sort(),"SPY"];
  try{return await getPerformanceBundle(symbols,new Date(),chart);}
  catch{return {};}
}
export async function getActiveCandidate(symbol:string){
  const pool=await getDailyResearchPool();
  const candidate=pool.candidates.find(c=>c.symbol===symbol);
  return candidate?{pool,candidate}:null;
}
export async function getDiscoveredChart(symbol:string):Promise<PerformanceEvidence|null>{
  const active=await getActiveCandidate(symbol);
  if(!active)return null;
  const history=await getCandidateHistory(active.pool,true);
  return history[symbol]??unavailablePerformance(symbol,"Daily discovery cohort did not return validated history.");
}
export type DiscoveredFinancials={profile:ReturnType<typeof discoveryProfile>;fundamentals:FundamentalEvidence};
export async function assessDiscoveredFinancials(pool:CandidatePool,symbol:string,price:number|null):Promise<DiscoveredFinancials>{
  const candidate=pool.candidates.find(c=>c.symbol===symbol);
  if(!candidate)throw Error("Unknown daily discovery candidate");
  const sec=await getSecResearch(symbol);
  const profile=discoveryProfile(candidate,pool,sec);
  if(profile.sector==="Unclassified")return {profile,fundamentals:unavailableFundamentals(symbol,"SEC operating issuer, ticker/exchange association or eligible industry could not be verified. A specialised financial-sector rubric is required for financial issuers.")};
  const fundamentals=assessFundamentals(symbol,sec,price);
  return {profile,fundamentals};
}
// Only daily cohort members can use this cache; never expose caller-supplied symbols.
const cachedDiscoveredFinancials=unstable_cache(assessDiscoveredFinancials,["rotating-research-financials-v1"],{revalidate:3600});
export function getDiscoveredFinancials(pool:CandidatePool,symbol:string,price:number|null){
  return (process.env.NODE_ENV==="test"?assessDiscoveredFinancials:cachedDiscoveredFinancials)(pool,symbol,price);
}
