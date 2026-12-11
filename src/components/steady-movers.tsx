"use client";
import {companyName} from "../lib/market/company-name";
import Link from "next/link";
import {LoadingSkeleton} from "./loading-skeleton";
import {useCallback,useEffect,useMemo,useState} from "react";
import {CompanyLogo} from "./company-logo";
import {useCurrency} from "./currency";
import {DismissibleDetails} from "./dismissible-details";
import {marketSessionState} from "../lib/studio/market-session";
import type {SteadyMover,SteadyMoversResult} from "../lib/market/steady-movers";

type View="up"|"down"|"all";
type SortKey="steady"|"change"|"dollarVolume"|"pace"|"hold"|"change5d"|"news";
const compact=(n:number)=>new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1}).format(n);
const pct=(n:number|null,d=1)=>n===null||!Number.isFinite(n)?"—":(n>0?"+":"")+n.toFixed(d)+"%";
const eat=(iso:string|null)=>iso?new Date(iso).toLocaleTimeString("en-KE",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit"}):"—";
const value=(r:SteadyMover,k:SortKey)=>k==="steady"?r.steadyScore:k==="change"?Math.abs(r.changePercent):k==="dollarVolume"?r.dollarVolume:k==="pace"?r.volumePace:k==="hold"?r.hold:k==="change5d"?r.change5d:r.news.count;

export function sortSteady(rows:SteadyMover[],key:SortKey,asc:boolean){
 return [...rows].sort((a,b)=>{const x=value(a,key),y=value(b,key);if(x===null)return y===null?0:1;if(y===null)return -1;return (asc?1:-1)*(x-y)||b.steadyScore-a.steadyScore;});
}

function Spark({values,up}:{values:number[];up:boolean}){
 if(values.length<2)return null;
 const min=Math.min(...values),max=Math.max(...values),w=84,h=24,span=max-min||1;
 const d=values.map((v,i)=>(i?"L":"M")+(i*(w/(values.length-1))).toFixed(1)+" "+(h-2-(v-min)/span*(h-4)).toFixed(1)).join(" ");
 return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={d} fill="none" stroke={up?"var(--positive,#22c55e)":"var(--negative,#ef4444)"} strokeWidth="1.5"/></svg>;
}

function Score({row}:{row:SteadyMover}){
 const tone=row.label==="Steady"?"positive":row.label==="Faded"?"negative":undefined;
 return <span className="steady-score" data-tone={tone} title={`Trend fit ${Math.round(row.trendFit*100)} · holding ${Math.round(row.hold*100)}% of day range · ${Math.round(row.vwapShare*100)}% of the day on the right side of VWAP · gave back ${Math.round(row.giveback*100)}% of the move · biggest 5-min bar = ${Math.round(row.biggestBarShare*100)}% of the move`}>
  <span className="steady-bar"><i style={{width:row.steadyScore+"%"}}/></span><b>{row.steadyScore}</b><small>{row.label}</small></span>;
}

export function SteadyMovers(){
 const {format}=useCurrency();
 const [data,setData]=useState<SteadyMoversResult|null>(null),[error,setError]=useState<string|null>(null),[loading,setLoading]=useState(true);
 const [view,setView]=useState<View>("up"),[sort,setSort]=useState<{key:SortKey;asc:boolean}>({key:"steady",asc:false});
 const [showAll,setShowAll]=useState(false),[minDollar,setMinDollar]=useState(2_000_000),[minChange,setMinChange]=useState(5),[q,setQ]=useState("");
 const load=useCallback(async(signal?:AbortSignal)=>{
  try{const r=await fetch("/api/momentum/steady",{cache:"no-store",signal});const d=await r.json() as SteadyMoversResult;if(!signal?.aborted){setData(d);setError(r.ok?null:d.reason??"Unavailable");}}
  catch{if(!signal?.aborted)setError("Momentum data could not refresh.");}finally{if(!signal?.aborted)setLoading(false);}
 },[]);
 useEffect(()=>{const c=new AbortController();const first=window.setTimeout(()=>void load(c.signal),0);
  const t=window.setInterval(()=>{if(!document.hidden&&marketSessionState(new Date())==="regular")void load(c.signal);},120_000);
  return()=>{c.abort();clearTimeout(first);clearInterval(t);};},[load]);
 const rows=useMemo(()=>{
  const all=(data?.rows??[]).filter(r=>(view==="all"||r.direction===view)&&(showAll||r.label==="Steady")&&r.dollarVolume>=minDollar&&Math.abs(r.changePercent)>=minChange&&(r.symbol+" "+r.name).toLowerCase().includes(q.trim().toLowerCase()));
  return sortSteady(all,sort.key,sort.asc);
 },[data,view,showAll,minDollar,minChange,q,sort]);
 const counts={up:(data?.rows??[]).filter(r=>r.direction==="up"&&r.label==="Steady").length,down:(data?.rows??[]).filter(r=>r.direction==="down"&&r.label==="Steady").length};
 const head=(key:SortKey,label:string,title?:string)=>{const active=sort.key===key;
  return <th scope="col" title={title} aria-sort={active?(sort.asc?"ascending":"descending"):"none"}><button type="button" className="movers-sort" onClick={()=>setSort(active?{key,asc:!sort.asc}:{key,asc:false})}>{label}{active?(sort.asc?" ↑":" ↓"):""}</button></th>;};
 return <section className="space-y-3">
  <div className="steady-head">
   <div><p className="muted text-xs">{data?.status==="ok"?<>{data.session==="regular"?"Today":"Last session "+data.sessionDate} · moves through {eat(data.barsAsOf)} EAT (15-min delay) · price {eat(data.rankedAt)}</>:loading?"Loading…":error??data?.reason}</p></div>
   <div className="terminal-compact-tabs" role="group" aria-label="Direction">
    <button type="button" aria-pressed={view==="up"} onClick={()=>setView("up")}>Steady up <small>{counts.up}</small></button>
    <button type="button" aria-pressed={view==="down"} onClick={()=>setView("down")}>Steady down <small>{counts.down}</small></button>
    <button type="button" aria-pressed={view==="all"} onClick={()=>{setView("all");setShowAll(true);}}>All movers</button>
   </div>
  </div>
  <div className="terminal-movers-controls">
   <label className="terminal-movers-search"><span className="sr-only">Filter</span><input type="search" className="control terminal-theme-control" placeholder="Filter ticker or company" value={q} onChange={e=>setQ(e.target.value)}/></label>
   <DismissibleDetails className="terminal-movers-filter">
    <summary className="terminal-movers-filter-trigger" aria-label="Momentum filters"><span>Filter</span><span className="terminal-movers-filter-chevron" aria-hidden="true">⌄</span></summary>
    <div className="terminal-movers-filter-panel">
     <label className="terminal-movers-filter-option"><input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/><span><strong>Include choppy and faded</strong><small>Show every liquid mover, not only steady ones.</small></span></label>
     <label className="terminal-movers-filter-option"><span><strong>Minimum move</strong><select className="control" value={minChange} onChange={e=>setMinChange(Number(e.target.value))}>{[5,10,20,50].map(v=><option key={v} value={v}>{v}%</option>)}</select></span></label>
     <label className="terminal-movers-filter-option"><span><strong>Minimum traded today</strong><select className="control" value={minDollar} onChange={e=>setMinDollar(Number(e.target.value))}>{[2e6,5e6,20e6,100e6].map(v=><option key={v} value={v}>${compact(v)}</option>)}</select></span></label>
    </div>
   </DismissibleDetails>
  </div>
  <section className="panel overflow-hidden" aria-label="Momentum list">
   {rows.length?<div className="studio-scroll" tabIndex={0} role="region" aria-label="Momentum table"><table className="data-table steady-table text-xs">
    <thead><tr><th scope="col">Company</th><th scope="col">Price</th>{head("change","Change")}{head("steady","Steadiness","0–100: smooth trend + holding near the day's high (low for decliners) + staying on the right side of VWAP")}<th scope="col">Today</th>{head("hold","Holding","Where the price sits in today's range: 100% = at the high (for decliners: at the low)")}{head("dollarVolume","$ traded")}{head("pace","Volume pace","Today's volume so far vs a normal day at this point")}{head("change5d","5 days","Change over the 5 sessions before today")}<th scope="col" title="Earlier one-day jumps of 20%+ in the last ~6 months, and how many fell 10%+ the next day">Past spikes</th>{head("news","News","Stories since yesterday's close")}</tr></thead>
    <tbody>{rows.map(r=><tr key={r.symbol}>
     <th scope="row"><Link href={"/stocks/"+encodeURIComponent(r.symbol)} prefetch={false} className="flex items-center gap-2 no-underline hover:underline"><CompanyLogo symbol={r.symbol} size={21}/><span className="min-w-0"><span className="block font-semibold text-[var(--ink)]">{r.symbol}</span><span className="block max-w-full truncate text-[10px] font-normal muted">{companyName(r.name)}</span></span></Link></th>
     <td className="tabular-nums whitespace-nowrap">{format(r.price)}</td>
     <td className="tabular-nums font-semibold" data-tone={r.changePercent>0?"positive":r.changePercent<0?"negative":undefined}>{pct(r.changePercent,2)}</td>
     <td><Score row={r}/></td>
     <td><Spark values={r.sparkline} up={r.direction==="up"}/></td>
     <td className="tabular-nums">{Math.round(r.hold*100)}%</td>
     <td className="tabular-nums">${compact(r.dollarVolume)}</td>
     <td className="tabular-nums">{r.volumePace===null?"—":r.volumePace.toFixed(1)+"×"}</td>
     <td className="tabular-nums" data-tone={r.change5d===null||r.change5d===0?undefined:r.change5d>0?"positive":"negative"}>{pct(r.change5d,0)}</td>
     <td className="tabular-nums" data-tone={r.pastSpikesFaded>0?"negative":undefined}>{r.pastSpikes?`${r.pastSpikesFaded} of ${r.pastSpikes} faded`:"None"}</td>
     <td>{r.news.count?(r.news.url?<a href={r.news.url} target="_blank" rel="noreferrer" title={r.news.headline??undefined}>{r.news.count} ↗</a>:<span title={r.news.headline??undefined}>{r.news.count}</span>):<span className="muted">—</span>}</td>
    </tr>)}</tbody></table></div>
   :loading?<LoadingSkeleton label="Loading stocks"/>:<p className="muted p-4 text-sm">{data?.status==="ok"?"No stock matches. Try “Include choppy and faded” or a lower minimum.":error??data?.reason??"Unavailable."}</p>}
  </section>
  <details className="muted text-xs"><summary>How this works</summary><p>Starts from the biggest movers (price $1+, at least 5% move, at least $2M traded today) and keeps the ones moving <b>steadily</b>: a smooth trend through the day, still near the day&apos;s high (or low), mostly on the right side of the average price (VWAP), not given back more than a third of the move, and not made in one sudden jump. “Past spikes” shows how often this stock&apos;s earlier big one-day jumps faded the next day. This describes today so far; it has not been tested as a prediction. {data?.source}</p></details>
 </section>;
}
