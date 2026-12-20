"use client";

import Link from "next/link";
import { LunaEventPanel } from "./luna-event-panel";
import { useId, useState, useSyncExternalStore } from "react";
import { researchSymbols } from "../lib/data/seed";
import { createNewsMonitor, initialMonitorReading, isMonitorEvidence, type MonitorReading } from "../lib/studio/news-monitor";
import type { NewsEvidence, NewsItem } from "../lib/studio/types";

const preferenceKey="radar:visible-news-monitor:v1";
const initialState={enabled:true,reading:initialMonitorReading};
let current=initialState;
let stop:(()=>void)|undefined;
const subscribers=new Set<()=>void>();
const preferenceSubscribers=new Set<()=>void>();
// A local cooldown survives navigation and toggling. The server independently
// shares fixed-cohort cached results, including across different clients.
const throttle={notBefore:0};

function publish(reading:MonitorReading){
  current={...current,reading};
  subscribers.forEach(listener=>listener());
}
async function request(signal:AbortSignal):Promise<NewsEvidence|null>{
  if(signal.aborted)return null;
  const response=await fetch("/api/studio/news-monitor",{cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  if(!response.ok && response.status!==503)return null;
  const value:unknown=await response.json();
  return isMonitorEvidence(value)?value:null;
}
function reconcile(){
  if(!current.enabled||!subscribers.size){
    if(stop){stop();stop=undefined;current={...current,reading:{...current.reading,state:"waiting"}};}
    return;
  }
  if(stop)return;
  stop=createNewsMonitor({request,publish,throttle,initial:current.reading,visible:()=>document.visibilityState==="visible",
    subscribeVisibility:listener=>{document.addEventListener("visibilitychange",listener);return()=>document.removeEventListener("visibilitychange",listener);}});
}
function loadPreference(){
  // If storage is denied, allow opt-in for the current browser session.
  let enabled=current.enabled;
  try{enabled=window.localStorage.getItem(preferenceKey)!=="0";}catch{}
  setPreference(enabled,false);
}
function setPreference(enabled:boolean,persist:boolean){
  if(persist){try{if(enabled)window.localStorage.setItem(preferenceKey,"1");else window.localStorage.setItem(preferenceKey,"0");}catch{}}
  if(current.enabled!==enabled){
    current={enabled,reading:{...current.reading,state:"waiting"}};
    subscribers.forEach(listener=>listener());
    preferenceSubscribers.forEach(listener=>listener());
  }
  reconcile();
}
function storageChanged(event:StorageEvent){if(event.key===preferenceKey||event.key===null)loadPreference();}
function subscribe(listener:()=>void){
  const first=!subscribers.size&&!preferenceSubscribers.size;
  subscribers.add(listener);
  if(first){window.addEventListener("storage",storageChanged);loadPreference();}
  else reconcile();
  return()=>{
    subscribers.delete(listener);
    if(!subscribers.size&&!preferenceSubscribers.size)window.removeEventListener("storage",storageChanged);
    reconcile();
  };
}
function subscribePreference(listener:()=>void){
  const first=!subscribers.size&&!preferenceSubscribers.size;
  preferenceSubscribers.add(listener);
  if(first){window.addEventListener("storage",storageChanged);loadPreference();}
  return()=>{
    preferenceSubscribers.delete(listener);
    if(!subscribers.size&&!preferenceSubscribers.size)window.removeEventListener("storage",storageChanged);
  };
}
/** A settings-only subscriber never starts the polling engine. */
export function NewsMonitorPreference(){
 const enabled=useSyncExternalStore(subscribePreference,()=>current.enabled,()=>initialState.enabled);
 return <div className="d-row" style={{justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
  <div><strong>Visible-page news monitor</strong><p className="muted text-sm">Device preference · applies on research pages that use the monitor.</p></div>
  <button type="button" role="switch" aria-label="Visible-page news monitor" aria-checked={enabled} className="control" onClick={()=>setPreference(!enabled,true)}>{enabled?"On · Turn off":"Off · Turn on"}</button>
 </div>;
}
const getSnapshot=()=>current;
const getServerSnapshot=()=>initialState;
export function useNewsMonitor(){
  const state=useSyncExternalStore(subscribe,getSnapshot,getServerSnapshot);
  return {...state,onToggle:(enabled:boolean)=>setPreference(enabled,true)};
}

const timeFormat=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
function NewsTime({value}:{value:string}){
  return <time dateTime={value} title={value}>{timeFormat.format(new Date(value))} EAT</time>;
}

export function NewsMonitorControls({enabled,reading,onToggle}:{enabled:boolean;reading:MonitorReading;onToggle:(enabled:boolean)=>void}){
  const heading=useId();
  const affected=Object.keys(reading.holds).filter(symbol=>symbol!=="SPY").sort();
  const label=!enabled?"Off":reading.state==="checking"?"Checking…":reading.state==="paused"?"Paused while hidden":reading.state==="failed"?"Evidence unavailable or incomplete":reading.state==="ready"?"Latest check received":"Waiting for next check";
  return <section className="panel space-y-3 p-4" aria-labelledby={heading}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="space-y-1"><p className="eyebrow">News monitor</p><h2 id={heading} className="font-semibold">Material developments</h2></div>
      <button type="button" role="switch" aria-checked={enabled} aria-label="Monitor news while this page is visible" className="control" onClick={()=>onToggle(!enabled)}>
        {enabled?"Turn monitoring off":"Turn monitoring on"}
      </button>
    </div>
    <p className="muted text-sm">Automatic checks of the {researchSymbols.length} baseline profiles and up to twenty selected daily discovery candidates, only while this page is visible. This browser tries once per minute or slower and uses a shared cache. Nothing runs in this browser when closed or hidden. The setting stays on this device.</p>
    <p className="muted text-sm">Feed coverage is capped at one page per cohort. Provider delay is unknown. Checks do not guarantee immediate or complete news coverage.</p>
    <div className="flex flex-wrap items-center gap-2 text-sm" role="status" aria-live="polite">
      <span className="badge" data-status={enabled&&reading.state==="ready"?"ok":reading.news?.status==="unavailable"?"error":"delayed"}>{label}</span>
      {reading.checkedAt!==null&&<span className="muted">Last check completed <NewsTime value={new Date(reading.checkedAt).toISOString()}/></span>}
      {reading.news?.retrievedAt&&<span className="muted">Provider retrieval <NewsTime value={reading.news.retrievedAt}/></span>}
    </div>
    {enabled&&reading.state==="failed"&&<p className="text-sm">Scores need a fresh check. The next attempt backs off for 2 to 5 minutes.</p>}
    {reading.news?.reason&&<p className="muted text-sm">{reading.news.reason}</p>}
    {affected.length>0&&<div className="space-y-2">
      <p className="text-sm font-semibold">Review flags detected: {affected.length} {affected.length===1?"company":"companies"}. Price impact is unknown.</p>
      <div className="flex flex-wrap gap-2">
        {affected.map(symbol=><Link key={symbol} href={`/stocks/${symbol}`} prefetch={false} className="badge hover:underline" data-status="delayed">{symbol} · Under review</Link>)}
      </div>
      <p className="muted text-sm">The overview pauses affected ranks while possible events are checked. Flags are retained across limited pages during this website session; verify the publisher or official issuer announcement. Historical reports are unchanged.</p>
    </div>}
    {reading.news?.status==="unavailable"&&<p className="muted text-sm">A failed monitoring check pauses the overview shortlist until a fresher evidence check succeeds, even if monitoring is turned off.</p>}
    <div className="flex flex-wrap gap-3"><Link href="/developments" className="text-sm font-medium text-[var(--accent)] underline">Open latest developments</Link><Link href="/news" prefetch={false} className="text-sm font-medium text-[var(--accent)] underline">News settings &amp; usage</Link></div>
  </section>;
}

const categoryLabels:Record<NewsItem["category"],string>={earnings:"Earnings & guidance",leadership:"Leadership",regulatory:"Regulation & clinical research",corporate:"Corporate events",market:"Market conditions",other:"Company news"};

/** Server supplies the initial checked evidence. Automatic client checks update
 * this list without re-running company filings or historical-price research. */
export function DevelopmentsMonitor({initialEvidence}:{initialEvidence:NewsEvidence}){
  const monitor=useNewsMonitor();
  const [filter,setFilter]=useState<"all"|"review"|"earnings"|"leadership"|"regulatory"|"corporate"|"market">("all");
  const {reading}=monitor;
  const initialRetrieved=Date.parse(initialEvidence.retrievedAt??"");
  const readingRetrieved=Date.parse(reading.news?.retrievedAt??"");
  const evidence=reading.news&&reading.checkedAt!==null&&
    (!Number.isFinite(initialRetrieved)||(reading.news.status==="ok"?readingRetrieved>=initialRetrieved:reading.checkedAt>=initialRetrieved))?reading.news:initialEvidence;
  const flagged=evidence.items.filter(item=>item.material).length;
  const shown=evidence.items.filter(item=>filter==="all"||(filter==="review"?item.material:item.category===filter));
  return <>
    <NewsMonitorControls {...monitor}/>
    <LunaEventPanel checkedAt={reading.checkedAt} active={monitor.enabled&&reading.state==="ready"}/>
    <section className="panel space-y-2 p-4" aria-labelledby="coverage-heading">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="coverage-heading" className="font-semibold">News coverage</h2><span className="badge" data-status={evidence.status==="ok"?"ok":"error"}>{evidence.status==="ok"?"Feed checked":"Evidence unavailable or incomplete"}</span></div>
      <p className="muted text-sm">Source: {evidence.source}. {evidence.retrievedAt?<>Retrieved <NewsTime value={evidence.retrievedAt}/>.</>:"No validated retrieval timestamp."}</p>
      {evidence.reason&&<p className="text-sm">{evidence.reason}</p>}
      <p className="muted text-sm">Checks use the latest data permitted by the existing account. Publisher tags may include companies mentioned without direct impact. Review flags are based on headline keywords, not verified events or buy or sell decisions.</p>
      <div className="flex flex-wrap gap-2"><span className="badge">{evidence.items.length} validated {evidence.items.length===1?"article":"articles"}</span><span className="badge" data-status="delayed">{flagged} {flagged===1?"possible material event":"possible material events"}</span></div>
    </section>
    <section className="panel overflow-hidden" aria-labelledby="news-heading">
      <h2 id="news-heading" className="border-b border-[var(--line)] px-4 py-3 text-lg font-semibold">{evidence.status==="ok"?"Recent reports":"Partial results"}</h2>
      <div className="flex flex-wrap gap-2 p-3 border-b border-[var(--line)]" role="group" aria-label="Development filters">
        {(["all","review","earnings","leadership","regulatory","corporate","market"] as const).map(category=><button key={category} type="button" className={category===filter?"action":"control"} aria-pressed={category===filter} onClick={()=>setFilter(category)}>{category==="all"?"All reports":category==="review"?"Review needed":categoryLabels[category]}</button>)}
      </div>
      {shown.length?<div className="studio-scroll" role="region" aria-label="Latest developments table" tabIndex={0}>
        <table className="data-table"><thead><tr>{["Time (EAT)", "Category", "Headline and evidence", "Companies", "Source / review"].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{shown.map(item=><tr key={item.id}>
            <td className="whitespace-nowrap"><NewsTime value={item.publishedAt}/></td><td><span className="badge">{categoryLabels[item.category]}</span>{item.material&&<p className="mt-1"><span className="badge" data-status="delayed">Review needed</span></p>}</td>
            <td className="min-w-60"><h3 className="break-words font-semibold">{item.headline}</h3>{item.summary&&<p className="muted break-words text-sm mt-1">{item.summary}</p>}</td>
            <td><div className="flex flex-wrap gap-1">{item.symbols.map(symbol=><Link key={symbol} href={`/stocks/${symbol}`} prefetch={false} className="badge hover:underline" aria-label={`Open ${symbol} research`}>{symbol}</Link>)}</div>{!!item.unconfirmedSymbols?.length&&<p className="studio-meta">Unconfirmed issuer: {item.unconfirmedSymbols.join(", ")}</p>}</td>
            <td><p className="font-medium">{item.source}</p>{item.url?<a href={item.url} target="_blank" rel="noopener noreferrer" className="studio-link">Read publisher article ↗</a>:<span className="muted text-xs">Publisher link unavailable</span>}<p className="studio-meta">{item.material?"Check primary evidence":"Publisher report, not independent verification"}</p></td>
          </tr>)}</tbody>
        </table>
      </div>:<p className="muted p-4">{evidence.status==="ok"?"No matching articles were returned. This does not establish that no material events occurred.":"No validated recent articles are available from the provider."}</p>}
    </section>
  </>;
}

