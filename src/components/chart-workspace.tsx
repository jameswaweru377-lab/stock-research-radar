
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CompanyLogo } from "./company-logo";
import { chartGroups, aggregateTrades, rangeTradeBars, type ChartBar, type ChartTrade } from "@/lib/market/chart-intervals";
import { marketSessionOpen, marketSessionDate } from "@/lib/studio/market-session";
type Reading={status:string;reason?:string;bars:ChartBar[];source?:string;adjustment?:string;bounded?:boolean;asOf?:string;sessionOpen?:boolean;trades?:ChartTrade[];sessionDate?:string};
const clock=(t:string)=>new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t));
const price=(n:number)=>"$"+n.toFixed(n<1?4:2);
function Chart({bars,mode}:{bars:ChartBar[];mode:"candles"|"line"}){
 const [cursor,setCursor]=useState<number|null>(null);
 if(!bars.length)return <div className="grid min-h-80 place-items-center muted">No verified observations available for this interval.</div>;
 const width=1200,height=460,left=20,right=1100,top=18,bottom=345;
 const lo=Math.min(...bars.map(b=>b.low)),hi=Math.max(...bars.map(b=>b.high)),span=Math.max(hi-lo,hi*.001,.00001),max=hi+span*.05,min=lo-span*.05;
 const x=(i:number)=>left+(i+.5)*(right-left)/bars.length,y=(n:number)=>top+(max-n)/(max-min)*(bottom-top);
 const volume=Math.max(1,...bars.map(b=>b.volume)),candleWidth=Math.max(1,Math.min(14,(right-left)/bars.length*.7));
 const active=cursor===null?bars.at(-1)!:bars[Math.min(bars.length-1,cursor)];
 return <div className="min-w-0"><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums"><strong>{clock(active.timestamp)} EAT</strong><span>O {price(active.open)}</span><span>H {price(active.high)}</span><span>L {price(active.low)}</span><span>C {price(active.close)}</span><span>Vol {active.volume.toLocaleString()}</span></div>
 <svg viewBox={"0 0 "+width+" "+height} className="w-full min-h-64" role="img" aria-label="Stock price and volume chart" onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();setCursor(Math.max(0,Math.min(bars.length-1,Math.floor(((e.clientX-rect.left)/rect.width*width-left)/(right-left)*bars.length))));}} onPointerLeave={()=>setCursor(null)}>
 {[0,.2,.4,.6,.8,1].map(f=><g key={f}><line x1={left} x2={right} y1={top+(bottom-top)*f} y2={top+(bottom-top)*f} stroke="var(--line)"/><text x={right+8} y={top+(bottom-top)*f+4} fill="var(--sub)" fontSize="12">{(max-(max-min)*f).toFixed(hi<1?4:2)}</text></g>)}
 {bars.map((b,i)=>{const color=b.close>=b.open?"#22c55e":"#f05252";return <g key={i}>{mode==="candles"&&<><line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke={color}/><rect x={x(i)-candleWidth/2} y={Math.min(y(b.open),y(b.close))} width={candleWidth} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))} fill={color}/></>}<rect x={x(i)-candleWidth/2} y={422-b.volume/volume*60} width={candleWidth} height={b.volume/volume*60} fill={color} opacity=".55"/></g>})}
 {mode==="line"&&<polyline points={bars.map((b,i)=>x(i)+","+y(b.close)).join(" ")} fill="none" stroke={bars.at(-1)!.close>=bars[0].close?"#22c55e":"#f05252"} strokeWidth="2"/>}
 {[0,.25,.5,.75,1].map(f=>Math.round((bars.length-1)*f)).filter((v,i,a)=>a.indexOf(v)===i).map(i=><text key={i} x={Math.max(72,Math.min(right-70,x(i)))} y="450" fontSize="11" textAnchor="middle" fill="var(--sub)">{clock(bars[i].timestamp)}</text>)}
 <line x1={left} x2={right} y1={y(bars.at(-1)!.close)} y2={y(bars.at(-1)!.close)} stroke={bars.at(-1)!.close>=bars.at(-1)!.open?"#22c55e":"#f05252"} strokeDasharray="5 4"/><rect x={right+3} y={y(bars.at(-1)!.close)-10} width="92" height="21" rx="3" fill={bars.at(-1)!.close>=bars.at(-1)!.open?"#15803d":"#b91c1c"}/><text x={right+10} y={y(bars.at(-1)!.close)+5} fontSize="13" fontWeight="bold" fill="white">{price(bars.at(-1)!.close)}</text>
 {cursor!==null&&<line x1={x(Math.min(cursor,bars.length-1))} x2={x(Math.min(cursor,bars.length-1))} y1={top} y2="422" stroke="var(--sub)" strokeDasharray="4 4"/>}
 </svg></div>;
}
export function ChartWorkspace({symbol}:{symbol:string}){
 const [interval,setIntervalValue]=useState("1s"),[count,setCount]=useState(100),[range,setRange]=useState("recent"),[mode,setMode]=useState<"candles"|"line">("candles"),[reading,setReading]=useState<{key:string;result:Reading}|null>(null),[version,setVersion]=useState(0);
 const [connection,setConnection]=useState<"connecting"|"live"|"fallback"|"paused">("connecting"),[streamReason,setStreamReason]=useState<string|null>(null);
 const [live,setLive]=useState<{symbol:string;trades:ChartTrade[]}>({symbol,trades:[]});
 const [quote,setQuote]=useState<{symbol:string;t:string;bp:number;ap:number}|null>(null);
 const [now,setNow]=useState(()=>Date.now());
 const requestKey=symbol+":"+interval+":"+range+":"+version;
 const fast=/[TsR]$/.test(interval);
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{
  let stream:WebSocket|undefined,retry:ReturnType<typeof setTimeout>|undefined,disposed=false,attempt=0,connecting=false;
  const stop=()=>{if(retry)clearTimeout(retry);retry=undefined;const current=stream;stream=undefined;if(current&&current.readyState<2)current.close(1000,"chart cleanup");};
  const schedule=(reason:string)=>{if(disposed||retry)return;setConnection("fallback");setStreamReason(reason);const delay=Math.min(30000,2000*Math.pow(2,Math.min(attempt++,4)));retry=setTimeout(()=>{retry=undefined;void connect();},delay);};
  async function connect(){
   if(disposed||connecting)return;
   if(document.visibilityState!=="visible"||!marketSessionOpen(new Date())){stop();setConnection("paused");return;}
   connecting=true;setConnection("connecting");
   try{
    const ticketResponse=await fetch("/api/market/stream-ticket?"+new URLSearchParams({symbol}),{cache:"no-store",credentials:"same-origin"});
    const ticketData=await ticketResponse.json();
    if(!ticketResponse.ok||typeof ticketData.ticket!=="string"||typeof ticketData.url!=="string")throw new Error(typeof ticketData.reason==="string"?ticketData.reason:"Could not authorize shared market stream.");
    if(disposed)return;
    const ws=new WebSocket(ticketData.url+"?ticket="+encodeURIComponent(ticketData.ticket));stream=ws;
    ws.onmessage=event=>{try{const message=JSON.parse(String(event.data));
     if(message.type==="ready"){attempt=0;setConnection("live");setStreamReason(null);return;}
     if(message.type==="stream-error"){setStreamReason(String(message.reason??"Shared Alpaca stream reported an error."));setConnection("fallback");return;}
     if(message.type==="trade"){const t=message.data as ChartTrade;if(!Number.isFinite(Date.parse(t.t))||!Number.isFinite(t.p)||t.p<=0||!Number.isFinite(t.s)||t.s<=0)return;setLive(previous=>({symbol,trades:[...(previous.symbol===symbol?previous.trades:[]),t].slice(-10000)}));}
     if(message.type==="quote"){const q=message.data;if(Number.isFinite(Date.parse(q.t))&&Number.isFinite(q.bp)&&Number.isFinite(q.ap)&&q.bp>0&&q.ap>=q.bp)setQuote({symbol,t:q.t,bp:q.bp,ap:q.ap});}
    }catch{}};
    ws.onerror=()=>{if(!disposed){schedule("Shared market stream transport error.");try{ws.close();}catch{}}};
    ws.onclose=event=>{if(!disposed)schedule("Shared market stream disconnected (code "+event.code+(event.reason?": "+event.reason:"")+").");};
   }catch(error){schedule(error instanceof Error?error.message:"Shared market stream unavailable.");}
   finally{connecting=false;}
  }
  const visibility=()=>{if(document.visibilityState!=="visible"){stop();setConnection("paused");}else{stop();void connect();}};
  document.addEventListener("visibilitychange",visibility);
  const session=window.setInterval(()=>{if(!marketSessionOpen(new Date())){stop();setConnection("paused");}else if(document.visibilityState==="visible"&&!stream&&!retry)void connect();},15000);
  void connect();
  return()=>{disposed=true;stop();document.removeEventListener("visibilitychange",visibility);window.clearInterval(session);};
 },[symbol]);
 useEffect(()=>{
  if(connection==="paused"||document.visibilityState!=="visible"||!marketSessionOpen(new Date()))return;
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
  const controller=new AbortController();let pending=false;
  async function load(){
   if(pending||document.visibilityState!=="visible")return;pending=true;
   try{const r=await fetch("/api/market/chart?"+new URLSearchParams({symbol,interval,range}),{signal:controller.signal,cache:"no-store"});const data=await r.json() as Reading;if(!controller.signal.aborted&&data.status==="ok")setReading({key:requestKey,result:data});else if(!controller.signal.aborted)setReading(old=>old?.key===requestKey&&old.result.status==="ok"?old:{key:requestKey,result:data});}
   catch{if(!controller.signal.aborted)setReading(old=>old?.key===requestKey&&old.result.status==="ok"?old:{key:requestKey,result:{status:"unavailable",reason:"Chart connection unavailable.",bars:[]}});}finally{pending=false;}
  }
  void load();const timer=window.setInterval(()=>{if(marketSessionOpen(new Date()))void load();},fast?(connection==="live"?15000:10000):10000);
  const wake=()=>{if(document.visibilityState==="visible")void load();};document.addEventListener("visibilitychange",wake);
  return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener("visibilitychange",wake);};
 },[symbol,interval,requestKey,range,fast,connection]);
 const result=reading?.key===requestKey?reading.result:null;
 const streamed=live.symbol===symbol?live.trades:[];
 const historical=result?.trades??[];
 const merged=new Map<string,ChartTrade>();
 for(const t of [...historical,...streamed]){if(range==="1d"&&result?.sessionDate&&(marketSessionDate(new Date(t.t))!==result.sessionDate||!marketSessionOpen(new Date(t.t))))continue;merged.set(t.t+"|"+t.p+"|"+t.s,t);}
 const tradeList=[...merged.values()].sort((a,b)=>a.t.localeCompare(b.t));
 const base=result?.bars??[];
 const combined=fast?(interval.endsWith("R")?rangeTradeBars(tradeList,interval):aggregateTrades(tradeList,interval)):[...base];
 if(!fast&&interval.endsWith("m")&&result?.asOf){
  const step=Number(interval.slice(0,-1))*60000,cutoff=Date.parse(result.asOf);
  for(const t of streamed){const ms=Date.parse(t.t);if(ms<=cutoff||!marketSessionOpen(new Date(ms)))continue;
   const stamp=new Date(Math.floor(ms/step)*step).toISOString(),last=combined.at(-1);
   if(last&&Date.parse(last.timestamp)>Date.parse(stamp))continue;
   if(last?.timestamp===stamp)combined[combined.length-1]={...last,high:Math.max(last.high,t.p),low:Math.min(last.low,t.p),close:t.p,volume:last.volume+t.s};
   else combined.push({timestamp:stamp,open:t.p,high:t.p,low:t.p,close:t.p,volume:t.s});
  }
 }
 const bars=combined.slice(-(range==="1d"?1000:count)),last=bars.at(-1);
 const latestTrade=tradeList.at(-1);
 const current=latestTrade?.p??last?.close;
 const previous=tradeList.at(-2)?.p;
 const delta=current!=null&&previous!=null?current-previous:null;
 const age=latestTrade?Math.max(0,Math.floor((now-Date.parse(latestTrade.t))/1000)):null;
 const q=quote?.symbol===symbol?quote:null;
 const quoteAge=q?Math.max(0,Math.floor((now-Date.parse(q.t))/1000)):null;
 const status=connection==="live"?(age!==null&&age>30?"CONNECTED · no recent IEX trade":"LIVE · Alpaca IEX stream"):connection==="fallback"?"RECONNECTING · snapshot fallback active":connection==="paused"?"Live stream paused":"Connecting to Alpaca IEX";
 function oneDay(){setRange("1d");setIntervalValue("1m");setCount(1000);}
 return <article className="space-y-3 radar-redesign-page"><header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><CompanyLogo symbol={symbol} size={42}/><div><h1>{symbol}</h1><p className="muted text-xs">US equity · USD · IEX</p></div><div>{current!=null&&<strong className="text-3xl tabular-nums" style={{color:delta==null?"inherit":delta>0?"#22c55e":delta<0?"#f05252":"inherit"}}>{price(current)}</strong>}{delta!=null&&<p className="text-sm tabular-nums" style={{color:delta>=0?"#22c55e":"#f05252"}}>{delta>=0?"+":"-"}{price(Math.abs(delta))} ({delta>=0?"+":""}{(delta/previous!*100).toFixed(3)}%) last trade</p>}{latestTrade&&<p className="muted text-xs">Trade {clock(latestTrade.t)} EAT · {age}s ago</p>}</div></div><div className="flex flex-wrap gap-2"><Link className="control" href="/market-analysis">Markets</Link><Link className="control" href="/market-movers">Market Movers</Link><button className="control" onClick={()=>setVersion(v=>v+1)}>Refresh</button></div></header>
 <section className="panel p-3 sm:p-4">
 <div className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] pb-3"><div role="group" aria-label="Chart range" className="flex gap-1"><button className={range==="recent"?"action":"control"} aria-pressed={range==="recent"} onClick={()=>setRange("recent")}>Recent</button><button className={range==="1d"?"action":"control"} aria-pressed={range==="1d"} onClick={oneDay}>1D Session</button></div><label className="text-xs font-semibold">Interval <select value={interval} className="control ml-2" onChange={e=>setIntervalValue(e.target.value)}>{chartGroups.map(group=><optgroup key={group.label} label={group.label}>{group.items.map(item=><option key={item} value={item}>{item}</option>)}</optgroup>)}</select></label>
 <div role="group" aria-label="Quick intervals" className="flex flex-wrap gap-1">{["1T","1s","5s","15s","1m","5m","15m","1h","1d"].map(item=><button key={item} className={interval===item?"action":"control"} aria-pressed={interval===item} onClick={()=>setIntervalValue(item)}>{item}</button>)}</div>
 <label className="ml-auto text-xs">Bars <select className="control ml-1" value={count} onChange={e=>{setRange("recent");setCount(Number(e.target.value));}}>{[1,10,100,1000].map(n=><option key={n}>{n}</option>)}</select></label>
 <button className="control" onClick={()=>setMode(m=>m==="candles"?"line":"candles")}>{mode==="candles"?"Candles":"Line"}</button></div>
 <div className="flex flex-wrap items-center gap-3 py-2 text-xs"><p role="status" className={connection==="live"?"font-semibold text-green-500":"muted"}>{status}{age!=null&&age>15?" · last trade "+age+"s ago":""}</p>{q&&<span className="tabular-nums">IEX bid {price(q.bp)} · ask {price(q.ap)} · quote {quoteAge}s ago</span>}{connection==="fallback"&&streamReason&&<span className="text-amber-500">{streamReason}</span>}<span className="muted">{bars.length} bars · {range==="1d"?"US regular session":"Recent observations"}{result?.bounded?" · bounded history":""}</span>{result?.status==="unavailable"&&<span className="muted">{result.reason}</span>}</div>
 <Chart bars={bars} mode={mode}/>
 <p className="muted text-xs">Live price is the latest actual IEX trade, not consolidated US tape. Quotes are not trade prices. Seconds and ticks use observed trades; no bars are fabricated for empty intervals. Longer candles refresh from verified provider bars. 1D displays the regular US session; fine intervals may show only the most recent 1,000 bars.</p>
 </section></article>;
}
