
import { unstable_cache } from "next/cache";
import { fetchWithoutRedirect } from "../../../../lib/fetch-without-redirect";
import { accessCookie, ownerFor, privateEnabled } from "@/lib/private-session";
import { aggregateTrades, rangeTradeBars, parseBars, twoDayBars, validInterval, type ChartTrade } from "../../../../lib/market/chart-intervals";
import { marketSessionOpen, marketSessionDate, previousMarketSessionDate } from "../../../../lib/studio/market-session";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const unavailable=(reason:string,status=503)=>Response.json({status:"unavailable",reason,bars:[]},{status,headers});
async function read(symbol:string,interval:string,range:string){
 const key=process.env.ALPACA_API_KEY,secret=process.env.ALPACA_API_SECRET;
 if(!key||!secret)throw Error("Market feed not configured.");
 const now=new Date(), fast=interval.endsWith("T")||interval.endsWith("s")||interval.endsWith("R");
 const timeframe=interval.endsWith("m")?interval.slice(0,-1)+"Min":interval.endsWith("h")?interval.slice(0,-1)+"Hour":"1Day";
 const days=fast?4:interval.endsWith("d")?365*5:interval.endsWith("h")?45:7;
 const today=marketSessionDate(now);const nyHour=Number(new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",hourCycle:"h23"}).format(now));const sessionDate=marketSessionOpen(now)||(nyHour>=16&&marketSessionOpen(new Date(now.valueOf()-(nyHour-12)*3600000)))?today:previousMarketSessionDate(now);
 const url=new URL("https://data.alpaca.markets/v2/stocks/"+encodeURIComponent(symbol)+"/"+(fast?"trades":"bars"));
 const params={feed:"iex",start:new Date(now.valueOf()-days*86400000).toISOString(),end:now.toISOString(),limit:fast?"10000":"2000",sort:"desc",...(!fast?{timeframe,adjustment:"split"}:{})};
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const response=await fetchWithoutRedirect(url,{headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,Accept:"application/json"},signal:AbortSignal.timeout(10000),cache:"no-store"});
 if(!response.ok)throw Error(response.status===429?"Provider rate limit reached. Try later.":"Provider chart data unavailable.");
 const payload=await response.json();
 const inSession=(t:string)=>marketSessionDate(new Date(t))===sessionDate&&marketSessionOpen(new Date(t));
 const trades=(Array.isArray(payload.trades)?payload.trades as ChartTrade[]:[]).filter(t=>range!=="1d"||inSession(t.t)).sort((a,b)=>a.t.localeCompare(b.t));
 let bars=interval.endsWith("R")?rangeTradeBars(trades,interval):fast?aggregateTrades(trades,interval):parseBars(payload.bars);
 if(interval==="2d")bars=twoDayBars(bars);
 if(range==="1d"&&!fast&&!interval.endsWith("d"))bars=bars.filter(b=>inSession(b.timestamp));
 return {status:"ok",bars:bars.slice(-1000),...(fast?{trades}:{}),sessionDate,source:"Alpaca IEX",adjustment:fast?"raw trades":"split-adjusted provider bars",bounded:Boolean(payload.next_page_token),asOf:now.toISOString(),sessionOpen:marketSessionOpen(now)};
}
const cached=unstable_cache(read,["owner-chart-v2"],{revalidate:2});
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return unavailable("Chart access is not authorized.",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 const token=cookies.length===1?cookies[0].slice(accessCookie.length+1):null;
 try{
 if(!token||!await ownerFor(token))return unavailable("Sign in to view the private chart.",401);
 const symbol=url.searchParams.get("symbol")??"",interval=url.searchParams.get("interval")??"1m",range=url.searchParams.get("range")??"recent";
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!validInterval(interval)||!["recent","1d"].includes(range))return unavailable("Invalid symbol or interval.",400);
 return Response.json(await cached(symbol,interval,range),{headers});
 }catch(error){return unavailable(error instanceof Error?error.message:"Chart unavailable.");}
}
