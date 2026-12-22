/** Stores the forward paper test in the site's R2 bucket and adds each new trading day. Prices are never shown, only results. */
import {valid,FORWARD_SYMBOLS,type FBar} from "./forward-test";
import {parseBars} from "./chart-intervals";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import {marketSessionOpen} from "../studio/market-session";
export {readState,runStep} from "./paper-journal";

/** Alpaca IEX daily bars, split-adjusted, for the 25 stocks from `start` (a YYYY-MM-DD date). */
export async function fetchDaily(start:string,symbols:string[]=FORWARD_SYMBOLS):Promise<Record<string,FBar[]>>{
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new Error("Alpaca market data is not configured.");
 const out:Record<string,FBar[]>=Object.fromEntries(symbols.map(s=>[s,[]]));
 let pageToken:string|undefined,pages=0;
 do{
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  for(const [k,v] of Object.entries({symbols:symbols.join(","),timeframe:"1Day",start:start+"T00:00:00Z",end:new Date().toISOString(),limit:"10000",feed:"iex",adjustment:"split",sort:"asc"}))url.searchParams.set(k,v);
  if(pageToken)url.searchParams.set("page_token",pageToken);
  const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(20000),cache:"no-store"});
  if(!response.ok)throw new Error("Alpaca daily bars HTTP "+response.status);
  const payload=await response.json() as {bars?:Record<string,unknown>;next_page_token?:unknown};
  if(!payload.bars)throw new Error("Alpaca returned an unexpected bars response.");
  for(const s of symbols)for(const b of parseBars(payload.bars[s]))out[s].push([b.timestamp.slice(0,10),b.open,b.high,b.low,b.close,b.volume]);
  pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
 }while(pageToken&&++pages<6);
 if(pageToken)throw Error("Incomplete daily history.");
 return out;
}

export const ny=(t:Date)=>Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(t).map(p=>[p.type,p.value]));
/** Today's regular-session day so far for each stock, built from 1-minute bars that are at least 15 minutes old. Null when today has no session bars yet. */
export async function fetchIntraday(now=new Date(),symbols:string[]=FORWARD_SYMBOLS):Promise<{date:string;bars:Record<string,FBar>;observations:Record<string,string>;opened:Record<string,string>}|null>{
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new Error("Alpaca market data is not configured.");
 const today=ny(now),date=today.year+"-"+today.month+"-"+today.day,parts:Record<string,{t:string;o:number;h:number;l:number;c:number}[]>={};
 let pageToken:string|undefined,pages=0;
 do{
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  for(const [k,v] of Object.entries({symbols:symbols.join(","),timeframe:"1Min",start:date+"T13:30:00Z",end:new Date(now.getTime()-15*60_000).toISOString(),limit:"10000",feed:"iex",adjustment:"split",sort:"asc"}))url.searchParams.set(k,v);
  if(pageToken)url.searchParams.set("page_token",pageToken);
  const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(15000),cache:"no-store"});
  if(!response.ok)throw new Error("Alpaca intraday bars HTTP "+response.status);
  const payload=await response.json() as {bars?:Record<string,{t:string;o:number;h:number;l:number;c:number}[]>;next_page_token?:unknown};
  for(const [s,list] of Object.entries(payload.bars??{}))(parts[s]??=[]).push(...list);
  pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
 }while(pageToken&&++pages<4);
 if(pageToken)throw Error("Incomplete intraday history.");
 const bars:Record<string,FBar>={},observations:Record<string,string>={},opened:Record<string,string>={};
 for(const s of symbols){
  const reading=openingObservation(parts[s]??[],now);
  if(reading){bars[s]=reading.bar;observations[s]=reading.last;opened[s]=reading.first;}
 }
 return Object.keys(bars).length?{date,bars,observations,opened}:null;
}
type Minute={t:string;o:number;h:number;l:number;c:number;v?:number};
export function openingObservation(rows:Minute[],now:Date){
 const date=ny(now),day=date.year+"-"+date.month+"-"+date.day;
 const list=rows.filter(b=>b.t.slice(0,10)===day&&Date.parse(b.t)+60000<=+now-900000&&marketSessionOpen(new Date(b.t))).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
 if(!list.length||new Set(list.map(b=>Date.parse(b.t))).size!==list.length)return null;
 const start=ny(new Date(list[0].t));
 if(start.hour!=="09"||start.minute!=="30"||list.some(b=>Date.parse(b.t)%60000||!valid([day,b.o,b.h,b.l,b.c])||!(Number(b.v)>0)))return null;
 const bar:FBar=[day,list[0].o,Math.max(...list.map(b=>b.h)),Math.min(...list.map(b=>b.l)),list.at(-1)!.c,list.reduce((n,b)=>n+b.v!,0)];
 return {bar,first:list[0].t,last:list.at(-1)!.t};
}

/** Reuse the delayed IEX batch reader with a cutoff at the end of the first minute. */
export async function fetchOpeningMinute(day:string){
 const open=["13:30","14:30"].map(t=>new Date(day+"T"+t+":00Z")).find(t=>marketSessionOpen(t)&&!marketSessionOpen(new Date(+t-60000)));
 if(!open||+open+960000>Date.now())return [];
 const result=await fetchIntraday(new Date(+open+960000));
 return result?Object.entries(result.bars).map(([symbol,b])=>({symbol,at:result.opened[symbol],feed:"iex" as const,basis:"split" as const,open:b[1],volume:b[5]!})):[];
}
