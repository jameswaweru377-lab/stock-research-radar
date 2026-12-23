/** Resumable daily anchor scan for the entire priced listings catalog. It runs off
 * the request path: selecting a filter never fans out to Alpaca. */
import {createHash} from "node:crypto";
import {fetchWithoutRedirect} from "../../src/lib/fetch-without-redirect";
import {normalizeDailyBars} from "../../src/lib/studio/daily-bars";
import {lastCompletedSipSession} from "../../src/lib/studio/market-session";
import {priceTrendReturns,screenerTrendKeys,trendAnchors,type ScreenerTrendKey} from "../../src/lib/studio/market-table-metrics";
import {boundedText,type Env} from "./snapshot";
import {readHead,readRegularCatalog,type SnapshotBucket} from "./store";
import {readTrendCache,saveTrendCache,trendCacheKey,type TrendCache} from "./screener-trend-cache";

const waitDefault=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const maxBatch=400, batchesPerRun=8;
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
type Candidate={symbol:string;close:number};

async function anchorCloses(env:Env,symbols:readonly string[],date:string,session:string,fetcher:typeof fetch,wait:typeof waitDefault){
 const requested=[...new Set([...symbols,"SPY"])];
 const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
 url.search=new URLSearchParams({symbols:requested.join(","),timeframe:"1Day",feed:"sip",adjustment:"split",
  asof:session,sort:"asc",limit:"10000",start:date+"T00:00:00Z",end:date+"T23:59:59Z"}).toString();
 await wait(1500); // No retries or user-request fanout; at most 40 requests/minute in this job.
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":env.ALPACA_API_KEY!,"APCA-API-SECRET-KEY":env.ALPACA_API_SECRET!},
  signal:AbortSignal.timeout(15000)},fetcher);
 const payload=JSON.parse(await boundedText(response,1_000_000));
 const bars=payload?.bars;
 if(!bars||typeof bars!=="object"||Array.isArray(bars)||payload.next_page_token||Object.keys(bars).some(symbol=>!requested.includes(symbol)))throw Error("Incomplete screener anchor batch");
 const closes=new Map<string,number>();
 for(const symbol of requested){
  try{const list=normalizeDailyBars(Object.hasOwn(bars,symbol)?bars[symbol]:[],date,date);if(list.length===1&&list[0].date===date)closes.set(symbol,list[0].close);}catch{/* Missing or invalid symbol observation stays unavailable. */}
 }
 if(!closes.has("SPY"))throw Error("Screener anchor lacks exact SPY session");
 return closes;
}
export async function fetchTrendBatch(env:Env,batch:Candidate[],session:string,anchors:Record<ScreenerTrendKey,string>,fetcher:typeof fetch=fetch,wait=waitDefault){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET||!batch.length||batch.length>maxBatch||batch.some(row=>!symbolPattern.test(row.symbol)))throw Error("Invalid screener trend batch");
 const symbols=batch.map(row=>row.symbol),observations=new Map<string,Map<string,number>>();
 for(const date of new Set([session,...Object.values(anchors)]))observations.set(date,await anchorCloses(env,symbols,date,session,fetcher,wait));
 const out:TrendCache["bySymbol"]=Object.create(null);
 const latest=observations.get(session)!;
 for(const row of batch){
  const starting=Object.fromEntries(screenerTrendKeys.map(key=>[key,observations.get(anchors[key])?.get(row.symbol)??null]));
  const returns=priceTrendReturns(row.close,latest.get(row.symbol)??null,starting);
  if(returns&&screenerTrendKeys.some(key=>returns[key]!==null))out[row.symbol]={close:row.close,returns};
 }
 return out;
}

export async function buildScreenerTrends(env:Env,bucket:SnapshotBucket,now:Date,fetcher:typeof fetch=fetch,wait=waitDefault){
 const session=lastCompletedSipSession(now);
 if(!session||!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)return null;
 const [head,prior]=await Promise.all([readHead(bucket),bucket.head(trendCacheKey)]);
 if(head?.customMetadata?.session!==session||prior?.customMetadata?.session===session&&prior.customMetadata.complete==="1")return null;
 const catalog=await readRegularCatalog(bucket),anchors=trendAnchors(session);
 if(!catalog||catalog.session!==session||!anchors)return null;
 const candidates=catalog.rows.flatMap(row=>{
  const close=row.screen.latestClose;
  return symbolPattern.test(row.symbol)&&row.session?.date===session&&typeof close==="number"&&Number.isFinite(close)&&close>0?[{symbol:row.symbol,close}]:[];
 }).sort((a,b)=>a.symbol.localeCompare(b.symbol));
 if(!candidates.length||candidates.length>25000)return null;
 const fingerprint=createHash("sha256").update(JSON.stringify(candidates)).digest("hex");
 const cached=await readTrendCache(bucket,prior).catch(()=>null);
 const file:TrendCache=cached?.session===session&&cached.fingerprint===fingerprint&&cached.total===candidates.length?cached:
  {version:1,session,source:"Alpaca SIP daily",adjustmentMethod:"split",retrievedAt:now.toISOString(),anchors,fingerprint,total:candidates.length,processed:0,bySymbol:Object.create(null)};
 const start=file.processed;
 let error:unknown=null;
 for(let i=0;i<batchesPerRun&&file.processed<file.total;i++){
  const batch=candidates.slice(file.processed,file.processed+maxBatch);
  try{Object.assign(file.bySymbol,await fetchTrendBatch(env,batch,session,anchors,fetcher,wait));file.processed+=batch.length;}
  catch(e){error=e;break;} // Resume at the first failed batch on the next scheduled run.
 }
 if(file.processed>start){
  file.retrievedAt=now.toISOString();
  if(!(await saveTrendCache(bucket,file,prior)))throw Error("Screener trend cache changed while building");
 }
 if(error)throw error;
 return {session,processed:file.processed,total:file.total,covered:Object.keys(file.bySymbol).length};
}
