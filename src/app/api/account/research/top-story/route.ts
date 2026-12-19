import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {getNewsEvidence} from '../../../../../lib/studio/news';
import {readQualityList} from '../../../../../lib/market/listing-snapshot.server';
import {FIXED_BIG_NAMES,scanPool} from '../../../../../lib/studio/why-scan';
import {ownerFinnhubMarketNews} from '../../../../../lib/studio/finnhub-evidence-server';
import {pickCombinedTopStory} from '../../../../../lib/studio/top-story';
import type {NewsItem} from '../../../../../lib/studio/types';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const cache=new Map<string,{at:number;items:NewsItem[]}>();
const chunks=<T,>(xs:T[],n:number)=>Array.from({length:Math.ceil(xs.length/n)},(_,i)=>xs.slice(i*n,i*n+n));
export async function POST(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==url.origin||url.search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
  const body:unknown=await request.json().catch(()=>null);
  const watchlist=body&&typeof body==='object'&&Array.isArray((body as {watchlist?:unknown}).watchlist)?(body as {watchlist:unknown[]}).watchlist.filter((x):x is string=>typeof x==='string').slice(0,40):[];
  const ranked=(await readQualityList().catch(()=>null))?.rows.map(r=>r.symbol).slice(0,20)??[];
  const pool=scanPool({watchlist,ranked},60);
  const key=pool.join(',');
  const hit=cache.get(key);
  const readAlpaca=async()=>{
   if(hit&&Date.now()-hit.at<5*60_000)return hit.items;
   const reads=await Promise.all(chunks(pool,10).map(c=>getNewsEvidence(c).then(r=>r.status==='ok'?r.items as NewsItem[]:null).catch(()=>null)));
   const items=reads.flatMap(r=>r??[]);
   if(reads.some(r=>r!==null)){cache.set(key,{at:Date.now(),items});if(cache.size>40)cache.delete(cache.keys().next().value!);}
   return items;
  };
  // A failed/empty provider never prevents the other from contributing. Finnhub
  // still uses its existing enable flags, shared quota and five-minute cache.
  const [items,finnhub]=await Promise.all([readAlpaca().catch(()=>[]),ownerFinnhubMarketNews().catch(()=>undefined)]);
  const priority=[...watchlist,...FIXED_BIG_NAMES,...ranked];
  return Response.json({status:'ok',...pickCombinedTopStory(items,finnhub,priority)},{headers});
 }catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
