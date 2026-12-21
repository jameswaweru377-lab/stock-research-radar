import {createCompletedCache} from '../server-completed-cache';
import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {ownerPriceTargets} from './sentisense-server';
import type {TargetBand} from './sentisense-data';
import {unstable_cache} from 'next/cache';
import {parseRecommendations,parseEarnings,type Recommendation,type EarningsEstimate} from './free-provider-data';
import {reserveFreeProvider,type FreeProvider} from './free-provider-quota';
const symbolValid=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
/** Why a source has no data: switched off, no request permit, provider error, unreadable reply, or simply no coverage. */
export type SourceReason='disabled'|'quota'|'provider'|'format'|'none';
type SourceResult<T>={status:'ok'|'unavailable'|'disabled';data:T[];reason?:SourceReason};
type ProviderResult={recommendations:SourceResult<Recommendation>;earnings:SourceResult<EarningsEstimate>;priceTargets:TargetBand|null};
type Env=Record<string,string|undefined>;
function keyFor(provider:FreeProvider,env:Env):string|null{
 if(env.RADAR_PRIVATE_SITE_ENABLED!=='true')return null;
 const key=provider==='finnhub'?env.FINNHUB_API_KEY:env.ALPHA_VANTAGE_API_KEY;
 const enabled=provider==='finnhub'?env.RADAR_FINNHUB_ENABLED:env.RADAR_ALPHA_EARNINGS_ENABLED;
 return enabled==='true'&&key&&/^[A-Za-z0-9_-]{8,128}$/.test(key)?key:null;
}
async function boundedJson(response:Response):Promise<unknown>{
 if(!response.ok||!response.body||!response.headers.get('content-type')?.includes('application/json'))throw Error('Provider unavailable');
 const reader=response.body.getReader();let size=0;const decoder=new TextDecoder();let value='';
 try{while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>256000){await reader.cancel();throw Error('Provider payload too large')}value+=decoder.decode(next.value,{stream:true})}return JSON.parse(value+decoder.decode())}finally{reader.releaseLock()}
}
export async function fetchProvider<T>(provider:FreeProvider,symbol:string,parse:(raw:unknown,symbol:string)=>T[],env:Env=process.env,fetcher:typeof fetch=fetch,reserve=reserveFreeProvider):Promise<SourceResult<T>>{
 const key=keyFor(provider,env);if(!key||!symbolValid(symbol))return {status:'disabled',data:[],reason:'disabled'};
 if(!await reserve(provider))return {status:'unavailable',data:[],reason:'quota'};
 let raw:unknown;
 try{
 const url=new URL(provider==='finnhub'?'https://finnhub.io/api/v1/stock/recommendation':'https://www.alphavantage.co/query');
 url.searchParams.set('symbol',symbol);
 const headers:Record<string,string>={Accept:'application/json'};
 if(provider==='finnhub')headers['X-Finnhub-Token']=key;else{url.searchParams.set('function','EARNINGS');url.searchParams.set('apikey',key)}
 raw=await boundedJson(await fetchWithoutRedirect(url,{headers,cache:'no-store',signal:AbortSignal.timeout(8000)},fetcher));
 }catch{return {status:'unavailable',data:[],reason:'provider'}}
 const data=parse(raw,symbol);
 if(data.length)return {status:'ok',data};
 // An empty list is an honest "no coverage"; anything else that parsed to nothing is an unreadable reply.
 return {status:'unavailable',data:[],reason:Array.isArray(raw)&&raw.length===0?'none':'format'};
}
class Uncached extends Error{result:SourceResult<unknown>;constructor(result:SourceResult<unknown>){super('uncached');this.result=result}}
/** Keeps good answers for a day, but a failure only for ten minutes in this copy of the worker, so one bad moment can't hide ratings all day. */
export function cachedSource<T>(name:string,load:(symbol:string)=>Promise<SourceResult<T>>){
 // Bound cooldown memory per source; the distributed permit remains mandatory on misses.
 const failures=createCompletedCache<string,SourceResult<T>>(512);
 const cached=unstable_cache(async(symbol:string)=>{const r=await load(symbol);if(r.status==='ok'||r.reason==='none')return r;throw new Uncached(r)},[name],{revalidate:86400});
 return async(symbol:string,clock=Date.now):Promise<SourceResult<T>>=>{
  const hit=failures.get(symbol,clock());if(hit)return hit.value;
  try{return await cached(symbol)}
  catch(e){const result=(e instanceof Uncached?e.result:{status:'unavailable',data:[],reason:'provider'}) as SourceResult<T>;failures.set(symbol,result,600000,clock());return result}
 };
}
const recommendations=cachedSource('finnhub-recommendation-v2',(symbol:string)=>fetchProvider('finnhub',symbol,parseRecommendations));
const earnings=cachedSource('alpha-earnings-v2',(symbol:string)=>fetchProvider('alpha-vantage',symbol,parseEarnings));
export async function ownerProviderData(symbol:string):Promise<ProviderResult>{
 const [r,e,t]=await Promise.all([keyFor('finnhub',process.env)?recommendations(symbol):Promise.resolve({status:'disabled' as const,data:[],reason:'disabled' as const}),keyFor('alpha-vantage',process.env)?earnings(symbol):Promise.resolve({status:'disabled' as const,data:[],reason:'disabled' as const}),ownerPriceTargets(symbol)]);
 return {recommendations:r,earnings:e,priceTargets:t}
}
