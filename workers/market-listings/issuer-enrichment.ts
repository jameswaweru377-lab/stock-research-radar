import {assertSecUserAgent} from "../../src/lib/sec/client";
import {normalizeSecCatalog,SEC_DISCOVERY_URL,type SecListingAssociation} from "../../src/lib/sec/discovery-catalog-data";
import {reportedShares,sessionNews,type SharesOutstandingFact} from "../../src/lib/facts/issuer";
import {createNewsProvider} from "../../src/lib/studio/news";
import {fetchWithoutRedirect} from "../../src/lib/fetch-without-redirect";
import {fact,type SessionFacts} from "../../src/lib/facts";
import {boundedText,type Env} from "./snapshot";
import type {SnapshotBucket} from "./store";
type Row={symbol:string;facts?:SessionFacts};
type Cached<T>={checkedAt:string;value:T};
const week=7*86400000;
async function read<T>(bucket:SnapshotBucket,key:string):Promise<{value:Cached<T>;etag:string}|null>{
 const head=await bucket.head(key);if(!head||head.size>2_000_000||head.size<1)return null;
 const object=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 if(!object?.arrayBuffer)return null;
 try{const value=JSON.parse(new TextDecoder().decode(await object.arrayBuffer())) as Cached<T>;return Number.isFinite(Date.parse(value.checkedAt))?{value,etag:head.etag}:null;}catch{return null;}
}
async function write<T>(bucket:SnapshotBucket,key:string,value:Cached<T>,etag?:string){
 await bucket.put(key,new TextEncoder().encode(JSON.stringify(value)),{customMetadata:{checkedAt:value.checkedAt},onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:"*"}});
}
/** Background only. One SEC catalog refresh, at most four companyfacts and two
 * news requests per build, sequential SEC calls and weekly cached observations. */
export async function enrichIssuerFacts(rows:readonly Row[],session:string,env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms)),budget=7){
 const candidates=rows.filter(r=>r.facts?.change.value!=null).sort((a,b)=>Math.abs(b.facts!.change.value!)-Math.abs(a.facts!.change.value!)||a.symbol.localeCompare(b.symbol)).slice(0,20);
 if(!candidates.length||budget<=0)return {requests:0,secRequests:0,newsRequests:0};
 const checkedAt=now.toISOString();let requests=0,secRequests=0,newsRequests=0;
 const catalogKey="facts/sec/catalog-v1.json",sharesKey="facts/sec/shares-v1.json";
 try{
  const agent=assertSecUserAgent(env.SEC_USER_AGENT);
  const cached=await read<SecListingAssociation[]>(bucket,catalogKey);
  let catalog=cached?.value.value??[];
  const sec=async(url:string,limit:number)=>{if(requests>=budget)throw Error("Budget");if(secRequests)await wait(1000);requests++;secRequests++;const response=await fetchWithoutRedirect(url,{headers:{"User-Agent":agent,Accept:"application/json"},signal:AbortSignal.timeout(10000)},fetcher);return JSON.parse(await boundedText(response,limit));};
  if(!cached||now.valueOf()-Date.parse(cached.value.checkedAt)>=week){
   // Do not depend on the optional distributed SEC limiter: this scheduled
   // worker is bounded and sequential, one request start per second.
   catalog=normalizeSecCatalog(await sec(SEC_DISCOVERY_URL,2_000_000),checkedAt).records;
   await write(bucket,catalogKey,{checkedAt,value:catalog},cached?.etag);
  }
  const associations=new Map(catalog.map(r=>[r.symbol,r.cik]));
  const existing=await read<Record<string,Cached<SharesOutstandingFact>>>(bucket,sharesKey),shares=existing?.value.value??{};
  let changed=false,companyRequests=0;
  for(const row of candidates){
   const cik=associations.get(row.symbol);if(!cik||!row.facts)continue;
   const old=shares[cik],age=old?now.valueOf()-Date.parse(old.checkedAt):Infinity;
   if(!old||age>=(old.value.status==="ok"?week:86400000)){
    if(companyRequests<4&&requests<budget){
     companyRequests++;
     try{const payload=await sec("https://data.sec.gov/api/xbrl/companyfacts/CIK"+cik+".json",12_000_000);
      shares[cik]={checkedAt,value:reportedShares(payload,cik,now)};changed=true;
     }catch{break;} // no retry storm on SEC failures
    }
   }
   const current=shares[cik];
   if(current)row.facts.sharesOutstanding={...current.value,status:now.valueOf()-Date.parse(current.checkedAt)>=week&&current.value.status==="ok"?"stale":current.value.status};
  }
  if(changed){
   const retained=Object.fromEntries(Object.entries(shares).sort((a,b)=>b[1].checkedAt.localeCompare(a[1].checkedAt)).slice(0,2000));
   await write(bucket,sharesKey,{checkedAt,value:retained},existing?.etag);
  }
 }catch{/* Missing SEC agent, entitlement, or cached evidence stays unavailable. */}
 const newsKey="facts/news/"+session+".json";
 try{
  const cached=await read<Record<string,ReturnType<typeof sessionNews>>>(bucket,newsKey);
  const values=cached?.value.value??{};
  const missing=candidates.filter(r=>!values[r.symbol]||now.valueOf()-Date.parse(values[r.symbol].asOf??"")>=15*60000);
  const provider=createNewsProvider((...args)=>{if(requests>=budget)throw Error("Budget");requests++;newsRequests++;return fetcher(...args);},()=>env.ALPACA_API_KEY&&env.ALPACA_API_SECRET?{key:env.ALPACA_API_KEY,secret:env.ALPACA_API_SECRET}:null);
  for(let i=0;i<missing.length&&requests<budget;i+=15){
   const batch=missing.slice(i,i+15).filter(r=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(r.symbol));if(!batch.length)continue;
   const evidence=await provider(batch.map(r=>r.symbol),now);
   for(const r of batch)values[r.symbol]=sessionNews(evidence,r.symbol,session,now);
  }
  for(const r of candidates)if(r.facts&&values[r.symbol])r.facts.news=values[r.symbol];
  if(missing.length)await write(bucket,newsKey,{checkedAt,value:Object.fromEntries(Object.entries(values).slice(-300))},cached?.etag);
 }catch{/* Unavailable instead of false zero. */}
 for(const r of candidates)if(r.facts){
  r.facts.sharesOutstanding??=fact(null,"shares","SEC EDGAR companyfacts",checkedAt);
  r.facts.news??={...fact(null,"stories","Alpaca News",checkedAt),links:[]};
 }
 return {requests,secRequests,newsRequests};
}
