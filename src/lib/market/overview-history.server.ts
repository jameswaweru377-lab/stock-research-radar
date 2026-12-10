import {unstable_cache} from "next/cache";
import {memoryCache} from "./memory-cache";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {parseBars,type ChartBar} from "./chart-intervals";
import {lastCompletedSipSession,marketSessionDate,marketSessionOpen} from "../studio/market-session";

export type OverviewHistoryKind="daily"|"intraday";
export const historyStart="2016-01-01";
const maxBars=4000,maxBytes=1_000_000;
const day=/^\d{4}-\d{2}-\d{2}$/;
const validDay=(v:string)=>day.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function validOverviewSession(session:string,now=new Date()){
 const latest=lastCompletedSipSession(now);
 return validDay(session)&&session>=historyStart&&latest!==null&&session<=latest;
}
async function boundedJson(response:Response){
 if(!response.body||Number(response.headers.get("content-length"))>maxBytes){await response.body?.cancel();throw Error("Oversized history response.");}
 const reader=response.body.getReader(),decoder=new TextDecoder();let size=0,out="";
 try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw Error("Oversized history response.");}out+=decoder.decode(item.value,{stream:true});}out+=decoder.decode();return JSON.parse(out);}
 finally{reader.releaseLock();}
}
export async function loadOverviewHistory(symbol:string,kind:OverviewHistoryKind,session:string,fetcher:typeof fetch=fetch,now=new Date()){
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!validOverviewSession(session,now))throw Error("Invalid history request.");
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market feed not configured.");
 for(const feed of kind==="daily"?["sip"]:["sip","iex"]){
  const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
  const limit=kind==="daily"?maxBars:1000;
  // Intraday asks only for the regular-session hours (13:00–21:30 UTC covers 9:30–16:00 ET in summer and
  // winter). Since the 23/5 overnight session, a whole UTC day has more than 1,000 minute bars, which
  // hit the page limit and made every 1D overview chart "unavailable".
  const end=kind==="daily"?session+"T12:00:00Z":new Date(Math.min(Date.parse(session+"T21:30:00Z"),now.valueOf()-(feed==="sip"?900000:0))).toISOString();
  url.search=new URLSearchParams({feed,timeframe:kind==="daily"?"1Day":"1Min",adjustment:"split",sort:"asc",limit:String(limit),start:kind==="daily"?historyStart+"T00:00:00Z":session+"T13:00:00Z",end}).toString();
  const res=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret},signal:AbortSignal.timeout(7500),cache:"no-store"},fetcher);
  if(!res.ok){await res.body?.cancel().catch(()=>{});if(feed==="sip"&&kind==="intraday"&&[403,404,422].includes(res.status))continue;throw Error("Provider history HTTP "+res.status);}
  const payload=await boundedJson(res);
  if(!Array.isArray(payload?.bars)||payload.bars.length>limit||payload.next_page_token)throw Error("Incomplete or oversized price history.");
  let bars:ChartBar[]=parseBars(payload.bars);
  if(bars.length!==payload.bars.length)throw Error("Invalid history bars.");
  if(kind==="daily"){
   // Treat daily bars as exchange-session dates (not UTC clock times, which shift with DST).
   bars=bars.flatMap(b=>{const date=marketSessionDate(new Date(b.timestamp));return date&&date>=historyStart&&date<=session?[{...b,timestamp:date+"T00:00:00Z"}]:[];});
  }else bars=bars.filter(b=>marketSessionDate(new Date(b.timestamp))===session&&marketSessionOpen(new Date(b.timestamp)));
  if(new Set(bars.map(b=>b.timestamp)).size!==bars.length)throw Error("Duplicate chart bars.");
  if(!bars.length)continue;
  if(kind==="daily"&&bars.at(-1)!.timestamp.slice(0,10)!==session)throw Error("Latest completed session is missing from daily history.");
  return {status:"ok" as const,symbol,kind,session,bars,source:feed==="sip"?"Alpaca SIP · completed split-adjusted "+(kind==="daily"?"daily":"intraday")+" bars":"Alpaca IEX · completed regular-session minute bars",feed,firstDate:bars[0].timestamp.slice(0,10),lastDate:bars.at(-1)!.timestamp.slice(0,10)};
 }
 throw Error("No verified "+kind+" price history.");
}
// Completed sessions do not need the two-second full-chart polling cache.
export const getOverviewHistory=memoryCache(unstable_cache((symbol:string,kind:OverviewHistoryKind,session:string)=>loadOverviewHistory(symbol,kind,session),["symbol-overview-history-v2"],{revalidate:21600}),21600);
