import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {ownerPriceTargets} from './sentisense-server';
import type {TargetBand} from './sentisense-data';
import {unstable_cache} from 'next/cache';
import {parseRecommendations,parseEarnings,type Recommendation,type EarningsEstimate} from './free-provider-data';
import {reserveFreeProvider,type FreeProvider} from './free-provider-quota';
const symbolValid=(s:string)=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
type SourceResult<T>={status:'ok'|'unavailable'|'disabled';data:T[]};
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
 const key=keyFor(provider,env);if(!key||!symbolValid(symbol))return {status:'disabled',data:[]};
 if(!await reserve(provider))return {status:'unavailable',data:[]};
 try{
 const url=new URL(provider==='finnhub'?'https://finnhub.io/api/v1/stock/recommendation':'https://www.alphavantage.co/query');
 url.searchParams.set('symbol',symbol);
 const headers:Record<string,string>={Accept:'application/json'};
 if(provider==='finnhub')headers['X-Finnhub-Token']=key;else{url.searchParams.set('function','EARNINGS');url.searchParams.set('apikey',key)}
 const raw=await boundedJson(await fetchWithoutRedirect(url,{headers,cache:'no-store',signal:AbortSignal.timeout(8000)},fetcher));
 const data=parse(raw,symbol);return {status:data.length?'ok':'unavailable',data};
 }catch{return {status:'unavailable',data:[]}}
}
const recommendations=unstable_cache(async(symbol:string)=>fetchProvider('finnhub',symbol,parseRecommendations),['finnhub-recommendation-v1'],{revalidate:86400});
const earnings=unstable_cache(async(symbol:string)=>fetchProvider('alpha-vantage',symbol,parseEarnings),['alpha-earnings-v1'],{revalidate:86400});
export async function ownerProviderData(symbol:string):Promise<ProviderResult>{
 const [r,e,t]=await Promise.all([keyFor('finnhub',process.env)?recommendations(symbol):Promise.resolve({status:'disabled' as const,data:[]}),keyFor('alpha-vantage',process.env)?earnings(symbol):Promise.resolve({status:'disabled' as const,data:[]}),ownerPriceTargets(symbol)]);
 return {recommendations:r,earnings:e,priceTargets:t}
}
