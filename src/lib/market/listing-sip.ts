import {unstable_cache} from "next/cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {lastCompletedSipSession,previousMarketSessionDate} from "../studio/market-session";
import {normalizeDailyBars} from "../studio/performance";
import type {MarketListing} from "./listing-browser";

type Session=NonNullable<MarketListing["session"]>;
const symbolPattern=/^[A-Z][A-Z0-9.-]{0,14}$/;
const chunkSize=350;
const concurrency=5;

export function readListingSipBars(payload:unknown,symbols:readonly string[],dates:readonly string[]):Record<string,Session> {
 if(!payload||typeof payload!=="object"||dates.length!==5)throw Error("Invalid SIP daily response.");
 const {bars,next_page_token}=payload as {bars?:Record<string,unknown>;next_page_token?:unknown};
 if(!bars||typeof bars!=="object"||Array.isArray(bars)||next_page_token)throw Error("Incomplete SIP daily response.");
 const result:Record<string,Session>={};
 for(const symbol of symbols){
  if(!Object.hasOwn(bars,symbol))continue;
  try{
   const source=normalizeDailyBars(bars[symbol],dates[0],dates[4]);
   const daily=dates.map(date=>source.find(bar=>bar.date===date));
   const last=daily[4],prior=daily[3];
   if(!last)continue;
   const complete=daily.every(bar=>bar!==undefined);
   const baseline=complete?daily.slice(0,4).reduce((sum,bar)=>sum+bar.volume,0)/4:0;
   result[symbol]={date:last.date,close:last.close,volume:last.volume,
    change:prior?(last.close/prior.close-1)*100:null,
    relativeVolume:baseline>0?last.volume/baseline:null,
    sparkline:complete?daily.map(bar=>(bar.close/daily[0].close-1)*100):undefined};
  }catch{ /* One malformed listing does not invalidate the rest of the batch. */ }
 }
 return result;
}

export async function loadListingSipBatch(symbols:string[],dates:string[],fetcher=fetch):Promise<Record<string,Session>> {
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)return {};
 const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
 url.search=new URLSearchParams({symbols:symbols.join(","),feed:"sip",timeframe:"1Day",adjustment:"split",sort:"asc",
  start:dates[0]+"T00:00:00Z",end:dates[4]+"T12:00:00Z",limit:String(symbols.length*7)}).toString();
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret},signal:AbortSignal.timeout(7500),cache:"no-store"},fetcher);
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error("SIP daily bars failed: HTTP "+response.status);}
 const length=Number(response.headers.get("content-length"));
 if(length>1_000_000)throw Error("Oversized SIP daily response.");
 return readListingSipBars(await response.json(),symbols,dates);
}
const cachedBatch=unstable_cache(loadListingSipBatch,["listing-sip-daily-v1"],{revalidate:3600});

export async function getListingSipSessions(symbols:readonly string[],now=new Date()):Promise<Record<string,Session>> {
 const date=lastCompletedSipSession(now);
 if(!date||!process.env.ALPACA_API_KEY||!process.env.ALPACA_API_SECRET)return {};
 const dates=[date];
 while(dates.length<5){
  const previous=previousMarketSessionDate(new Date(dates[0]+"T12:00:00Z"));
  if(!previous)return {};
  dates.unshift(previous);
 }
 const ordered=[...new Set(symbols.filter(symbol=>symbolPattern.test(symbol)))].sort();
 const batches=Array.from({length:Math.ceil(ordered.length/chunkSize)},(_,index)=>ordered.slice(index*chunkSize,(index+1)*chunkSize));
 const result:Record<string,Session>={};
 for(let i=0;i<batches.length;i+=concurrency){
  const readings=await Promise.allSettled(batches.slice(i,i+concurrency).map(batch=>cachedBatch(batch,dates)));
  for(const reading of readings)if(reading.status==="fulfilled")Object.assign(result,reading.value);
  if(readings.some(reading=>reading.status==="rejected"&&/HTTP (401|403|429)/.test(String(reading.reason))))break;
 }
 return result;
}
