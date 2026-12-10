import type {SnapshotBucket} from "./store";
import type {Env} from "./snapshot";
import {estimateNextEarnings,type EarningsEstimate} from "../../src/lib/market/earnings-estimate";
import {parseTickers} from "../../src/lib/market/sec-quality";

/** Estimated next earnings dates for the momentum leaders, from each company's SEC filing history.
 * Bounded: a few SEC requests per run, one per second-ish, cached and refreshed weekly. */
const cacheKey="momentum/earnings-v1.json",tickersKey="momentum/sec-tickers-v1.json",day=86400000;
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
export type EarningsCache={version:1;updatedAt:string;bySymbol:Record<string,EarningsEstimate>};

async function readJson<T>(bucket:SnapshotBucket,key:string):Promise<T|null>{
 const head=await bucket.head(key);if(!head||head.size<1||head.size>8*1024*1024)return null;
 const body=await bucket.get(key,{range:{offset:0,length:head.size},onlyIf:{etagMatches:head.etag}});
 return body?.arrayBuffer?JSON.parse(new TextDecoder().decode(await body.arrayBuffer())) as T:null;
}
async function writeJson(bucket:SnapshotBucket,key:string,value:unknown){
 const previous=await bucket.head(key);
 await bucket.put(key,new TextEncoder().encode(JSON.stringify(value)),{customMetadata:{updatedAt:new Date().toISOString()},onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"}});
}
export const readEarnings=(bucket:SnapshotBucket)=>readJson<EarningsCache>(bucket,cacheKey).catch(()=>null);

/** Which symbols to (re)check: missing, a week old, or an estimate that has passed (checked at most daily). */
export function staleSymbols(symbols:readonly string[],cache:EarningsCache|null,now:Date){
 return symbols.filter(s=>{const e=cache?.bySymbol[s];if(!e||e.industry===undefined)return true;const age=now.valueOf()-Date.parse(e.checkedAt);
  return age>=7*day||(!!e.next&&Date.parse(e.next+"T23:59:59Z")<now.valueOf()&&age>=day);});
}

export async function refreshEarnings(env:Env,bucket:SnapshotBucket,symbols:readonly string[],now:Date,fetcher:typeof fetch=fetch,budget=20){
 const agent=env.SEC_USER_AGENT?.trim();if(!agent||!/@/.test(agent)||!symbols.length)return null;
 const headers={"User-Agent":agent,Accept:"application/json"};
 let requests=0;
 const get=async(url:string)=>{if(requests)await sleep(200);requests++;const r=await fetcher(url,{headers,redirect:"manual",signal:AbortSignal.timeout(20000)});if(!r.ok){await r.body?.cancel().catch(()=>{});return null;}return r.json() as Promise<unknown>;};
 let tickers=await readJson<{fetchedAt:string;map:Record<string,number>}>(bucket,tickersKey).catch(()=>null);
 if(!tickers||now.valueOf()-Date.parse(tickers.fetchedAt)>=7*day){
  const map=parseTickers(await get("https://www.sec.gov/files/company_tickers.json"));
  if(Object.keys(map).length>=1000){tickers={fetchedAt:now.toISOString(),map};await writeJson(bucket,tickersKey,tickers);}
 }
 if(!tickers)return {requests,updated:0,pending:symbols.length};
 const cache=await readEarnings(bucket)??{version:1 as const,updatedAt:now.toISOString(),bySymbol:{}};
 const todo=staleSymbols(symbols,cache,now);let updated=0;
 for(const symbol of todo){
  if(requests>=budget)break;
  const cik=tickers.map[symbol];
  if(!cik){cache.bySymbol[symbol]={last:null,next:null,basis:null,checkedAt:now.toISOString(),industry:null};updated++;continue;}
  const subs=await get(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10,"0")}.json`);
  if(subs){cache.bySymbol[symbol]=estimateNextEarnings(subs,now);updated++;}
 }
 if(updated){cache.updatedAt=now.toISOString();await writeJson(bucket,cacheKey,cache);}
 return {requests,updated,pending:Math.max(0,todo.length-updated)};
}
