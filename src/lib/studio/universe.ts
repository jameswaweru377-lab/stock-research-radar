/** Stable, intentionally small cohorts share provider caches across routes. */
import { unstable_cache } from "next/cache";
import { researchProfiles, researchSymbols } from "../data/seed";
import { getPerformanceBundle } from "./performance";
import { getNewsEvidence } from "./news";
import { unavailablePerformance } from "./snapshot-logic";
import type { NewsEvidence, NewsItem, PerformanceEvidence } from "./types";

export const researchCohorts: string[][] = [researchSymbols.slice(0,13),researchSymbols.slice(13)].filter(x=>x.length).map(x=>[...x,"SPY"]);
const allowed = new Set<string>([...researchSymbols,"SPY"]);
const noNews = ():NewsEvidence => ({status:"unavailable",source:"Alpaca News",retrievedAt:null,reason:"A research cohort could not be checked.",items:[]});
export async function getUniversePerformance(requested: string[], includeChart = false):Promise<Record<string,PerformanceEvidence>> {
 const symbols = [...new Set(requested)].filter(s=>allowed.has(s));
 const cohorts = researchCohorts.filter((group,i)=>symbols.some(s=>s!=="SPY"&&group.includes(s)) || (i===0&&symbols.length===1&&symbols[0]==="SPY"));
 const bundles = await Promise.all(cohorts.map(group=>(includeChart ? getPerformanceBundle(group,new Date(),true) : getPerformanceBundle(group)).catch(()=>({} as Record<string,PerformanceEvidence>))));
 const benchmarks = bundles.map(b=>b.SPY).filter(p=>p?.status==="ok");
 const conflict = benchmarks.length>1&&benchmarks.some(p=>p.asOf!==benchmarks[0].asOf||p.latestClose!==benchmarks[0].latestClose||p.source!==benchmarks[0].source);
 const combined:Record<string,PerformanceEvidence> = Object.assign({},...bundles);
 if(conflict)combined.SPY=unavailablePerformance("SPY","Cohorts returned incompatible completed-session benchmark evidence.");
 else if(benchmarks.length)combined.SPY=benchmarks[0];
 return Object.fromEntries(symbols.map(s=>[s,combined[s]??unavailablePerformance(s,"The bounded history cohort returned no validated evidence.")]));
}
async function loadUniverseNews():Promise<NewsEvidence>{
 const names=Object.fromEntries(researchProfiles.map(p=>[p.symbol,p.name]));
 const results=await Promise.all(researchCohorts.map(group=>getNewsEvidence(group,new Date(),names).catch(noNews)));
 return mergeNewsEvidence(results);
}
export function mergeNewsEvidence(results:NewsEvidence[]):NewsEvidence {
 const items=new Map<string,NewsItem>();
 let invalid=false;
 for(const r of results) for(const n of r.items){
  const prior=items.get(n.id);
  if(!prior){items.set(n.id,{...n,symbols:[...n.symbols]});continue;}
  if(prior.headline!==n.headline||prior.publishedAt!==n.publishedAt||prior.source!==n.source){invalid=true;continue;}
  items.set(n.id,{...prior,symbols:[...new Set([...prior.symbols,...n.symbols])].sort(),unconfirmedSymbols:[...new Set([...(prior.unconfirmedSymbols??[]),...(n.unconfirmedSymbols??[])])].sort(),material:prior.material||n.material,category:prior.material?prior.category:n.category});
 }
 const dates=results.map(r=>r.retrievedAt?Date.parse(r.retrievedAt):NaN);
 const ok=!invalid&&results.every(r=>r.status==="ok")&&dates.every(Number.isFinite);
 const notes=[...new Set(results.map(r=>r.reason).filter(Boolean))].join(" ");
 return {status:ok?"ok":"unavailable",source:"Alpaca News",retrievedAt:dates.every(Number.isFinite)?new Date(Math.min(...dates)).toISOString():null,reason:`Checked ${results.length} bounded research cohorts. ${ok?"":"Coverage incomplete; affected scores are withheld. "}${invalid?"Conflicting provider identifiers were encountered. ":""}${notes}`,items:[...items.values()].sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))};
}

/** All consumers share the same fixed, parameterless normalized cache key.
 * Revalidation is lazy, only on access. No subscription or background poll.
 * Next may serve a previous response during revalidation; its original
 * retrieval timestamp is preserved and checked by downstream ranking gates.
 */
const cachedUniverseNews=unstable_cache(loadUniverseNews,["studio-universe-news-v2"],{revalidate:60});
let pendingNews:Promise<NewsEvidence>|undefined;
export function assessUniverseNewsFreshness(evidence:NewsEvidence,now=new Date()):NewsEvidence{
 const age=now.valueOf()-Date.parse(evidence.retrievedAt??"");
 if(evidence.status==="ok"&&(!Number.isFinite(age)||age< -60_000||age>300_000)){
  return {...evidence,status:"unavailable",reason:"The shared news retrieval is stale or invalid; scores are withheld pending a fresh check. "+(evidence.reason??"")};
 }
 return evidence;
}
/** Next may return stale data while revalidation runs. Give the existing bounded
 * provider cache one synchronous opportunity to refresh; concurrent callers
 * still share pendingNews and provider cooldowns. Never relabel stale evidence. */
export async function refreshStaleUniverseNews(cached:NewsEvidence,load:()=>Promise<NewsEvidence>,now=new Date()):Promise<NewsEvidence>{
 const age=now.valueOf()-Date.parse(cached.retrievedAt??"");
 const assessed=assessUniverseNewsFreshness(cached,now);
 if(Number.isFinite(age)&&age>=-60_000&&age<=300_000)return assessed;
 try{
  const refreshed=assessUniverseNewsFreshness(await load(),new Date());
  if(refreshed.status==="ok"||refreshed.items.length)return refreshed;
  return {...assessed,status:"unavailable",reason:(assessed.reason??"")+" Live refresh was unavailable."};
 }catch{return {...assessed,status:"unavailable",reason:(assessed.reason??"")+" Live refresh was unavailable."};}
}
export async function getUniverseNews():Promise<NewsEvidence>{
 if(!pendingNews)pendingNews=(process.env.NODE_ENV==="test"?loadUniverseNews():(async()=>refreshStaleUniverseNews(await cachedUniverseNews(),loadUniverseNews))()).finally(()=>{pendingNews=undefined;});
 return pendingNews;
}
