import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {createHash} from 'node:crypto';
import {reserveFreeProvider} from './free-provider-quota';
import {recordNewsUsage,type UsageDelta} from './news-usage';
import {finnhubDay,finnhubDescriptions,finnhubGroups,isFinnhubGroup,normalizeFinnhub,validFinnhubSymbol,type FinnhubCategory,type FinnhubEvidence,type FinnhubEvidenceStatus,type FinnhubGroup} from './finnhub-evidence';

type Env=Record<string,string|undefined>;
type ProviderDeps={env?:Env;fetcher?:typeof fetch;reserve?:typeof reserveFreeProvider;now?:Date;clock?:()=>Date};
const base='https://finnhub.io/api/v1';
const paths:Record<FinnhubCategory,string>={
 profile:'/stock/profile2',metrics:'/stock/metric',peers:'/stock/peers','eps-surprises':'/stock/earnings',
 'earnings-calendar':'/calendar/earnings','insider-transactions':'/stock/insider-transactions','insider-sentiment':'/stock/insider-sentiment',
 quote:'/quote','company-news':'/company-news','market-news':'/news','ipo-calendar':'/calendar/ipo',
};
const newsCategory=(c:FinnhubCategory)=>c==='market-news'||c==='company-news';
const globalCategory=(c:FinnhubCategory)=>c==='market-news'||c==='ipo-calendar';
const cacheTtl:Record<FinnhubCategory,number>={
 profile:3600_000,metrics:3600_000,peers:3600_000,'eps-surprises':3600_000,'earnings-calendar':900_000,
 'insider-transactions':1800_000,'insider-sentiment':3600_000,quote:60_000,'company-news':300_000,'market-news':900_000,'ipo-calendar':900_000,
};
function keyFor(env:Env):string|null {
 const key=env.FINNHUB_API_KEY;
 return env.RADAR_PRIVATE_SITE_ENABLED==='true'&&env.RADAR_FINNHUB_ENABLED==='true'&&env.RADAR_FINNHUB_EVIDENCE_ENABLED==='true'&&typeof key==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(key)?key:null;
}
export const finnhubEvidenceEnabled=(env:Env=process.env)=>keyFor(env)!==null;
function unavailable(category:FinnhubCategory,status:FinnhubEvidenceStatus,now?:Date):FinnhubEvidence {
 return {category,status,source:'Finnhub',sourceUrl:'https://finnhub.io/docs/api/'+finnhubDescriptions[category].doc,asOf:null,retrievedAt:now?.toISOString()??null,rows:[]};
}
function endpoint(category:FinnhubCategory,symbol:string,now:Date):URL {
 const url=new URL(base+paths[category]);
 if(!globalCategory(category))url.searchParams.set('symbol',symbol);
 const window=(from:number,to:number)=>{url.searchParams.set('from',finnhubDay(now,from));url.searchParams.set('to',finnhubDay(now,to));};
 switch(category){
  case 'metrics':url.searchParams.set('metric','all');break;
  case 'peers':url.searchParams.set('grouping','subIndustry');break;
  case 'eps-surprises':url.searchParams.set('limit','4');break;
  case 'earnings-calendar':window(-14,14);url.searchParams.set('international','false');break;
  case 'ipo-calendar':window(-14,14);break;
  case 'company-news':window(-7,0);break;
  case 'market-news':url.searchParams.set('category','general');break;
  case 'insider-transactions':window(-90,0);break;
  case 'insider-sentiment':window(-180,0);break;
 }
 return url;
}
async function readBoundedJson(response:Response):Promise<unknown>{
 const max=1_000_000;
 if(!response.ok||!response.body||!response.headers.get('content-type')?.toLowerCase().includes('application/json')||Number(response.headers.get('content-length'))>max)throw Error('Provider payload unavailable');
 const reader=response.body.getReader();
 const decoder=new TextDecoder();let bytes=0;let result='';
 try{
  while(true){
   const next=await reader.read();if(next.done)break;
   bytes+=next.value.length;
   if(bytes>max){await reader.cancel();throw Error('Provider payload exceeds limit')}
   result+=decoder.decode(next.value,{stream:true});
  }
  return JSON.parse(result+decoder.decode());
 }finally{reader.releaseLock()}
}
/** Exactly one documented request per permit; no key in URLs, no redirects/retries or persistent data cache. */
export async function fetchFinnhubCategory(category:FinnhubCategory,symbol:string,{env=process.env,fetcher=fetch,reserve=reserveFreeProvider,now,clock=now?()=>now:()=>new Date()}:ProviderDeps={}):Promise<FinnhubEvidence>{
 const key=keyFor(env);
 const started=now??clock();
 if(!key||!validFinnhubSymbol(symbol)||!Number.isFinite(started.getTime()))return unavailable(category,'disabled');
 try {
  if(!await reserve('finnhub')){if(newsCategory(category))recordNewsUsage('finnhub',{quotaBlocked:1});return unavailable(category,'quota');}
 }catch{if(newsCategory(category))recordNewsUsage('finnhub',{quotaBlocked:1});return unavailable(category,'quota')}
 const usage:UsageDelta={requests:1,errors:1};
 try {
  const response=await fetchWithoutRedirect(endpoint(category,symbol,started),{headers:{Accept:'application/json','X-Finnhub-Token':key},cache:'no-store',signal:AbortSignal.timeout(8000)},fetcher);
  if(response.status===401||response.status===403)return unavailable(category,'denied',clock());
  if(response.status===429){usage.rateLimited=1;return unavailable(category,'quota',clock());}
  const payload=await readBoundedJson(response);
  const completed=clock();
  const normalized=normalizeFinnhub(category,payload,symbol,completed);
  if(!normalized)return unavailable(category,'unavailable',completed);
  if(newsCategory(category)&&Array.isArray(payload)&&payload.length<=1000){usage.examined=payload.length;usage.retained=normalized.rows.length;}
  if(['ok','partial','empty'].includes(normalized.status))usage.errors=0;
  return {...unavailable(category,normalized.status,completed),...normalized};
 }catch{return unavailable(category,'unavailable',clock())}finally{if(newsCategory(category))recordNewsUsage('finnhub',usage);}
}
type LoaderDeps=Omit<ProviderDeps,'now'>&{clock?:()=>Date};
type CacheEntry={expiresAt:number;promise:Promise<FinnhubEvidence>};
/** Small short-lived process cache, deliberately not a durable licensed-data store.
 * Shared distributed quota still applies on cache misses in every app instance.
 */
export function createFinnhubEvidenceLoader({env=process.env,fetcher=fetch,reserve=reserveFreeProvider,clock=()=>new Date()}:LoaderDeps={}){
 const cache=new Map<string,CacheEntry>();let identity:string|null=null;
 return async function load(symbol:string,group:FinnhubGroup,only?:FinnhubCategory):Promise<FinnhubEvidence[]>{
  if(!isFinnhubGroup(group))return [];
  const categories:readonly FinnhubCategory[]=finnhubGroups[group];
  const selected=categories.filter(category=>only===undefined||category===only);
  const key=keyFor(env);
  if(!key){cache.clear();identity=null;return selected.map(category=>unavailable(category,'disabled'))}
  if(!validFinnhubSymbol(symbol))return selected.map(category=>unavailable(category,'disabled'));
  const nextIdentity=createHash('sha256').update(key+'\0'+(env.RADAR_INVESTMENT_OWNER_ID??'')).digest('hex');
  if(identity!==nextIdentity){cache.clear();identity=nextIdentity}
  const now=clock();
  if(!Number.isFinite(now.getTime()))return selected.map(category=>unavailable(category,'disabled'));
  const stamp=now.getTime();
  for(const [id,entry] of cache)if(stamp>=entry.expiresAt)cache.delete(id);
  async function categoryResult(category:FinnhubCategory):Promise<FinnhubEvidence>{
   const cacheId=category+':'+(globalCategory(category)?'market':symbol);
   let entry=cache.get(cacheId);
   if(!entry){
    while(cache.size>=128){const first=cache.keys().next().value;if(first===undefined)break;cache.delete(first)}
    const promise=fetchFinnhubCategory(category,symbol,{env,fetcher,reserve,now,clock});
    entry={expiresAt:stamp+cacheTtl[category],promise};cache.set(cacheId,entry);
    const captured=entry;
    void promise.then(result=>{
     // Negative cache prevents repeat 403/429 probes and temporary failure storms.
     if(cache.get(cacheId)===captured&&['denied','quota','unavailable'].includes(result.status))captured.expiresAt=stamp+(result.status==='denied'?3600_000:60_000);
    });
   }else if(newsCategory(category))recordNewsUsage('finnhub',{cacheHits:1});
   const result=await entry.promise;
   // Cached price records must be evaluated against request time, never presented as live.
   return result.category==='quote'&&result.status==='ok'&&result.asOf&&stamp-Date.parse(result.asOf)>900_000?{...result,status:'stale'}:result;
  }
  const results=await Promise.all(selected.map(categoryResult));
  // If configuration changes during execution, do not return previously authorized data.
  if(keyFor(env)!==key||identity!==nextIdentity)return selected.map(category=>unavailable(category,'disabled'));
  return results;
 };
}
export const ownerFinnhubEvidence=createFinnhubEvidenceLoader();

/** General market news shares the existing owner evidence cache and quota, without fetching company news. */
export async function ownerFinnhubMarketNews():Promise<FinnhubEvidence|undefined>{
 return (await ownerFinnhubEvidence('SPY','news','market-news'))[0];
}
