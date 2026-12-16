import {averageDailyVolume,relativeVolume} from "../../src/lib/facts";
import {enrichSavedRows} from "./enrich";
import {readFundamentals} from "./fundamentals";
import {screenFundamentals} from "../../src/lib/market/sec-fundamentals";
import {heldBack} from "../../src/lib/market/sec-data-check";
import {parseExchangeDirectory} from "../../src/lib/market/exchange-directory";
import {normalizeDailyBars} from "../../src/lib/studio/daily-bars";
import {lastCompletedSipSession,previousMarketSessionDate} from "../../src/lib/studio/market-session";
import {dailyMarketMetrics} from "../../src/lib/studio/market-table-metrics";
import {researchProfiles} from "../../src/lib/data/seed";
import {normalizeSecCatalog,SEC_DISCOVERY_URL} from "../../src/lib/sec/discovery-catalog-data";
import {createSharedSecLimiter,sharedSecLimiterConfigured} from "../../src/lib/sec/shared-limiter";
import {assertSecUserAgent} from "../../src/lib/sec/client";
import {validateIssuerScreenRecord,type IssuerScreenRecord} from "../../src/lib/studio/market-wide-research";
import {discoveredSector} from "../../src/lib/studio/discovered-sector";
import {fetchWithoutRedirect} from "../../src/lib/fetch-without-redirect";
import type {MarketListing} from "../../src/lib/market/listing-browser";
import type {SnapshotMeta,SnapshotRow} from "../../src/lib/market/listing-snapshot";
import type {SecListingAssociation} from "../../src/lib/sec/discovery-catalog-data";
export type Env=Record<string,string|undefined>;
const sleep=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const shift=(date:string,days:number)=>new Date(Date.parse(date+"T00:00:00Z")+days*86400000).toISOString().slice(0,10);
const maxRows=25000;
export async function boundedText(response:Response,limit:number){
 if(!response.ok||!response.body||Number(response.headers.get("content-length"))>limit){await response.body?.cancel();throw Error("Upstream HTTP "+response.status+" or size limit");}
 const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,text="";
 try{for(;;){const item=await reader.read();if(item.done)return text+decoder.decode();bytes+=item.value.byteLength;if(bytes>limit){await reader.cancel();throw Error("Upstream size limit");}text+=decoder.decode(item.value,{stream:true});}}
 finally{reader.releaseLock();}
}
export const secAssociationsEnabled=(env:Env)=>env.RADAR_SEC_ASSOCIATIONS_ENABLED==="true"&&!!env.SEC_USER_AGENT?.trim()&&sharedSecLimiterConfigured(env);
export async function loadSecAssociations(env:Env,fetcher:typeof fetch,now:Date):Promise<SecListingAssociation[]>{
 if(!secAssociationsEnabled(env))return [];
 const agent=assertSecUserAgent(env.SEC_USER_AGENT);
 await createSharedSecLimiter(env,(url,init)=>fetchWithoutRedirect(url,init,fetcher))();
 const response=await fetchWithoutRedirect(SEC_DISCOVERY_URL,{headers:{"User-Agent":agent,Accept:"application/json"},signal:AbortSignal.timeout(10000)},fetcher);
 return normalizeSecCatalog(JSON.parse(await boundedText(response,2*1024*1024)),now.toISOString()).records;
}
async function metadata(env:Env,fetcher:typeof fetch,now:Date){
 const catalog=await loadSecAssociations(env,fetcher,now);const financial=new Map<string,IssuerScreenRecord>();let financialAvailable=false;
 const base=env.SUPABASE_URL?.replace(/\/$/,""),key=env.SUPABASE_PUBLISHABLE_KEY,token=env.RADAR_STUDIO_REPORT_TOKEN;
 if(secAssociationsEnabled(env)&&env.RADAR_STUDIO_REPORT_ENABLED==="true"&&base&&/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base)&&key&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)&&token&&/^[a-f0-9]{64}$/.test(token)){
  const r=await fetchWithoutRedirect(base+"/rest/v1/rpc/radar_studio_issuer_screen_read",{method:"POST",headers:{apikey:key,"Content-Type":"application/json"},body:JSON.stringify({p_token:token}),signal:AbortSignal.timeout(10000)},fetcher);
  const values=JSON.parse(await boundedText(r,8*1024*1024));if(!Array.isArray(values)||values.length>30000)throw Error("Invalid issuer screen");
  for(const value of values){const row=validateIssuerScreenRecord(value,now);if(!row||financial.has(row.cik))throw Error("Invalid issuer record");financial.set(row.cik,row);}
  financialAvailable=true;
 }
 return {catalog,financial,financialAvailable};
}
export async function buildSnapshot(env:Env,now=new Date(),fetcher:typeof fetch=fetch,wait=sleep,bucket?:import("./store").SnapshotBucket){
 if(!env.ALPACA_API_KEY||!env.ALPACA_API_SECRET)throw Error("Alpaca credentials not configured");
 const session=lastCompletedSipSession(now);if(!session)throw Error("Unsupported exchange calendar");
 const dates=[session];while(dates.length<5){const p=previousMarketSessionDate(new Date(dates[0]+"T12:00:00Z"));if(!p)throw Error("Missing calendar");dates.unshift(p);}
 const start=shift(session,-40); // <= 30 daily observations, enough for existing history screens.
 const dir="https://www.nasdaqtrader.com/dynamic/SymDir/";
 const file=async(name:string)=>boundedText(await fetchWithoutRedirect(dir+name,{signal:AbortSignal.timeout(10000)},fetcher),2_000_000);
 const directory=parseExchangeDirectory(await file("nasdaqlisted.txt"),await file("otherlisted.txt"));
 if(directory.length>maxRows)throw Error("Directory exceeds safe size");
 const {catalog,financial,financialAvailable}=await metadata(env,fetcher,now);
 const fundamentals=bucket?await readFundamentals(bucket).catch(()=>null):null;
 const associations=new Map(catalog.map(r=>[r.symbol,r]));const sectors=new Map(researchProfiles.map(r=>[r.symbol,r.sector]));
 const directoryMap=new Map(directory.map(r=>[r.symbol,r]));
 if(directoryMap.size>maxRows)throw Error("Combined directory exceeds safe size");
 const rows:SnapshotRow[]=[];let requests=0,covered=0,benchmarkReturn:number|null=null,benchmarkKey:string|null=null;
 const nowIso=now.toISOString();
 const makeRow=(listing:MarketListing,sessionData?:MarketListing["session"],metrics?:SnapshotRow["screen"]["metrics"]):SnapshotRow=>{
  const assoc=associations.get(listing.symbol);const issuer=assoc?financial.get(assoc.cik):undefined;
  const sector=listing.etf?"ETF":sectors.get(listing.symbol)??discoveredSector(issuer?.sic??"")??undefined;
  const facts=fundamentals&&!listing.etf&&!heldBack(fundamentals.checks?.[listing.symbol])?screenFundamentals(fundamentals.byTicker[listing.symbol],fundamentals.fiscalYear,sessionData?.close??null,fundamentals.quarter??null,listing.name):undefined;
  const cap=facts?.marketCap;
  return {...listing,sector,...(cap!=null&&Number.isFinite(cap)&&cap>0?{marketCap:cap,marketCapAsOf:fundamentals?.fiscalYear}:{}),session:sessionData,screen:{symbol:listing.symbol,name:listing.name,exchange:listing.exchange,cik:assoc?.cik??"",status:sessionData?.change!=null?"ok":"unavailable",latestClose:sessionData?.close??null,retrievedAt:sessionData?nowIso:null,returnPercent:sessionData?.change??null,relativePercentPoints:sessionData?.change!=null&&benchmarkReturn!==null?sessionData.change-benchmarkReturn:null,reason:sessionData?null:"No completed-session SIP observation",metrics,financial:issuer?.status==="verified"||issuer?.status==="incomplete"?issuer:undefined}};
 };
 const eligible=[...directoryMap.values()].filter(r=>/^[A-Z][A-Z0-9.-]{0,14}$/.test(r.symbol));
 const batchSize=250;
 for(let i=0;i<eligible.length;i+=batchSize){
  if(i)await wait(1000); // sequential, at most 60 requests/min; no retry storm
  const batch=eligible.slice(i,i+batchSize),symbols=[...new Set([...batch.map(r=>r.symbol),"SPY"])];
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");url.search=new URLSearchParams({symbols:symbols.join(","),feed:"sip",timeframe:"1Day",adjustment:"split",sort:"asc",start:start+"T00:00:00Z",end:session+"T12:00:00Z",limit:"10000"}).toString();
  requests++;const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":env.ALPACA_API_KEY,"APCA-API-SECRET-KEY":env.ALPACA_API_SECRET},signal:AbortSignal.timeout(15000)},fetcher);
  const payload=JSON.parse(await boundedText(response,2_500_000));if(!payload?.bars||typeof payload.bars!=="object"||Array.isArray(payload.bars)||payload.next_page_token)throw Error("Incomplete SIP batch");
  const reference=normalizeDailyBars(payload.bars.SPY,start,session);const last=reference.at(-1),prior=reference.at(-2);
  if(last?.date!==session||prior?.date!==dates[3])throw Error("SPY reference missing completed session");
  const key=JSON.stringify(reference.map(r=>[r.date,r.close]));if(benchmarkKey!==null&&benchmarkKey!==key)throw Error("SPY reference disagrees across batches");benchmarkKey=key;benchmarkReturn=(last.close/prior.close-1)*100;
  const anchor=(days:number)=>reference.findLast(r=>r.date<=shift(session,-days)&&r.date>=shift(session,-days-4))?.date;
  for(const listing of batch){
   let bars;try{bars=normalizeDailyBars(Object.hasOwn(payload.bars,listing.symbol)?payload.bars[listing.symbol]:[],start,session);}catch{rows.push(makeRow(listing));continue;}
   const latest=bars.at(-1);if(latest?.date!==session){rows.push(makeRow(listing));continue;}
   const five=dates.map(date=>bars.find(b=>b.date===date)),previous=five[3],complete=five.every(x=>x!==undefined),baseline=complete?five.slice(0,4).reduce((sum,b)=>sum+b!.volume,0)/4:0;
   const normalDays=reference.slice(-20).map(r=>bars.find(b=>b.date===r.date)?.volume);
   const sessionData={gap:previous?(latest.open/previous.close-1)*100:null,averageDailyVolume:normalDays.length===20&&normalDays.every(v=>v!=null)?averageDailyVolume(normalDays as number[]):null,date:session,close:latest.close,volume:latest.volume,change:previous?(latest.close/previous.close-1)*100:null,relativeVolume:relativeVolume(latest.volume,baseline),sparkline:complete?five.map(b=>(b!.close/five[0]!.close-1)*100):undefined,closes:complete?five.map(b=>b!.close):undefined};
   covered++;const metrics=dailyMarketMetrics(bars,reference,nowIso,anchor(7),anchor(31),session);
   rows.push(makeRow(listing,sessionData,metrics));
  }
 }
 for(const listing of directoryMap.values())if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(listing.symbol))rows.push(makeRow(listing));
 if(!covered||covered<eligible.length*0.4)throw Error("SIP snapshot coverage below 40%");
 rows.sort((a,b)=>(b.session?.volume??-1)-(a.session?.volume??-1)||a.symbol.localeCompare(b.symbol));
 const meta:SnapshotMeta={version:1,session,generatedAt:nowIso,total:rows.length,covered,requests,source:catalog.length?"Nasdaq Trader / SEC associations / Alpaca SIP split-adjusted daily":"Nasdaq Trader / Alpaca SIP split-adjusted daily",benchmarkReturn,financialAvailable,exchanges:[...new Set(rows.map(r=>r.exchange))].sort()};
 const enrichment=await enrichSavedRows(rows,{source:meta.source,asOf:session,session,env,bucket,now,fetcher,wait,budget:13});
 meta.marketContext=enrichment.marketContext;meta.requests+=enrichment.requests;
 return {meta,rows};
}
