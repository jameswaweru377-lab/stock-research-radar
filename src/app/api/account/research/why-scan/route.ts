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
/** News is read in small waves so concurrent scans stay under the news provider's limit of 8 requests in flight. */
async function newsWaves(groups:string[][]):Promise<(ScanItem[]|null)[]>{
 const out:(ScanItem[]|null)[]=[];
 for(let i=0;i<groups.length;i+=3)out.push(...await Promise.all(groups.slice(i,i+3).map(c=>getNewsEvidence(c).then(r=>r.status==='ok'?r.items as ScanItem[]:null).catch(()=>null))));
 return out;
}
async function scan(symbols:string[],now:Date):Promise<ScanTag[]>{
 const need=symbols.filter(s=>(cache.get(s)?.at??0)+TTL<now.valueOf());
 const fresh=new Map<string,ScanTag>();
 if(need.length){
  const groups=chunks(need,10);
  const [factReads,newsReads]=await Promise.all([
   Promise.all(chunks(need,30).map(c=>readListingFacts(c).catch(()=>null))),
   newsWaves(groups)]);
  const facts=new Map(factReads.flatMap(r=>r?.rows??[]).filter(r=>r.facts).map(r=>[r.symbol,r.facts!]));
  // Each group of 10 is judged on its own news read. A group whose read failed is answered but not kept,
  // so one busy or failed read no longer hides the news of every stock for five minutes.
  groups.forEach((group,i)=>{for(const s of group){const tag=classifyScan(s,facts.get(s),newsReads[i],now);if(newsReads[i]!==null)cache.set(s,{at:now.valueOf(),tag});else fresh.set(s,tag);}});
  if(cache.size>600)for(const [k,v] of cache)if(v.at+TTL<now.valueOf())cache.delete(k);
 }
 return symbols.map(s=>fresh.get(s)??cache.get(s)!.tag);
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
