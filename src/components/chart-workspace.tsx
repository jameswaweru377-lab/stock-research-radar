
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CompanyLogo } from "./company-logo";
import { chartGroups, type ChartBar, type ChartTrade } from "@/lib/market/chart-intervals";
import { marketSessionOpen } from "@/lib/studio/market-session";
type Reading={status:string;reason?:string;bars:ChartBar[];source?:string;adjustment?:string;bounded?:boolean;asOf?:string;sessionOpen?:boolean};
const clock=(t:string)=>new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date(t));
const price=(n:number)=>"$"+n.toFixed(n<1?4:2);
function Chart({bars,mode}:{bars:ChartBar[];mode:"candles"|"line"}){
 const [cursor,setCursor]=useState<number|null>(null);
 if(!bars.length)return <div className="grid min-h-80 place-items-center muted">No verified observations available for this interval.</div>;
 const width=1200,height=460,left=20,right=1120,top=18,bottom=345;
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
 {cursor!==null&&<line x1={x(Math.min(cursor,bars.length-1))} x2={x(Math.min(cursor,bars.length-1))} y1={top} y2="422" stroke="var(--sub)" strokeDasharray="4 4"/>}
 </svg></div>;
}
export function ChartWorkspace({symbol}:{symbol:string}){
 const [interval,setIntervalValue]=useState("1s"),[count,setCount]=useState(100),[mode,setMode]=useState<"candles"|"line">("candles"),[reading,setReading]=useState<{key:string;result:Reading}|null>(null),[version,setVersion]=useState(0),[streamStatus,setStreamStatus]=useState("Connecting to Alpaca IEX…");
 const requestKey=symbol+":"+interval+":"+version;
 const isSecond=interval.endsWith("s");
 useEffect(()=>{
 const controller=new AbortController();let pending=false;
 async function load(){
 if(pending||document.visibilityState!=="visible")return;pending=true;
 try{const r=await fetch("/api/market/chart?"+new URLSearchParams({symbol,interval}),{signal:controller.signal,cache:"no-store"});const data=await r.json() as Reading;if(!controller.signal.aborted)setReading({key:requestKey,result:data});}
 catch{if(!controller.signal.aborted)setReading({key:requestKey,result:{status:"unavailable",reason:"Chart connection unavailable.",bars:[]}});}finally{pending=false;}
 }
 void load();if(isSecond)return()=>controller.abort();const timer=window.setInterval(()=>{if(marketSessionOpen(new Date()))void load();},10000);
 return()=>{controller.abort();window.clearInterval(timer);};
 },[symbol,interval,requestKey,isSecond]);
 useEffect(()=>{
  if(!isSecond)return;
  const stream=new EventSource("/api/market/stream?"+new URLSearchParams({symbol}));
  stream.addEventListener("ready",()=>setStreamStatus("LIVE · Alpaca IEX trades"));
  stream.addEventListener("trade",(event)=>{try{const trade=JSON.parse((event as MessageEvent).data) as ChartTrade;const seconds=Number(interval.slice(0,-1));const ms=Date.parse(trade.t);if(!Number.isFinite(ms)||!Number.isFinite(trade.p)||trade.p<=0||!Number.isFinite(trade.s)||trade.s<=0)return;const bucket=new Date(Math.floor(ms/(seconds*1000))*seconds*1000).toISOString();setReading(current=>{if(!current||current.key!==requestKey||current.result.status!=="ok")return current;const bars=[...current.result.bars],last=bars.at(-1);if(last?.timestamp===bucket)bars[bars.length-1]={...last,high:Math.max(last.high,trade.p),low:Math.min(last.low,trade.p),close:trade.p,volume:last.volume+trade.s};else bars.push({timestamp:bucket,open:trade.p,high:trade.p,low:trade.p,close:trade.p,volume:trade.s});return {...current,result:{...current.result,bars:bars.slice(-1000),asOf:new Date().toISOString(),source:"Alpaca IEX WebSocket",adjustment:"live observed trades"}};});}catch{/* Ignore malformed stream events. */}});
  stream.addEventListener("stream-error",(event)=>{try{const data=JSON.parse((event as MessageEvent).data);setStreamStatus("STREAM ERROR · "+String(data.reason??"Provider unavailable"));}catch{setStreamStatus("STREAM ERROR · Provider unavailable");}});
  stream.onerror=()=>setStreamStatus("Reconnecting to Alpaca IEX…");setStreamStatus("Connecting to Alpaca IEX live trades…");
  return()=>stream.close();
 },[symbol,interval,isSecond,requestKey]);
 const result=reading?.key===requestKey?reading.result:null,bars=result?.bars?.slice(-count)??[],last=bars.at(-1);
 return <article className="space-y-3 radar-redesign-page"><header className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><CompanyLogo symbol={symbol} size={42}/><div><h1>{symbol}</h1><p className="muted text-xs">US equity · USD · IEX</p></div>{last&&<strong className="text-2xl tabular-nums">{price(last.close)}</strong>}</div><div className="flex flex-wrap gap-2"><Link className="control" href="/market-movers">Market Movers</Link><Link className="control" href={"/stocks/"+encodeURIComponent(symbol)}>Company research</Link><button className="control" onClick={()=>setVersion(v=>v+1)}>Refresh</button></div></header>
 <section className="panel p-3 sm:p-4">
 <div className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] pb-3"><label className="text-xs font-semibold">Interval <select value={interval} className="control ml-2" onChange={e=>setIntervalValue(e.target.value)}>{chartGroups.map(group=><optgroup key={group.label} label={group.label}>{group.items.map(item=><option key={item} value={item}>{item}</option>)}</optgroup>)}</select></label>
 <div role="group" aria-label="Quick intervals" className="flex flex-wrap gap-1">{["1s","5s","15s","1m","5m","15m","1h","1d"].map(item=><button key={item} className={interval===item?"action":"control"} aria-pressed={interval===item} onClick={()=>setIntervalValue(item)}>{item}</button>)}</div>
 <label className="ml-auto text-xs">Bars <select className="control ml-1" value={count} onChange={e=>setCount(Number(e.target.value))}>{[1,10,100,1000].map(n=><option key={n}>{n}</option>)}</select></label>
 <button className="control" onClick={()=>setMode(m=>m==="candles"?"line":"candles")}>{mode==="candles"?"Candles":"Line"}</button></div>
 <p className="muted py-2 text-xs" role="status">{isSecond?streamStatus:!result?"Loading verified market data…":result.status!=="ok"?result.reason:result.source+" · "+result.adjustment+" · "+(result.sessionOpen?"10-second refresh":"Session closed · automatic refresh paused")+" · "+bars.length+" observations"+(result.bounded?" · bounded recent history":"")+" · retrieved "+(result.asOf?clock(result.asOf)+" EAT":"Unavailable")}</p>
 <Chart bars={bars} mode={mode}/>
 <p className="muted text-xs">Tick candles group observed IEX trades, not consolidated market ticks. Seconds are aggregated from actual trades; empty intervals are omitted. The latest group may be incomplete. Range bars use fixed USD-cent price movement (1R = $0.01); gaps remain actual observed prices. Two-day candles group pairs of observed trading days. No simulated prices.</p>
 </section><section className="panel p-4"><h2 className="font-semibold">Company analysis</h2><p className="muted mt-1 text-sm">Financials, ratings, filings, technical research and company profile.</p><div className="mt-3 flex flex-wrap gap-2"><Link className="control" href={"/stocks/"+encodeURIComponent(symbol)}>Research profile</Link><Link className="control" href={"/discover/"+encodeURIComponent(symbol)}>SEC company directory</Link></div></section></article>;
}
