import {accessCookie,ownerFor,privateEnabled} from '../../../../../lib/private-session';
import {getNewsEvidence} from '../../../../../lib/studio/news';
import {readQualityList} from '../../../../../lib/market/listing-snapshot.server';
import {FIXED_BIG_NAMES,scanPool} from '../../../../../lib/studio/why-scan';
import {ownerFinnhubMarketNews} from '../../../../../lib/studio/finnhub-evidence-server';
import {pickTopStory,pickFinnhubMarketStory,type TopStory} from '../../../../../lib/studio/top-story';
import type {NewsItem} from '../../../../../lib/studio/types';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=60;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const cache=new Map<string,{at:number;story:TopStory|null;canFallback:boolean}>();
const chunks=<T,>(xs:T[],n:number)=>Array.from({length:Math.ceil(xs.length/n)},(_,i)=>xs.slice(i*n,i*n+n));
async function storyResponse(story:TopStory|null,canFallback:boolean){
 // Only cache the Alpaca result here. Finnhub must recheck its own flags and quota-aware cache.
 const marketStory=!story&&canFallback?pickFinnhubMarketStory(await ownerFinnhubMarketNews().catch(()=>undefined)):null;
 return Response.json({status:'ok',story,marketStory},{headers});
}
export async function POST(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==url.origin||url.search)return Response.json({status:'unavailable'},{status:403,headers});
 try{
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(accessCookie+'='))?.slice(accessCookie.length+1);
  if(!await ownerFor(token))return Response.json({status:'unavailable'},{status:401,headers});
  const body:unknown=await request.json().catch(()=>null);
  const watchlist=body&&typeof body==='object'&&Array.isArray((body as {watchlist?:unknown}).watchlist)?(body as {watchlist:unknown[]}).watchlist.filter((x):x is string=>typeof x==='string').slice(0,40):[];
  const now=new Date();
  const ranked=(await readQualityList().catch(()=>null))?.rows.map(r=>r.symbol).slice(0,20)??[];
  const pool=scanPool({watchlist,ranked},60);
  const key=pool.join(',');
  const hit=cache.get(key);
  if(hit&&now.valueOf()-hit.at<5*60_000)return storyResponse(hit.story,hit.canFallback);
  const reads=await Promise.all(chunks(pool,10).map(c=>getNewsEvidence(c).then(r=>r.status==='ok'?r.items as NewsItem[]:null).catch(()=>null)));
  if(reads.every(r=>r===null))return Response.json({status:'unavailable'},{status:503,headers});
  const priority=[...[...FIXED_BIG_NAMES].reverse(),...watchlist.slice().reverse()];  // later entries rank higher: watchlist first
  const story=pickTopStory(reads.flatMap(r=>r??[]),priority,now);
  const canFallback=reads.every(r=>r!==null);
  cache.set(key,{at:now.valueOf(),story,canFallback});if(cache.size>40)cache.delete(cache.keys().next().value!);
  return storyResponse(story,canFallback);
 }catch{return Response.json({status:'unavailable'},{status:503,headers});}
}
