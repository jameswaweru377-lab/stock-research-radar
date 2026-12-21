/** Stores the forward paper test in the site's R2 bucket and adds each new trading day. Prices are never shown, only results. */
import {appendBars,launchState,FORWARD_SYMBOLS,type FBar,type ForwardState} from "./forward-test";
import {parseBars} from "./chart-intervals";
import {fetchWithoutRedirect} from "../fetch-without-redirect";
import type {ArchiveBucket} from "../studio/score-archive-r2";

const STATE="forward-test/v1/state.json",DAYS="forward-test/v1/days/";
export async function readState(bucket:ArchiveBucket):Promise<ForwardState|null>{
 const object=await bucket.get(STATE);
 return object?JSON.parse(await object.text()) as ForwardState:null;
}
const put=(bucket:ArchiveBucket,key:string,value:unknown)=>bucket.put(key,JSON.stringify(value),{httpMetadata:{contentType:"application/json"}});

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
  for(const s of symbols)for(const b of parseBars(payload.bars[s]))out[s].push([b.timestamp.slice(0,10),b.open,b.high,b.low,b.close]);
  pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
 }while(pageToken&&++pages<6);
 return out;
}

/** First run starts the test; later runs add the completed days since. Safe to run twice: nothing is added or rewritten. */
export async function runStep(bucket:ArchiveBucket,fetchBars:(start:string)=>Promise<Record<string,FBar[]>>,now=new Date()){
 const today=now.toISOString().slice(0,10),state=await readState(bucket);
 if(!state){
  const from=new Date(now.getTime()-420*86_400_000).toISOString().slice(0,10);
  const raw=await fetchBars(from);
  for(const s of FORWARD_SYMBOLS)raw[s]=raw[s].filter(b=>b[0]<today);
  const fresh=launchState(raw,now);
  await put(bucket,STATE,fresh);
  return {status:"launched" as const,startDate:fresh.startDate};
 }
 const oldest=FORWARD_SYMBOLS.map(s=>state.bars[s].at(-1)![0]).sort()[0],before=JSON.stringify([state.paused,state.basis]);
 const added=appendBars(state,await fetchBars(oldest),today);
 const byDay=new Map<string,Record<string,FBar>>();
 for(const [s,list] of Object.entries(added))for(const b of list)byDay.set(b[0],{...byDay.get(b[0]),[s]:b});
 // One write-once file per day is the audit trail; the state file can always be rebuilt from the launch file plus these.
 // A stock whose bar arrives after its day was filed gets a separate dated file, so the trail stays complete.
 for(const [day,bars] of byDay)await put(bucket,DAYS+day+(await bucket.head(DAYS+day+".json")?".late-"+today:"")+".json",bars);
 if(byDay.size||before!==JSON.stringify([state.paused,state.basis]))await put(bucket,STATE,state);
 return {status:byDay.size?"updated" as const:"unchanged" as const,days:[...byDay.keys()].sort()};
}

export const ny=(t:Date)=>Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(t).map(p=>[p.type,p.value]));
/** Today's regular-session day so far for each stock, built from 1-minute bars that are at least 15 minutes old. Null when today has no session bars yet. */
export async function fetchIntraday(now=new Date(),symbols:string[]=FORWARD_SYMBOLS):Promise<{date:string;bars:Record<string,FBar>}|null>{
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw new Error("Alpaca market data is not configured.");
 const today=ny(now),date=today.year+"-"+today.month+"-"+today.day,parts:Record<string,{t:string;o:number;h:number;l:number;c:number}[]>={};
 let pageToken:string|undefined,pages=0;
 do{
  const url=new URL("https://data.alpaca.markets/v2/stocks/bars");
  for(const [k,v] of Object.entries({symbols:symbols.join(","),timeframe:"1Min",start:new Date(now.getTime()-8*3_600_000).toISOString(),end:new Date(now.getTime()-15*60_000).toISOString(),limit:"10000",feed:"iex",adjustment:"split",sort:"asc"}))url.searchParams.set(k,v);
  if(pageToken)url.searchParams.set("page_token",pageToken);
  const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(15000),cache:"no-store"});
  if(!response.ok)throw new Error("Alpaca intraday bars HTTP "+response.status);
  const payload=await response.json() as {bars?:Record<string,{t:string;o:number;h:number;l:number;c:number}[]>;next_page_token?:unknown};
  for(const [s,list] of Object.entries(payload.bars??{}))(parts[s]??=[]).push(...list);
  pageToken=typeof payload.next_page_token==="string"&&payload.next_page_token?payload.next_page_token:undefined;
 }while(pageToken&&++pages<4);
 const bars:Record<string,FBar>={};
 for(const s of symbols){
  const today15=(parts[s]??[]).filter(b=>{const p=ny(new Date(b.t)),m=Number(p.hour)*60+Number(p.minute);return p.year+"-"+p.month+"-"+p.day===date&&m>=570&&m<960;});
  if(today15.length)bars[s]=[date,today15[0].o,Math.max(...today15.map(b=>b.h)),Math.min(...today15.map(b=>b.l)),today15.at(-1)!.c];
 }
 return Object.keys(bars).length?{date,bars}:null;
}
