
"use client";
import { displaySessionChange, formatSessionChange } from "../lib/market/display-session-change";
import { useEffect, useState } from "react";
import { ChartInstrumentHeader } from "./chart-instrument-header";
import { requestedLayout } from "../lib/market/chart-layouts";
import { RadarPriceChart } from "./radar-price-chart";
import { RiskObservationPanel } from "./confirmed-risk-observations";
import { ChartAnalysisControls, ChartAnalysisPanel, chartAnalysisFeatures, type ChartAnalysisFeature } from "./chart-analysis-panel";
import { chartRanges, type ChartRange } from "@/lib/market/chart-tools";
import { chartGroups, aggregateTrades, rangeTradeBars, type ChartBar, type ChartTrade } from "@/lib/market/chart-intervals";
import { marketSessionOpen, marketSessionState, marketSessionTradingDate } from "@/lib/studio/market-session";
type Reading={status:string;reason?:string;bars:ChartBar[];source?:string;adjustment?:string;bounded?:boolean;asOf?:string;sessionOpen?:boolean;sessionState?:string;feed?:string;delay?:string;trades?:ChartTrade[];sessionDate?:string};
type ExtendedQuote={symbol:string;price:number;asOf:string;priceKind:"last-trade"|"indicative-midpoint";feed:string;previousClose:number|null;previousCloseAsOf:string|null;stale:boolean};
const observationClock = new Intl.DateTimeFormat("en-GB", {timeZone:"Africa/Nairobi", day:"numeric", month:"short", hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
const clock=(t:string)=>new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t));
const price=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2});
export function ChartWorkspace({symbol}:{symbol:string}){
 const [favourites,setFavourites]=useState<string[]>([]);
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{try{
   const saved:unknown=JSON.parse(localStorage.getItem("radar.chart-favourites")??"[]");
   if(Array.isArray(saved))setFavourites(saved.filter((value):value is string=>typeof value==="string"&&["1m","5m","15m","1h","1d","15s"].includes(value)).slice(0,2));
  }catch{}});
  return()=>cancelAnimationFrame(frame);
 },[]);
 function toggleFavourite(value:string){
  const next=favourites.includes(value)?favourites.filter(item=>item!==value):[...favourites,value].slice(-2);
  setFavourites(next);
  try{localStorage.setItem("radar.chart-favourites",JSON.stringify(next));}catch{}
 }
 const [preset,setPreset]=useState<ChartRange|null>(null);
 const [enabledAnalysis,setEnabledAnalysis]=useState<ChartAnalysisFeature[]>([...chartAnalysisFeatures]);
 const [riskPanelCollapsed,setRiskPanelCollapsed]=useState(false);
 const toggleAnalysisFeature=(feature:ChartAnalysisFeature)=>setEnabledAnalysis(old=>old.includes(feature)?old.filter(item=>item!==feature):[...old,feature]);
 const [interval,setIntervalValue]=useState("1m"),[count,setCount]=useState(100),[range,setRange]=useState("recent"),[reading,setReading]=useState<{key:string;result:Reading}|null>(null),[version,setVersion]=useState(0);
 const [connection,setConnection]=useState<"connecting"|"live"|"fallback"|"extended"|"paused">("connecting"),[streamReason,setStreamReason]=useState<string|null>(null);
 const [offHoursQuote,setOffHoursQuote]=useState<ExtendedQuote|null>(null);
 const [live,setLive]=useState<{symbol:string;trades:ChartTrade[]}>({symbol,trades:[]});
 const [quote,setQuote]=useState<{symbol:string;t:string;bp:number;ap:number}|null>(null);
 const [now,setNow]=useState(()=>Date.now());
 const requestKey=symbol+":"+interval+":"+range+":"+version;
 const result=reading?.key===requestKey?reading.result:null;
 const referenceFeed=result?.feed==="delayed_sip"||result?.feed==="iex"? result.feed:null;
 useEffect(()=>{
  let stopped=false,busy=false,lastRequest=0;
  const poll=async()=>{
   const session=marketSessionState(new Date());
   if(stopped||busy||document.visibilityState!=="visible")return;
   const current=Date.now(),wait=session==="overnight"?30_000:60_000;
   if(session==="closed"&&lastRequest!==0)return;
   if(current-lastRequest<wait)return;
   lastRequest=current;busy=true;
   try{
    const response=await fetch("/api/market/quotes?"+new URLSearchParams({symbols:symbol,...(referenceFeed?{chartFeed:referenceFeed}:{})}),{cache:"no-store",credentials:"same-origin"});
    const data=await response.json();
    const q=data?.quotes?.[symbol];
    if(!stopped&&response.ok&&data.status==="ok"&&q&&Number.isFinite(q.price)&&q.price>0&&typeof q.asOf==="string"){
     const feed=typeof q.marketEvidence?.feed==="string"?q.marketEvidence.feed:typeof data.feed==="string"?data.feed:"unknown";
     const age=current-Date.parse(q.asOf),maxAge=feed==="overnight"?300_000:feed==="delayed_sip"?1_200_000:900_000;
     const stale=session==="closed"||marketSessionState(new Date(q.asOf))!==session||age>maxAge;
     setOffHoursQuote({symbol,price:q.price,asOf:q.asOf,priceKind:q.priceKind==="indicative-midpoint"?"indicative-midpoint":"last-trade",
      feed,previousClose:Number.isFinite(q.previousClose)&&q.previousClose>0?q.previousClose:null,
      previousCloseAsOf:typeof q.previousCloseAsOf==="string"?q.previousCloseAsOf:null,stale});
     const latestQuote=q.marketEvidence?.latestQuote;
     if(latestQuote&&Number.isFinite(latestQuote.bid)&&Number.isFinite(latestQuote.ask)&&latestQuote.ask>=latestQuote.bid&&typeof latestQuote.asOf==="string")
      setQuote({symbol,t:latestQuote.asOf,bp:latestQuote.bid,ap:latestQuote.ask});
    }
   }catch{}finally{busy=false;}
  };
  void poll();
  const timer=window.setInterval(()=>void poll(),5000);
  const visibility=()=>{if(document.visibilityState==="visible"){lastRequest=0;void poll();}};
  document.addEventListener("visibilitychange",visibility);
  return()=>{stopped=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",visibility);};
 },[symbol,referenceFeed]);
 useEffect(()=>{const frame=requestAnimationFrame(()=>{const saved=requestedLayout(symbol);if(saved){setPreset(saved.view.preset);setIntervalValue(saved.view.interval);setRange(saved.view.range??"recent");setCount(saved.view.count??(saved.view.preset?1000:100));window.history.replaceState(window.history.state,"",location.pathname);}});return()=>cancelAnimationFrame(frame);},[symbol]);
 const fast=/[TsR]$/.test(interval);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  let stream:WebSocket|undefined,retry:ReturnType<typeof setTimeout>|undefined,disposed=false,attempt=0,connecting=false,lastFresh=0,upstreamPolicy=false;
  const stop=()=>{if(retry)clearTimeout(retry);retry=undefined;const current=stream;stream=undefined;if(current&&current.readyState<2)current.close(1000,"chart cleanup");};
  const schedule=(reason:string)=>{if(disposed||retry)return;setConnection("fallback");setStreamReason(reason);const delay=[1000,2000,5000,10000,30000][Math.min(attempt++,4)];retry=setTimeout(()=>{retry=undefined;void connect();},delay);};
  async function connect(){
   if(disposed||connecting)return;
   const session=marketSessionState(new Date());
   if(document.visibilityState!=="visible"||session!=="regular"){
    stop();setConnection(session==="closed"?"paused":"extended");
    setStreamReason(session==="closed"?"The regular and extended US sessions are closed. Showing the last available data.":"IEX streaming is regular-session only. Extended prices use delayed or indicative Alpaca feeds.");
    return;
   }
   connecting=true;setConnection("connecting");lastFresh=Date.now();
   try{
    const ticketResponse=await fetch("/api/market/stream-ticket?"+new URLSearchParams({symbol}),{cache:"no-store",credentials:"same-origin"});
    const ticketData=await ticketResponse.json();
    if(!ticketResponse.ok||typeof ticketData.ticket!=="string"||typeof ticketData.url!=="string")throw new Error(typeof ticketData.reason==="string"?ticketData.reason:"Could not authorize shared market stream.");
    if(disposed)return;
    const ws=new WebSocket(ticketData.url+"?ticket="+encodeURIComponent(ticketData.ticket));stream=ws;
    ws.onmessage=event=>{if(disposed||stream!==ws)return;try{const message=JSON.parse(String(event.data));
     if(message.type==="ready"){return;}
     if(message.type==="stream-error"){if(message.source==="alpaca"&&[401,402,406,409].includes(Number(message.code)))upstreamPolicy=true;if(upstreamPolicy&&message.source!=="alpaca")return;setConnection("fallback");setStreamReason(String(message.reason??"Shared Alpaca stream reported an error."));return;}
     if(message.type==="trade"){const t=message.data as ChartTrade;if(!Number.isFinite(Date.parse(t.t))||!Number.isFinite(t.p)||t.p<=0||!Number.isFinite(t.s)||t.s<=0)return;if(Date.now()-Date.parse(t.t)<15000){lastFresh=Date.now();attempt=0;upstreamPolicy=false;setConnection("live");setStreamReason(null);}setLive(previous=>({symbol,trades:[...(previous.symbol===symbol?previous.trades:[]),t].slice(-10000)}));}
     if(message.type==="quote"){const q=message.data;if(Number.isFinite(Date.parse(q.t))&&Number.isFinite(q.bp)&&Number.isFinite(q.ap)&&q.bp>0&&q.ap>=q.bp){if(Date.now()-Date.parse(q.t)<15000){lastFresh=Date.now();attempt=0;upstreamPolicy=false;setConnection("live");setStreamReason(null);}setQuote({symbol,t:q.t,bp:q.bp,ap:q.ap});}}
    }catch{}};
    ws.onerror=()=>{if(!disposed&&stream===ws){schedule("Shared market stream transport error.");try{ws.close();}catch{}}};
    ws.onclose=event=>{if(!disposed&&stream===ws){stream=undefined;schedule("Shared market stream disconnected (code "+event.code+(event.reason?": "+event.reason:"")+").");}};
   }catch(error){schedule(error instanceof Error?error.message:"Shared market stream unavailable.");}
   finally{connecting=false;}
  }
  const visibility=()=>{if(document.visibilityState!=="visible"){stop();setConnection("paused");}else{stop();void connect();}};
  document.addEventListener("visibilitychange",visibility);
  const session=window.setInterval(()=>{const state=marketSessionState(new Date());if(state!=="regular"){stop();setConnection(state==="closed"?"paused":"extended");setStreamReason(state==="closed"?"The regular and extended US sessions are closed. Showing the last available data.":"IEX streaming is regular-session only. Extended prices use delayed or indicative Alpaca feeds.");}else if(document.visibilityState==="visible"){if(stream&&Date.now()-lastFresh>=14000){if(!upstreamPolicy){setConnection("fallback");setStreamReason("Feed stale: no fresh stream update for 15 seconds.");}}else if(!stream&&!retry)void connect();}},1000);
  void connect();
  return()=>{disposed=true;stop();document.removeEventListener("visibilitychange",visibility);window.clearInterval(session);};
 },[symbol]);
 useEffect(()=>{
  if(connection==="paused"||connection==="extended"||document.visibilityState!=="visible"||marketSessionState(new Date())!=="regular")return;
  let stopped=false,busy=false;
  const poll=async()=>{if(stopped||busy)return;busy=true;try{
   const response=await fetch("/api/market/chart-snapshot?"+new URLSearchParams({symbol}),{cache:"no-store"});
   const data=await response.json();
   if(!stopped&&response.ok&&data.status==="ok"){
    const q=data.latestQuote;
    if(q&&q.bid!==null&&q.ask!==null&&q.ask>=q.bid&&typeof q.asOf==="string")setQuote({symbol,t:q.asOf,bp:q.bid,ap:q.ask});
    const trade=data.latestTrade;
    if(trade&&typeof trade.asOf==="string"&&Number.isFinite(trade.price)&&Number.isFinite(trade.size)&&trade.size>0)setLive(old=>{
     const list=old.symbol===symbol?old.trades:[];
     if(list.some(item=>item.t===trade.asOf&&item.p===trade.price&&item.s===trade.size))return old;
     return {symbol,trades:[...list,{t:trade.asOf,p:trade.price,s:trade.size}].slice(-10000)};
    });
   }else if(!stopped&&data.reason)setStreamReason(String(data.reason));
  }catch(error){if(!stopped)setStreamReason(error instanceof Error?error.message:"Snapshot fallback unavailable.");}finally{busy=false;}};
  void poll();const timer=window.setInterval(()=>void poll(),3000);
  return()=>{stopped=true;window.clearInterval(timer);};
 },[connection,symbol]);
 useEffect(()=>{
  const controller=new AbortController();let pending=false,lastLoad=0;
  async function load(){
   if(pending||document.visibilityState!=="visible")return;pending=true;lastLoad=Date.now();
   try{const r=await fetch("/api/market/chart?"+new URLSearchParams({symbol,interval,range}),{signal:controller.signal,cache:"no-store"});const data=await r.json() as Reading;if(!controller.signal.aborted&&data.status==="ok")setReading({key:requestKey,result:data});else if(!controller.signal.aborted)setReading(old=>old?.key===requestKey&&old.result.status==="ok"?old:{key:requestKey,result:data});}
   catch{if(!controller.signal.aborted)setReading(old=>old?.key===requestKey&&old.result.status==="ok"?old:{key:requestKey,result:{status:"unavailable",reason:"Chart connection unavailable.",bars:[]}});}finally{pending=false;}
  }
  const tick=()=>{const state=marketSessionState(new Date()),wait=state==="regular"?(fast?(connection==="live"?15000:10000):10000):60000;
   if(state==="closed"&&lastLoad!==0)return;
   if(Date.now()-lastLoad>=wait)void load();
  };
  void load();const timer=window.setInterval(tick,5000);
  const wake=()=>{if(document.visibilityState==="visible"){lastLoad=0;tick();}};document.addEventListener("visibilitychange",wake);
  return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",wake);};
 },[symbol,interval,requestKey,range,fast,connection]);
 const streamed=live.symbol===symbol?live.trades:[];
 const historical=result?.trades??[];
 const merged=new Map<string,ChartTrade>();
 for(const t of [...historical,...streamed]){if(range==="1d"&&result?.sessionDate&&marketSessionTradingDate(new Date(t.t))!==result.sessionDate)continue;merged.set(t.t+"|"+t.p+"|"+t.s,t);}
 const tradeList=[...merged.values()].sort((a,b)=>a.t.localeCompare(b.t));
 const base=result?.bars??[];
 const combined=fast?(interval.endsWith("R")?rangeTradeBars(tradeList,interval):aggregateTrades(tradeList,interval)):[...base];
 if(!fast&&interval.endsWith("m")&&result?.asOf){
  const step=Number(interval.slice(0,-1))*60000,cutoff=Date.parse(result.asOf);
  for(const t of streamed){const ms=Date.parse(t.t);if(ms<=cutoff||marketSessionTradingDate(new Date(ms))!==result.sessionDate)continue;
   const stamp=new Date(Math.floor(ms/step)*step).toISOString(),last=combined.at(-1);
   if(last&&Date.parse(last.timestamp)>Date.parse(stamp))continue;
   if(last?.timestamp===stamp)combined[combined.length-1]={...last,high:Math.max(last.high,t.p),low:Math.min(last.low,t.p),close:t.p,volume:last.volume+t.s};
   else combined.push({timestamp:stamp,open:t.p,high:t.p,low:t.p,close:t.p,volume:t.s});
  }
 }
 const bars=combined.slice(-(range==="1d"?1000:count));
 const chartFeed=result?.feed?.toLowerCase()??(streamed.length&&!base.length&&!historical.length?"iex":null);
 const displayHistory=chartFeed==="iex"||!streamed.length?combined:fast
  ? (interval.endsWith("R")?rangeTradeBars(historical,interval):aggregateTrades(historical,interval)) : base;
 const displayBars=displayHistory.slice(-(range==="1d"?1000:count));
 const last=displayBars.at(-1);
 const latestTrade=tradeList.at(-1);
 const stateNow=marketSessionState(new Date(now));
 const current=chartFeed ? last?.close : undefined;
 const reference=offHoursQuote?.symbol===symbol ? offHoursQuote : null;
 const change=displaySessionChange(current,last?.timestamp,chartFeed,reference);
 const chartSource=chartFeed==="iex"?"Alpaca IEX":chartFeed==="delayed_sip"?"15-min delayed":chartFeed==="boats"?"Alpaca BOATS":null;
 const age=latestTrade?Math.max(0,Math.floor((now-Date.parse(latestTrade.t))/1000)):null;
 const q=quote?.symbol===symbol?quote:null;
 const quoteAge=q?Math.max(0,Math.floor((now-Date.parse(q.t))/1000)):null;
 const status=connection==="live"?(age!==null&&age>30?"CONNECTED · no recent IEX trade":"LIVE · Alpaca IEX stream"):connection==="fallback"?"Feed stale · Reconnecting… (snapshot fallback)":connection==="extended"?(stateNow==="overnight"?"OVERNIGHT · indicative quotes / delayed history":"EXTENDED · delayed SIP data"):connection==="paused"?"Market closed · last available data":"Connecting to Alpaca";
 function oneDay(){setPreset(null);setRange("1d");setIntervalValue("1m");setCount(1000);}
 function quickRange(value:ChartRange){setPreset(value);setRange("recent");setCount(1000);setIntervalValue(value==="1H"?"1m":value==="1D"?"5m":value==="5D"?"15m":value==="1M"?"1h":"1d");}
 function changeInterval(value:string){setPreset(null);setIntervalValue(value);}
 const priceOnly=interval==="15s";
 const primaryIntervals=[["1m","1min"],["5m","5min"],["15m","15min"],["1h","1h"],["1d","1D"],["15s","Live"]] as const;
 const intervalControls=<div className="radar-chart-intervals">
  <label className="radar-chart-select"><span className="sr-only">Timeframe</span><select aria-label="Timeframe" value={interval} onChange={e=>changeInterval(e.target.value)}>
    {primaryIntervals.map(([value,label])=><option key={value} value={value}>{label}</option>)}
    {!primaryIntervals.some(([value])=>value===interval)&&<option value={interval}>{interval}</option>}
  </select></label>
  <div className="radar-favourites">{favourites.map(value=><button key={value} title="Favourite timeframe" aria-pressed={interval===value} onClick={()=>changeInterval(value)}>★ {primaryIntervals.find(([item])=>item===value)?.[1]}</button>)}</div>
  <details className="radar-command-menu radar-interval-menu"><summary>History</summary><div>
    <div aria-label="Favourite timeframes" role="group" className="radar-favourite-picker">{primaryIntervals.map(([value,label])=><button key={value} aria-label={"Favourite "+label} aria-pressed={favourites.includes(value)} onClick={()=>toggleFavourite(value)}>{favourites.includes(value)?"★":"☆"} {label}</button>)}</div>
    <label className="radar-chart-select">Other interval <select aria-label="Other interval" value="" onChange={e=>{if(e.target.value)changeInterval(e.target.value);}}>
      <option value="" disabled>Choose interval</option>{chartGroups.map(group=><optgroup key={group.label} label={group.label}>{group.items.filter(item=>!primaryIntervals.some(([value])=>value===item)).map(item=><option key={item} value={item}>{item.endsWith("m")?item+"in":item}</option>)}</optgroup>)}</select></label>
    <div role="group" aria-label="Chart range" className="flex gap-1"><button className={range==="recent"?"action":"control"} aria-pressed={range==="recent"} onClick={()=>{setRange("recent");setPreset(null);}}>Recent</button><button className={range==="1d"?"action":"control"} aria-pressed={range==="1d"} onClick={oneDay}>1D Session</button></div>
    <label className="radar-chart-select">Bars <select value={count} onChange={e=>{setRange("recent");setPreset(null);setCount(Number(e.target.value));}}>{[1,10,100,1000].map(n=><option key={n}>{n}</option>)}</select></label>
  </div></details>
 </div>;
 const ranges=<div className="radar-chart-range-deck" role="group" aria-label="Historical time range">{chartRanges.map(value=><button key={value} aria-pressed={preset===value} onClick={()=>quickRange(value)}>{value}</button>)}</div>;
 const footer=<><span role="status" className={connection==="live"?"radar-feed-ok":"muted"}>{connection==="paused"||connection==="extended"?null:status}{connection==="live"&&age!=null&&age>15?" · last trade "+age+"s ago":""}</span>{q&&<span className="tabular-nums">Bid {price(q.bp)} · ask {price(q.ap)} · quote {quoteAge}s ago</span>}{streamReason&&connection!=="live"&&<span className="text-amber-500">{streamReason}</span>}<span>{bars.length} bars · {range==="1d"?"US trading session":"Recent observations"}{result?.bounded?" · bounded history":""}</span>{result?.status==="unavailable"&&<span>{result.reason}</span>}<span className="radar-chart-footer-source">Source: {result?.source??"Alpaca stock feed"} · {result?.delay??"IEX venue feed"} · {last?"Candle: "+clock(last.timestamp)+" EAT":"Awaiting observations"}</span><details className="radar-source-disclosure"><summary>Data coverage</summary><p>Regular-session streaming uses IEX, a single-venue feed. Pre-market and after-hours prices use delayed consolidated SIP data. Overnight prices use indicative quotes and delayed BOATS chart history. Indicative midpoints are not executed trade prices. Closed weekends retain the last available provider observation and mark it stale. Seconds and ticks use observed trades; no bars are fabricated for empty intervals.</p></details></>;
 return <article className="radar-redesign-page radar-chart-page radar-pro-page radar-stock-chart">
 <ChartInstrumentHeader symbol={symbol} price={current!=null?price(current):"Unavailable"} priceLabel="" status={status} marketOpen={marketSessionOpen(new Date(now))} marketState={stateNow} change={change?<strong data-move={change.delta>=0?"up":"down"}>{change.delta>=0?"+":"−"}{price(Math.abs(change.delta))} ({formatSessionChange(change.percent)})</strong>:<small>Change unavailable</small>} observation={last&&chartSource?<>{chartSource}<span className="radar-instrument-observed-at"> · <time dateTime={last.timestamp}>{observationClock.format(new Date(last.timestamp)).replace(",","")} EAT</time></span>{stateNow==="closed"||now-Date.parse(last.timestamp)>(chartFeed==="iex"?15:20)*60_000?<span className="radar-instrument-stale"> · stale</span>:null}</>:null} actions={<button className="control" aria-label="Refresh chart" title="Refresh chart" onClick={()=>setVersion(v=>v+1)}><span aria-hidden="true">↻</span></button>}/>
 {!priceOnly&&<ChartAnalysisControls enabledFeatures={enabledAnalysis} onToggle={toggleAnalysisFeature}/>}
 <section className="radar-chart-panel" aria-label="Stock price chart" data-risk-collapsed={riskPanelCollapsed}>
  <RadarPriceChart key={symbol+":"+interval+":"+range+":"+(preset??"recent")} bars={displayBars} historyBars={displayHistory} symbol={symbol} interval={interval} preset={preset} viewConfig={{range:range==="1d"?"1d":"recent",count}} sourceStatus={status} intervalControls={intervalControls} rangeControls={ranges} footerStatus={footer} priceOnly={priceOnly} compactStock loading={!result} onRetry={()=>setVersion(v=>v+1)}/>
  {!priceOnly&&<RiskObservationPanel symbol={symbol} collapsed={riskPanelCollapsed} onToggle={()=>setRiskPanelCollapsed(value=>!value)}/>}
 </section>
 {!priceOnly&&<ChartAnalysisPanel symbol={symbol} bars={bars} historyBars={combined} interval={interval} feedFresh={connection==="live"&&age!==null&&age<=15} enabledFeatures={enabledAnalysis}/>}
 </article>;
}
