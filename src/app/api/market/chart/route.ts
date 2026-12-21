import {marketReadOriginAllowed,uniqueRequestCookie} from "@/lib/market/request-guards";
import {marketApiFailure} from "../../../../lib/market/api-error";

import { unstable_cache } from "next/cache";
import { AlpacaRateLimitError, fetchAlpacaMarketData } from "../../../../lib/market/alpaca-http";
import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { aggregateTrades, rangeTradeBars, parseBars, twoDayBars, validInterval, type ChartTrade, type ChartBar } from "../../../../lib/market/chart-intervals";
import { marketSessionOpen, marketSessionState, marketSessionTradingDate, previousMarketSessionDate, lastCompletedSipSession } from "../../../../lib/studio/market-session";
import {stockBarDate,stockBarSession} from "../../../../lib/market/stock-chart-session";
import {memoryCache} from "../../../../lib/market/memory-cache";
import {delayedBarBoundary,reconcileStockBars,stockBarMilliseconds,verifiedStockBars} from "../../../../lib/market/stock-chart-feed";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status=503)=>Response.json({status:"unavailable",reason,bars:[]},{status,headers});
// Single-symbol provider reads. The historical leg is cached on the delayed
// boundary, not the live poll cadence. No market-wide scan or paid SIP request.
async function providerBars(symbol:string,timeframe:string,adjustment:string,feed:string,start:string,end:string,limit=2000){
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market feed not configured.");
 const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/bars");
 url.search=new URLSearchParams({feed,start,end,limit:String(limit),sort:"desc",timeframe,adjustment}).toString();
 const response=await fetchAlpacaMarketData(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(7500),cache:"no-store"},key);
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error("Provider chart data unavailable for the "+feed+" feed (HTTP "+response.status+").");}
 if(Number(response.headers.get("content-length"))>1_000_000){await response.body?.cancel();throw Error("Oversized chart response.");}
 const data=await response.json();
 return {bars:verifiedStockBars(parseBars(data.bars)).slice(-limit),bounded:Boolean(data.next_page_token)};
}
const cachedSip=memoryCache(unstable_cache((symbol:string,timeframe:string,adjustment:string,start:string,end:string)=>providerBars(symbol,timeframe,adjustment,"sip",start,end),["stock-chart-delayed-consolidated-v1"],{revalidate:60}),60);
async function readConsolidated(symbol:string,interval:string,range:string,adjustment:string,timeframe:string,days:number,now:Date){
 const state=marketSessionState(now),open=marketSessionOpen(now),sessionDate=state==="closed"?lastCompletedSipSession(now):marketSessionTradingDate(now)??previousMarketSessionDate(now);
 const step=stockBarMilliseconds(interval),boundary=delayedBarBoundary(now.valueOf(),interval);
 const completed=lastCompletedSipSession(now);
 const end=step?new Date(boundary-1).toISOString():completed?completed+"T12:00:00Z":new Date(now.valueOf()-900_000).toISOString();
 // Stable day-based start helps the shared historical cache across tabs.
 const start=new Date(Date.parse(end.slice(0,10)+"T00:00:00Z")-days*86400000).toISOString();
 let sip:{bars:ChartBar[];bounded:boolean};
 try{sip=await cachedSip(symbol,timeframe,adjustment,start,end);}
 catch(error){if(state!=="overnight"||error instanceof Error&&error.message==="Upstream redirects are not accepted.")throw error;sip={bars:[],bounded:false};}
 let live:{bars:ChartBar[];bounded:boolean}={bars:[],bounded:false},liveUnavailable=false;
 if(step&&open){
  try{live=await providerBars(symbol,timeframe,adjustment,"iex",new Date(boundary).toISOString(),now.toISOString(),1000);}
  catch(error){if(error instanceof Error&&error.message==="Upstream redirects are not accepted.")throw error;liveUnavailable=true;}
 }
 let bars=step?reconcileStockBars(sip.bars,live.bars,boundary,now.valueOf(),open):sip.bars;
 if(step)bars=bars.filter(b=>["regular","pre-market","after-hours"].includes(stockBarSession(b.timestamp)));
 // Keep SIP pre-/after-hours during the closed window and the overnight session.
 if(step&&range==="1d")bars=bars.filter(b=>stockBarDate(b.timestamp)===sessionDate||(state==="overnight"&&stockBarDate(b.timestamp)===completed));
 let night=false,onlyNight=false;
 if(step&&state==="overnight"){
  try{
   const boats=await providerBars(symbol,timeframe,adjustment,"boats",new Date(now.valueOf()-86400000).toISOString(),new Date(boundary-1).toISOString(),1000);
   const overnight=boats.bars.filter(b=>stockBarSession(b.timestamp)==="overnight"&&marketSessionTradingDate(new Date(b.timestamp))===sessionDate);
   if(overnight.length){onlyNight=bars.length===0;bars=[...bars,...overnight].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));night=true;}
  }catch(error){if(error instanceof Error&&error.message==="Upstream redirects are not accepted.")throw error;}
 }
 if(interval==="2d")bars=twoDayBars(bars);
 if(!bars.length)throw Error("No verified consolidated chart candles available.");
 const hybrid=step!==null&&open;
 return {status:"ok",bars:bars.slice(-1000),sessionDate,sessionState:state,feed:hybrid?"sip+iex":night?(onlyNight?"boats":"sip+boats"):"sip",source:hybrid?"Alpaca SIP history · IEX live":night?(onlyNight?"Alpaca BOATS overnight · 15-minute delay":"Alpaca SIP history · delayed BOATS overnight"):"Alpaca consolidated SIP",delay:hybrid?(liveUnavailable?"SIP delayed · IEX live unavailable":"SIP ≥15 min delayed · IEX live recent bars"):onlyNight?"15-minute delayed historical data":"Consolidated SIP · completed delayed bars",adjustment:adjustment==="split"?"split-adjusted provider bars":"raw provider bars",bounded:sip.bounded||live.bounded,asOf:now.toISOString(),retrievedAt:now.toISOString(),latestBarAt:bars.at(-1)?.timestamp??null,sessionOpen:open,liveBoundary:step?boundary:undefined};
}
async function read(symbol:string,interval:string,range:string,adjustment:string,requestedFeed:string){
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market feed not configured.");
 const now=new Date(),fast=interval.endsWith("T")||interval.endsWith("s")||interval.endsWith("R");
 const timeframe=interval==="1w"?"1Week":interval==="1mo"?"1Month":interval.endsWith("m")?interval.slice(0,-1)+"Min":interval.endsWith("h")?interval.slice(0,-1)+"Hour":"1Day";
 const days=fast?4:interval==="1mo"?365*30:interval==="1w"?365*5:interval.endsWith("d")?365*5:interval.endsWith("h")?200:interval==="30m"?45:7;
 // Explicit delayed_sip remains unchanged for its existing consumers.
 if(!fast&&requestedFeed==="auto")return readConsolidated(symbol,interval,range,adjustment,timeframe,days,now);
 const state=marketSessionState(now),today=marketSessionTradingDate(now);
 const sessionDate=today??previousMarketSessionDate(now);
 const feeds=requestedFeed==="delayed_sip"?["delayed_sip"]:["overnight"].includes(state)?["boats","delayed_sip","iex"]:
  state==="pre-market"||state==="after-hours"||state==="closed"?["delayed_sip","iex"]:["iex","delayed_sip"];
 let lastError:Error|null=null;
 for(const feed of feeds){
  try{
   const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/"+(fast?"trades":"bars"));
   const endTime=feed==="boats"||feed==="delayed_sip"?new Date(now.valueOf()-15*60_000):now;
   const params={feed,start:new Date(now.valueOf()-days*86400000).toISOString(),end:endTime.toISOString(),limit:fast?"10000":"2000",sort:"desc",...(!fast?{timeframe,adjustment}:{})};
   for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
   const response=await fetchAlpacaMarketData(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(10000),cache:"no-store"},key);
   if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error("Provider chart data unavailable for the "+feed+" feed.");}
   const payload=await response.json();
   const inSession=(t:string)=>{
    if(!sessionDate)return false;
    const instant=new Date(t),observed=marketSessionState(instant);
    return marketSessionTradingDate(instant)===sessionDate&&observed!=="closed";
   };
   const trades=(Array.isArray(payload.trades)?payload.trades as ChartTrade[]:[]).filter(t=>range!=="1d"||inSession(t.t)).sort((a,b)=>a.t.localeCompare(b.t));
   let bars=interval.endsWith("R")?rangeTradeBars(trades,interval):fast?aggregateTrades(trades,interval):parseBars(payload.bars);
   if(interval==="2d")bars=twoDayBars(bars);
   if(range==="1d"&&!fast&&!interval.endsWith("d"))bars=bars.filter(b=>inSession(b.timestamp));
   if (!bars.length) { lastError = Error("No chart candles available from "+feed+"."); continue; }
   return {status:"ok",bars:bars.slice(requestedFeed==="delayed_sip"&&interval==="1d"?-1400:-1000),...(fast?{trades}:{}),sessionDate,sessionState:state,feed,
    source:feed==="iex"?"Alpaca IEX":feed==="delayed_sip"?"Alpaca consolidated SIP · up to 15-minute delay":"Alpaca BOATS overnight · 15-minute delayed history",
    delay:feed==="iex"?"IEX venue feed":feed==="delayed_sip"?"up to 15 minutes":"15-minute delayed historical data",
    adjustment:fast?"raw trades":adjustment==="split"?"split-adjusted provider bars":"raw provider bars",bounded:Boolean(payload.next_page_token),asOf:now.toISOString(),retrievedAt:now.toISOString(),latestBarAt:bars.at(-1)?.timestamp??null,sessionOpen:marketSessionOpen(now)};
  }catch(error){
   if(error instanceof AlpacaRateLimitError||error instanceof Error&&error.message==="Upstream redirects are not accepted.")throw error;
   lastError=error instanceof Error?error:new Error("Provider chart data unavailable.");
  }
 }
 throw lastError??new Error("Provider chart data unavailable.");
}
const cached=unstable_cache(read,["owner-chart-v5"],{revalidate:2});
// OpenNext's default data cache is a no-op. Keep the intended two-second cache
// for completed candle results, with a small cap. Do not retain 10,000-trade reads.
type CandleRequest={symbol:string;interval:string;range:string;adjustment:string;feed:string;session:string};
const cachedCandles=memoryCache(unstable_cache((request:CandleRequest)=>
 read(request.symbol,request.interval,request.range,request.adjustment,request.feed),
 ["owner-chart-candles-v1"],{revalidate:2}),2,8);
export async function GET(request:Request){
 const url=new URL(request.url);
 if(!privateEnabled()||!marketReadOriginAllowed(request,url))return unavailable("Chart access is not authorized.",403);
 const token=uniqueRequestCookie(request,accessCookie);
 try{
 if(!token||!await ownerFor(token))return unavailable("Sign in to view the private chart.",401);
 const symbol=url.searchParams.get("symbol")??"",interval=url.searchParams.get("interval")??"1m",range=url.searchParams.get("range")??"recent",adjustment=url.searchParams.get("adjustment")??"split",requestedFeed=url.searchParams.get("feed")??"auto";
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!validInterval(interval)||!["recent","1d"].includes(range)||!["raw","split"].includes(adjustment)||!["auto","delayed_sip"].includes(requestedFeed))return unavailable("Invalid symbol or interval.",400);
 if(!process.env.ALPACA_API_KEY||!process.env.ALPACA_API_SECRET)throw Error("Market feed not configured.");
 const fast=interval.endsWith("T")||interval.endsWith("s")||interval.endsWith("R");
 const now=new Date();
 const result=fast?await cached(symbol,interval,range,adjustment,requestedFeed):
  await cachedCandles({symbol,interval,range,adjustment,feed:requestedFeed,session:marketSessionState(now)+":"+(marketSessionTradingDate(now)??lastCompletedSipSession(now))});
 return Response.json(result,{headers});
 }catch(error){return Response.json({status:"unavailable",...marketApiFailure("CHART_UNAVAILABLE",error),bars:[]},{status:503,headers});}
}
