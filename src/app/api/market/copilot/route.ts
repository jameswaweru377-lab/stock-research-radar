import {periodChange,trendDistance} from "../../../../lib/facts/trend";
import {accessCookie,ownerFor,privateEnabled} from "../../../../lib/private-session";
import {readRiskObservations} from "../../../../lib/market/confirmed-risk.server";
import {getAlpacaSnapshots} from "../../../../lib/market/alpaca";
import {getOverviewHistory} from "../../../../lib/market/overview-history.server";
import {GET as chart} from "../chart/route";
import {lastCompletedSipSession,marketSessionState,marketSessionTradingDate} from "../../../../lib/studio/market-session";
import {exchangeTime} from "../../../../lib/studio/why-window";
import {stockBarDate,stockBarSession} from "../../../../lib/market/stock-chart-session";
import {unavailableFlags,openingVolatility} from "../../../../lib/market/confirmed-risk";
import {atr14,completeMinutes,averageHourRange,spreadReading,liveTrade,type CopilotReading} from "../../../../lib/copilot/trade";
import {upcomingEvents,eventWarning} from "../../../../lib/copilot/events";
import type {ChartBar} from "../../../../lib/market/chart-intervals";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 const url=new URL(request.url),symbol=url.searchParams.get("symbol")??"",site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 const fail=(reason:string,status:number)=>Response.json({status:"unavailable",reason},{status,headers});
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail("Unauthorized",403);
 const cookies=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(accessCookie+"="))??[];
 try{
 if(cookies.length!==1||!await ownerFor(cookies[0].slice(accessCookie.length+1)))return fail("Sign in required",401);
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))return fail("Invalid symbol",400);
 const now=new Date(),session=marketSessionState(now),date=marketSessionTradingDate(now),completed=lastCompletedSipSession(now);
 const chartUrl=new URL("/api/market/chart",url);chartUrl.search=new URLSearchParams({symbol,interval:"1m",range:"1d",feed:"auto",adjustment:"split"}).toString();
 const [risk,quote,daily,intraday]=await Promise.all([
 readRiskObservations([symbol],true,now,6000).catch(()=>null),getAlpacaSnapshots([symbol]).catch(()=>null),
 completed?getOverviewHistory(symbol,"daily",completed).catch(()=>null):null,
 chart(new Request(chartUrl,{headers:request.headers})).then(r=>r.ok?r.json():null).catch(()=>null)
 ]);
 const r=risk?.rows[0],elapsed=session==="regular"&&date?Math.floor((now.valueOf()-exchangeTime(date,"09:30"))/60000):null;
 const flags={...(r?.flags??unavailableFlags())};
 if(elapsed!==null&&date)flags.C=openingVolatility(exchangeTime(date,"09:30"),now.valueOf());
 const riskAvailability={opening:elapsed===null?"Outside regular session":elapsed<1?"Waiting for first completed minute":"Exchange opening period (clock-based)",sharpDrop:elapsed===null?"Outside regular session":elapsed<11?"Waiting for 11 completed minutes":!r?"IEX risk feed unavailable":r.flags.F===null?(r.coveragePct===null?"No IEX coverage":"IEX data incomplete or stale; coverage "+r.coveragePct.toFixed(0)+"%"):"IEX risk observation",asOf:r?.asOf??null};
 const q=quote?.[symbol]?.marketEvidence;
 const sessionDate=date??completed;
 const all:ChartBar[]=Array.isArray(intraday?.bars)?intraday.bars.slice(-1000):[];
 // Do not mix SIP and IEX into a volatility estimate: use the delayed SIP leg only.
 const cutoff=now.valueOf()-900000;
 const regular=all.filter(b=>stockBarSession(b.timestamp)==="regular"&&stockBarDate(b.timestamp)===sessionDate&&Date.parse(b.timestamp)+60000<=cutoff&&(intraday.feed==="sip"||intraday.feed==="sip+iex"||intraday.feed==="sip+boats"));
 const minutes=completeMinutes(regular,cutoff);
 const pre=all.filter(b=>stockBarSession(b.timestamp)==="pre-market"&&stockBarDate(b.timestamp)===sessionDate&&Date.parse(b.timestamp)+60000<=cutoff&&(intraday.feed==="sip"||intraday.feed==="sip+iex"||intraday.feed==="sip+boats"));
 const days=daily?.bars.slice(-100)??[],previous=days.at(-1);
 // Only derive the VWAP from same-source IEX snapshot's regular-session bar when available.
 const vwap=q?.feed==="IEX"&&q.dailyBar?.status==="partial"&&session==="regular"?q.dailyBar.vwap:null;
 const events=upcomingEvents(symbol,now);
 // Before the open (and in the first hour) there is no full hour yet: use the last completed session, and say so.
 let hourRange=averageHourRange(minutes),hourRangeSession:string|null=null;
 if(hourRange===null&&completed){
  const last=await getOverviewHistory(symbol,"intraday",completed).catch(()=>null);
  if(last?.feed==="sip")hourRange=averageHourRange(completeMinutes(last.bars,cutoff));
  if(hourRange!==null)hourRangeSession=completed;
 }
 const latest=all.at(-1),lastPrice=latest&&stockBarDate(latest.timestamp)===sessionDate?{price:latest.close,kind:"delayed" as const}:previous?{price:previous.close,kind:"close" as const}:null;
 const result:CopilotReading={live:liveTrade(q),pastMonth:periodChange(daily?.bars??[],21,daily?.source??"Alpaca SIP daily bars",completed),trend:{ma50:trendDistance(daily?.bars??[],50,daily?.source??"Alpaca SIP daily bars",completed),ma200:trendDistance(daily?.bars??[],200,daily?.source??"Alpaca SIP daily bars",completed)},earnings:events.find(e=>e.source==="Official issuer")??null,symbol,asOf:now.toISOString(),session,flags,riskAvailability,coverage:r?.coveragePct??null,spread:spreadReading(q),minuteAtr:atr14(minutes),dailyAtr:atr14(days),hourRange,hourRangeSession,lastPrice,minuteSource:minutes.length?"Alpaca SIP, delayed at least 15 minutes; closed regular minutes with trades (minutes without a trade are skipped)":null,dailySource:daily?.source??null,minuteAsOf:minutes.at(-1)?.timestamp??null,dailyAsOf:previous?.timestamp??null,events,eventWarning:eventWarning(events,now.valueOf()),relativeVolume:r?.relativeVolume??null,openingHigh:r?.openingHigh??null,openingLow:r?.openingLow??null,vwapDistance:r?.vwapDistance??null,vwap,previous:previous?{high:previous.high,low:previous.low,close:previous.close,date:previous.timestamp.slice(0,10)}:null,premarket:pre.length?{high:Math.max(...pre.map(b=>b.high)),low:Math.min(...pre.map(b=>b.low)),asOf:pre.at(-1)!.timestamp}:null,minuteBars:minutes.slice(-240)};
 return Response.json({status:"ok",reading:result},{headers});
 }catch{return fail("Context unavailable",503);}
}

