"use client";

import Link from "next/link";
import { useId, useSyncExternalStore } from "react";
import { researchSymbols } from "../lib/data/seed";
import { createNewsMonitor, initialMonitorReading, isMonitorEvidence, type MonitorReading } from "../lib/studio/news-monitor";
import type { NewsEvidence, NewsItem } from "../lib/studio/types";

const preferenceKey="radar:visible-news-monitor:v1";
const initialState={enabled:false,reading:initialMonitorReading};
let current=initialState;
let stop:(()=>void)|undefined;
const subscribers=new Set<()=>void>();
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
  try{enabled=window.localStorage.getItem(preferenceKey)==="1";}catch{}
  setPreference(enabled,false);
}
function setPreference(enabled:boolean,persist:boolean){
  if(persist){try{if(enabled)window.localStorage.setItem(preferenceKey,"1");else window.localStorage.removeItem(preferenceKey);}catch{}}
  if(current.enabled!==enabled){
    current={enabled,reading:{...current.reading,state:"waiting"}};
    subscribers.forEach(listener=>listener());
  }
  reconcile();
}
function storageChanged(event:StorageEvent){if(event.key===preferenceKey||event.key===null)loadPreference();}
function subscribe(listener:()=>void){
  subscribers.add(listener);
  if(subscribers.size===1){window.addEventListener("storage",storageChanged);loadPreference();}
  return()=>{
    subscribers.delete(listener);
    if(!subscribers.size){window.removeEventListener("storage",storageChanged);reconcile();}
  };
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
    <p className="muted text-sm">Optional checks of the {researchSymbols.length} tracked research profiles, only while this page is visible. This browser tries once per minute or slower and uses a shared cache. Nothing runs in this browser when closed or hidden. The setting stays on this device.</p>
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
    <Link href="/developments" className="text-sm font-medium text-[var(--accent)] underline">Open latest developments</Link>
  </section>;
}

const categoryLabels:Record<NewsItem["category"],string>={earnings:"Earnings & guidance",leadership:"Leadership",regulatory:"Regulation & clinical research",corporate:"Corporate events",market:"Market conditions",other:"Company news"};

/** Server supplies the initial checked evidence. Opt-in client checks update
 * this list without re-running company filings or historical-price research. */
export function DevelopmentsMonitor({initialEvidence}:{initialEvidence:NewsEvidence}){
  const monitor=useNewsMonitor();
  const {reading}=monitor;
  const initialRetrieved=Date.parse(initialEvidence.retrievedAt??"");
  const readingRetrieved=Date.parse(reading.news?.retrievedAt??"");
  const evidence=reading.news&&reading.checkedAt!==null&&
    (!Number.isFinite(initialRetrieved)||(reading.news.status==="ok"?readingRetrieved>=initialRetrieved:reading.checkedAt>=initialRetrieved))?reading.news:initialEvidence;
  const flagged=evidence.items.filter(item=>item.material).length;
  return <>
    <NewsMonitorControls {...monitor}/>
    <section className="panel space-y-2 p-4" aria-labelledby="coverage-heading">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="coverage-heading" className="font-semibold">News coverage</h2><span className="badge" data-status={evidence.status==="ok"?"ok":"error"}>{evidence.status==="ok"?"Feed checked":"Evidence unavailable or incomplete"}</span></div>
      <p className="muted text-sm">Source: {evidence.source}. {evidence.retrievedAt?<>Retrieved <NewsTime value={evidence.retrievedAt}/>.</>:"No validated retrieval timestamp."}</p>
      {evidence.reason&&<p className="text-sm">{evidence.reason}</p>}
      <p className="muted text-sm">Checks use the latest data permitted by the existing account. Publisher tags may include companies mentioned without direct impact. Review flags are based on headline keywords, not verified events or buy or sell decisions.</p>
      <div className="flex flex-wrap gap-2"><span className="badge">{evidence.items.length} validated {evidence.items.length===1?"article":"articles"}</span><span className="badge" data-status="delayed">{flagged} {flagged===1?"possible material event":"possible material events"}</span></div>
    </section>
    <section className="panel overflow-hidden" aria-labelledby="news-heading">
      <h2 id="news-heading" className="border-b border-[var(--line)] px-4 py-3 text-lg font-semibold">{evidence.status==="ok"?"Recent reports":"Partial results"}</h2>
      {evidence.items.length?<ol>{evidence.items.map(item=><li key={item.id} className="space-y-2 border-b border-[var(--line)] p-4 last:border-0">
        <div className="flex flex-wrap items-center gap-2"><span className="muted text-xs"><NewsTime value={item.publishedAt}/> · {item.source}</span><span className="badge">{categoryLabels[item.category]}</span>{item.material&&<span className="badge" data-status="delayed">Review needed</span>}{!!item.unconfirmedSymbols?.length&&<span className="badge" data-status="delayed">Unconfirmed issuer: {item.unconfirmedSymbols.join(", ")}</span>}</div>
        <h3 className="break-words text-base font-semibold">{item.headline}</h3>{item.summary&&<p className="muted break-words text-sm">{item.summary}</p>}
        <div className="flex flex-wrap items-center gap-2">{item.symbols.map(symbol=><Link key={symbol} href={symbol==="SPY"?"/market-analysis":`/stocks/${symbol}`} prefetch={false} className="badge hover:underline" aria-label={`Open ${symbol} research`}>{symbol}</Link>)}
          {item.url?<a href={item.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-[var(--accent)] underline">Read publisher article <span aria-hidden="true">↗</span><span className="sr-only"> (opens in new tab)</span></a>:<span className="muted text-xs">Publisher link unavailable</span>}</div>
      </li>)}</ol>:<p className="muted p-4">{evidence.status==="ok"?"No matching articles were returned. This does not establish that no material events occurred.":"No validated recent articles are available from the provider."}</p>}
    </section>
  </>;
}
