import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {getNewsEvidence} from '../../../../../lib/studio/news';
import {readListingFacts,readQualityList} from '../../../../../lib/market/listing-snapshot.server';
import {candidateCount,classifyScan,scanPool,type ScanItem,type ScanTag} from '../../../../../lib/studio/why-scan';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const TTL=5*60_000;
const cache=new Map<string,{at:number;tag:ScanTag}>();
const chunks=<T,>(xs:T[],n:number)=>Array.from({length:Math.ceil(xs.length/n)},(_,i)=>xs.slice(i*n,i*n+n));
async function scan(symbols:string[],now:Date):Promise<ScanTag[]>{
 const need=symbols.filter(s=>(cache.get(s)?.at??0)+TTL<now.valueOf());
 if(need.length){
  const [factReads,newsReads]=await Promise.all([
   Promise.all(chunks(need,30).map(c=>readListingFacts(c).catch(()=>null))),
   Promise.all(chunks(need,10).map(c=>getNewsEvidence(c).then(r=>r.status==='ok'?r.items as ScanItem[]:null).catch(()=>null)))]);
  const facts=new Map(factReads.flatMap(r=>r?.rows??[]).filter(r=>r.facts).map(r=>[r.symbol,r.facts!]));
  const feedOk=newsReads.every(r=>r!==null);
  const items=feedOk?newsReads.flatMap(r=>r??[]):null;
  for(const s of need)cache.set(s,{at:now.valueOf(),tag:classifyScan(s,facts.get(s),items,now)});
  if(cache.size>600)for(const [k,v] of cache)if(v.at+TTL<now.valueOf())cache.delete(k);
 }
 return symbols.map(s=>cache.get(s)!.tag);
}
export async function POST(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==url.origin||url.search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
  const body:unknown=await request.json().catch(()=>null);
  const list=(k:string)=>body&&typeof body==='object'&&Array.isArray((body as Record<string,unknown>)[k])?((body as Record<string,unknown[]>)[k]).filter((x):x is string=>typeof x==='string').slice(0,80):[];
  const now=new Date();
  // Ranked top 20; go down to 50 only when fewer than 10 of those have anything that could explain them.
  const ranked=(await readQualityList().catch(()=>null))?.rows.map(r=>r.symbol)??[];
  let rankedPool=ranked.slice(0,20),tags=await scan(scanPool({watchlist:list('watchlist'),ranked:rankedPool,shown:list('shown')}),now);
  const rankedTags=(set:string[])=>tags.filter(t=>set.includes(t.symbol));
  if(ranked.length>20&&candidateCount(rankedTags(rankedPool))<10){
   rankedPool=ranked.slice(0,50);tags=await scan(scanPool({watchlist:list('watchlist'),ranked:rankedPool,shown:list('shown')}),now);
  }
  return Response.json({status:'ok',asOf:now.toISOString(),rankedChecked:rankedPool.length,tags:Object.fromEntries(tags.map(t=>[t.symbol,t]))},{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
